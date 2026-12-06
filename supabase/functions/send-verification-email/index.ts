import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { readEmailConfig } from "../_shared/email/config.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { sendEmail } from "../_shared/email/send.ts";
import { logTransactional } from "../_shared/email/server.ts";
import { firstNameOf } from "../_shared/email/policy.ts";
import { verificationEmail } from "../_shared/email/templates.ts";
import { validateOrigin, getCorsHeaders, authenticateFromCookie } from "../_shared/auth.ts";
import { reserveRateLimit } from "../_shared/rate-limit.ts";
import { sha256Hex } from "../_shared/tokens.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

// Validate API key is configured
if (!RESEND_API_KEY) {
  console.error("RESEND_API_KEY is not configured. Please set it in Supabase Edge Functions secrets.");
}

interface SendVerificationEmailRequest {
  // userId and email in the body are ignored: both come from the caller's verified JWT.
  fullName?: string;
  origin?: string;
}

// Rate limiting per user to prevent abuse
const userRateLimitMap = new Map<string, { count: number; resetTime: number }>();
const USER_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_EMAILS_PER_USER = 3; // Reduced to 3 verification emails per user per hour for security

function isUserRateLimited(userId: string): boolean {
  const now = Date.now();
  const record = userRateLimitMap.get(userId);

  if (!record || now > record.resetTime) {
    userRateLimitMap.set(userId, { count: 1, resetTime: now + USER_RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (record.count >= MAX_EMAILS_PER_USER) {
    return true;
  }

  record.count++;
  return false;
}

// Clean up old entries periodically
function cleanupRateLimitMap(): void {
  const now = Date.now();
  for (const [key, value] of userRateLimitMap.entries()) {
    if (now > value.resetTime) {
      userRateLimitMap.delete(key);
    }
  }
}

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const corsHeaders = getCorsHeaders(origin);

  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Validate Origin header
  const originValidation = validateOrigin(req, { requireOrigin: true });
  if (!originValidation.valid) {
    console.warn(`Origin validation failed: ${originValidation.error}`);
    return new Response(
      JSON.stringify({ error: "Invalid origin" }),
      { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  // Cleanup old entries occasionally
  if (Math.random() < 0.01) {
    cleanupRateLimitMap();
  }

  try {
    // The caller must be signed in. The account (id and email) is read from the verified token, never the body,
    // so a guessed user id cannot make us mail an arbitrary address.
    const auth = await authenticateFromCookie(req);
    if (!auth.success || !auth.user?.id || !auth.user.email) {
      return new Response(
        JSON.stringify({ error: "Authentication required" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }
    const userId = auth.user.id;
    const email = auth.user.email;
    const { fullName }: SendVerificationEmailRequest = await req.json().catch(() => ({}));

    // Create Supabase admin client for database operations
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Validate the userId exists in the database (prevents abuse)
    const { data: userProfile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id, email_verified")
      .eq("id", userId)
      .single();

    if (profileError || !userProfile) {
      console.error(`User not found: ${userId}`);
      return new Response(
        JSON.stringify({ error: "User not found" }),
        { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Don't send if already verified
    if (userProfile.email_verified) {
      console.log(`User ${userId} is already verified, skipping email`);
      return new Response(
        JSON.stringify({ success: true, alreadyVerified: true }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }


    // Check rate limit (shared DB limiter keyed on the account, plus the per-isolate guard). Fails closed.
    const dbLimit = await reserveRateLimit(supabaseAdmin, `verify-email-send:user:${userId}`, MAX_EMAILS_PER_USER, 3600);
    if (!dbLimit.allowed || isUserRateLimited(userId)) {
      console.warn(`Rate limit exceeded for user: ${userId}`);
      return new Response(
        JSON.stringify({ error: "Too many verification emails sent. Please try again later." }),
        { status: 429, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email) || email.length > 254) {
      return new Response(
        JSON.stringify({ error: "Invalid email format" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Generate a secure token
    const verificationToken = crypto.randomUUID() + "-" + crypto.randomUUID();
    
    // Set expiration to 24 hours from now
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    // Delete any existing tokens for this user
    await supabaseAdmin
      .from("email_verification_tokens")
      .delete()
      .eq("user_id", userId);

    // Insert new token
    const { error: insertError } = await supabaseAdmin
      .from("email_verification_tokens")
      .insert({
        user_id: userId,
        email: email,
        token: await sha256Hex(verificationToken), // only the hash is stored; the raw token lives in the emailed link
        expires_at: expiresAt.toISOString(),
      });

    if (insertError) {
      console.error("Error inserting token:", insertError);
      throw new Error("Failed to create verification token");
    }

    // ALWAYS use production domain for verification links
    // This ensures emails only link to clinicalhours.org regardless of where signup occurred
    const productionDomain = 'https://clinicalhours.org';
    const verificationLink = `${productionDomain}/verify-email?token=${verificationToken}`;

    // Validate API key before attempting to send
    if (!RESEND_API_KEY) {
      console.error("RESEND_API_KEY is not configured");
      // 200 with a flag, so the app can show "sending is paused" instead of a generic failure.
      return new Response(
        JSON.stringify({ success: false, configured: false }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Shared layout (same look as every other ClinicalHours email). EMAIL_FROM falls back to the old sender
    // until the new domain is set up in Resend.
    const cfg = readEmailConfig((n) =>
      n === "EMAIL_FROM" ? Deno.env.get(n) ?? "ClinicalHours <hello@updates.clinicalhours.org>" : Deno.env.get(n));
    const composed = composeEmail(cfg, {
      kind: "verification",
      to: email,
      template: verificationEmail(firstNameOf(fullName), verificationLink),
    });
    const sendResult = await sendEmail(cfg, composed.message);

    if (!sendResult.ok) {
      const sendError = sendResult.error ?? "";
      console.error("Failed to send verification email:", sendError);
      let errorMessage = "Failed to send email";
      if (/domain/i.test(sendError)) {
        errorMessage = "Email domain not verified. Please verify your domain in Resend dashboard.";
      } else if (/api key|unauthorized/i.test(sendError)) {
        errorMessage = "Email service configuration error. Please contact support.";
      }
      throw new Error(errorMessage);
    }

    await logTransactional(supabaseAdmin, userId, "verification", composed.rendered.subject, sendResult.id);

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error in send-verification-email function:", error);
    return new Response(
      JSON.stringify({ error: "An error occurred processing your request" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);

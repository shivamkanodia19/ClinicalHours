import { supabase } from "@/integrations/supabase/client";
import { verificationOutcome, type SendOutcome } from "./clientLogic";

/** Asks the server to email a confirmation link. Never throws. */
export async function sendVerificationEmail(args: { userId: string; email: string; fullName: string }): Promise<SendOutcome> {
  try {
    const { data, error } = await supabase.functions.invoke("send-verification-email", {
      body: { ...args, origin: window.location.origin },
    });
    return verificationOutcome(data, error);
  } catch {
    return "failed";
  }
}

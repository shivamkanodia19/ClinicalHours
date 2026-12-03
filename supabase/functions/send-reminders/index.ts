import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

/**
 * Retired. This was the old sender for the `reminders` table. It ignored email preferences, the unsubscribe
 * list and unverified addresses, and it is no longer scheduled. Follow-up and deadline reminders now go out
 * from send-notifications, which checks email_eligible() and logs every send. This function refuses to run
 * so an old cron entry or a stray call can never email anyone.
 */
serve((_req: Request): Response =>
  new Response(JSON.stringify({ error: "Gone. Reminders are sent by send-notifications." }), {
    status: 410,
    headers: { "Content-Type": "application/json" },
  })
);

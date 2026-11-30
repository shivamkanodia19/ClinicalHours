-- Widen tracking_events.event_type to the v2 taxonomy.
-- The old CHECK only allowed page_view/button_click/guest_conversion/signup/login, which silently
-- rejected every opportunity_viewed / search / save / apply-click event the client ever sent.
-- Keep this list in sync with VALID_EVENT_TYPES in supabase/functions/track/index.ts.
ALTER TABLE public.tracking_events DROP CONSTRAINT IF EXISTS tracking_events_event_type_check;
ALTER TABLE public.tracking_events ADD CONSTRAINT tracking_events_event_type_check
  CHECK (event_type = ANY (ARRAY['page_view','identify','login','logout','auth_viewed','signup_started','signup_completed','email_verified','profile_completed','guest_mode_entered','opportunity_viewed','opportunity_search','filter_changed','opportunity_saved','opportunity_unsaved','tracker_status_changed','outbound_apply_click','apply_started','apply_submitted','hours_logged','hours_edited','hours_deleted','premium_viewed','checkout_started','tool_used','client_error','web_vitals','signup','button_click','guest_conversion','apply_link_clicked','profile_incomplete_bounce']::text[]));

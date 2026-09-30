-- Lock down interview RPCs: signed-in users only (functions also check ownership internally)
REVOKE EXECUTE ON FUNCTION public.hospital_request_interview(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.hospital_confirm_interview(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hospital_request_interview(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hospital_confirm_interview(uuid, timestamptz) TO authenticated;

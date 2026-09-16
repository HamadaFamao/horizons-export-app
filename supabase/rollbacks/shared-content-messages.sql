-- Emergency containment only; do not run during a successful release.
-- Keep canonical attachments, request keys, historical messages and Phase A intact.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.send_shared_content_message(uuid,uuid,jsonb,text) FROM authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
-- Restore only after the isolated forward fix passes the sharing gate:
-- GRANT EXECUTE ON FUNCTION public.send_shared_content_message(uuid,uuid,jsonb,text) TO authenticated;
-- NOTIFY pgrst,'reload schema';

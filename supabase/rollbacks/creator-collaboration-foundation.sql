-- Operational rollback: revert the frontend first and end active collaboration
-- sessions through the deployed host controls/Edge API. Retain all session data.
-- Disable new calls only after media shutdown has been verified.
begin;
revoke execute on function public.creator_collaboration_gateway(uuid,text,jsonb) from service_role;
revoke execute on function famo_private.collaboration_api(uuid,text,jsonb) from service_role;
commit;
-- Recovery (after fixing the release):
-- grant execute on function famo_private.collaboration_api(uuid,text,jsonb) to service_role;
-- grant execute on function public.creator_collaboration_gateway(uuid,text,jsonb) to service_role;
-- Do not drop creator profiles or collaboration tables; no existing system needs rollback.

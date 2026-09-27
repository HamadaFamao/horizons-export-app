-- Restore the pre-existing service-only call chain after adding the API wrapper.
-- public.broadcast_gateway remains INVOKER and only service_role can execute it.
-- The inner session implementation remains inaccessible to service_role/clients.
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;

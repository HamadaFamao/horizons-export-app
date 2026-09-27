-- LOCAL PROPOSAL: pending explicit approval after Production review rejection.
-- Music eligibility is computed only from existing authoritative QA and seat state.
create function famo_private.broadcast_music_allowed(p_broadcast uuid,p_actor uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(
  select 1 from famo_private.broadcasts b
  join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=p_actor
  join famo_private.broadcast_qa_accounts q on q.user_id=p_actor and q.expires_at>now()
  where b.id=p_broadcast and b.qa_test and b.stage_presentation->>'mode'='classic'
  and b.state in ('preparing','live','reconnecting') and not b.host_away
  and famo_private.broadcast_allowed(p_actor,b)
  and m.admitted and not m.media_suspended and not m.mic_blocked
  and (m.role='host' and b.host_id=p_actor or m.role='guest' and m.moderator and m.seat is not null and m.joined_at is not null)
  and (select qa_creation_only from famo_private.broadcast_config where singleton)
 );
$$;
revoke all on function famo_private.broadcast_music_allowed(uuid,uuid) from public,anon,authenticated,service_role;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_music_parity_base_api;
revoke all on function famo_private.broadcast_music_parity_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 r=famo_private.broadcast_music_parity_base_api(p_actor,p_action,p_body);
 if r ? 'broadcast' and jsonb_typeof(r->'self')='object' then
  r=jsonb_set(r,'{self,music_allowed}',to_jsonb(famo_private.broadcast_music_allowed((r#>>'{broadcast,id}')::uuid,p_actor)));
 end if;
 return r;
end;
$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
-- Preserve the existing service-only gateway chain, without exposing new RPCs.
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}')
returns jsonb language sql set search_path='' as $$
 select famo_private.broadcast_api(p_actor,p_action,p_body);
$$;

do $$declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure);
 if strpos(d,'''mediaSuspended'',m.media_suspended')=0 then raise exception 'Worker baseline mismatch';end if;
 execute replace(d,'''mediaSuspended'',m.media_suspended','''mediaSuspended'',m.media_suspended,''musicAllowed'',famo_private.broadcast_music_allowed(b.id,m.user_id)');
end$$;

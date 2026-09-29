-- LOCAL ONLY: restore separately controlled existing QA Music; not public Music.
-- NO BLIND db push. Cloud mapping pending explicit approval.
begin;
set local lock_timeout='5s';
do $guard$
begin
 if (select md5(prosrc) from pg_proc where oid='famo_private.broadcast_music_allowed(uuid,uuid)'::regprocedure) <> '06546b6ca3770f8b567de58c4eb11713' then raise exception 'music_entitlement_provenance_mismatch';end if;
end;$guard$;
alter table famo_private.broadcast_config add column music_qa_enabled boolean not null default true;
comment on column famo_private.broadcast_config.music_qa_enabled is 'Independent existing QA Music gate; never implies normal Classic or PK eligibility. Current seat/publication checks still required.';
create or replace function famo_private.broadcast_music_allowed(p_broadcast uuid,p_actor uuid)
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
  and (select music_qa_enabled from famo_private.broadcast_config where singleton)
 );
$$;
revoke all on function famo_private.broadcast_music_allowed(uuid,uuid) from public,anon,authenticated,service_role;


commit;

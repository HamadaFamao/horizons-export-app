-- Allow a newer observer admission for the same (pk_id, actor_id, target_id) to cleanly supersede an active/pending prior lease.
-- Displaced observers receive pk_observer_superseded on heartbeat and stop reconnecting cleanly.

CREATE OR REPLACE FUNCTION famo_private.live_pk_context_base_media_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid=(p_body->>'pkId')::uuid;own uuid=(p_body->>'owner')::uuid;s famo_private.live_pk_sessions;ex famo_private.live_pk_exports;o famo_private.live_pk_observers;
 side_row record;b famo_private.broadcasts;track jsonb;prev famo_private.live_pk_source_progress;budget famo_private.live_pk_recovery_budgets;oid uuid;active boolean;eligible boolean;replacement famo_private.live_pk_observers;
begin
 if p_action='work' then return jsonb_build_object('sessions',coalesce((select jsonb_agg(id) from (select id from famo_private.live_pk_sessions where (mode='1v1' and state in('setup','countdown','battle') or unified_lobby and mode='team2v2' and state in('assembling','assembled','team_countdown','media_pending')) union select pk_id from famo_private.live_pk_exports where state<>'CLOSED' union select pk_id from famo_private.live_pk_observers where state<>'CLOSED')q),'[]'::jsonb));end if;
 if p is null then raise exception 'pk_invalid';end if;
 perform pg_advisory_xact_lock(7220922,1);perform famo_private.live_pk_advance(p);
 select * into s from famo_private.live_pk_sessions where id=p;
 if not found then raise exception 'pk_unavailable';end if;
 active=(s.mode='1v1' and (s.state in('setup','countdown','battle') or s.state='result' and famo_private.live_pk_gathering_media_retained(s.id)) or s.mode='team2v2' and s.unified_lobby and s.state in('assembling','assembled','team_countdown','media_pending') and s.result is null) and (select enabled from famo_private.live_pk_config where singleton);
 -- Cleanup remains possible after access loss; no new media authority is returned.
 if p_action='revoke_actor' and p_actor is null then
 update famo_private.live_pk_observers set state='REVOKED',reason='access_or_service_unverified' where pk_id=p and actor_id=(p_body->>'actorId')::uuid and state in('PENDING','ACTIVE');
 return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'identity',v.identity,'room',e.room_name)) from famo_private.live_pk_observers v join famo_private.live_pk_exports e on e.id=v.export_id where v.pk_id=p and v.actor_id=(p_body->>'actorId')::uuid and v.state='REVOKED'),'[]'::jsonb);
 end if;
 if p_actor is not null and p_action<>'detach' and (not famo_private.live_pk_enabled(p_actor) or not famo_private.live_pk_transport_access(p_actor,p)) then raise exception 'pk_unavailable';end if;
 if p_action='authorize' then
 if p_actor is null or not active then raise exception 'pk_unavailable';end if;
 return jsonb_build_object('active',true);
 end if;
 if p_action='claim' then
 if own is null then raise exception 'pk_invalid';end if;
 insert into famo_private.live_pk_media_owners(pk_id,owner,until_at) values(p,own,clock_timestamp()+interval '45 seconds') on conflict(pk_id) do update set owner=excluded.owner,until_at=excluded.until_at where live_pk_media_owners.until_at<clock_timestamp() or live_pk_media_owners.owner=own;
 if not found then raise exception 'pk_media_busy';end if;
 return jsonb_build_object('active',active,'sides',(select jsonb_agg(to_jsonb(q)||jsonb_build_object('identity',m.identity,'source_room','famo-live-'||q.broadcast_id::text)) from famo_private.live_pk_transport_roster(p) q left join famo_private.broadcast_members m on m.broadcast_id=q.broadcast_id and m.user_id=q.host_id where q.pk_id=p),
 'exports',coalesce((select jsonb_agg(to_jsonb(e)) from famo_private.live_pk_exports e where e.pk_id=p and e.state<>'CLOSED'),'[]'::jsonb),
 'observers',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('allowed',active and v.expires_at>clock_timestamp() and famo_private.live_pk_transport_access(v.actor_id,p) and exists(select 1 from famo_private.live_pk_transport_roster(p) tr where tr.broadcast_id=v.target_id))) from famo_private.live_pk_observers v where v.pk_id=p and v.state<>'CLOSED'),'[]'::jsonb));
 elsif p_action in('allocate','export_update','observer_closed','release','fence') then
 if own is null or not exists(select 1 from famo_private.live_pk_media_owners where pk_id=p and owner=own and until_at>clock_timestamp()) then raise exception 'pk_stale_owner';end if;
 if p_action='fence' then
 update famo_private.live_pk_media_owners set until_at=clock_timestamp()+interval '45 seconds' where pk_id=p and owner=own;
 return jsonb_build_object('active',active);
 end if;
 if p_action='release' then update famo_private.live_pk_media_owners set until_at=clock_timestamp() where pk_id=p and owner=own;return '{}';end if;
 if p_action='observer_closed' then update famo_private.live_pk_observers set state='CLOSED',reason=coalesce(p_body->>'reason',nullif(reason,''),'cleanup') where pk_id=p and id=(p_body->>'observerId')::uuid;return '{}';end if;
 if p_action='allocate' then
 if not active then raise exception 'pk_closed';end if;
 select * into side_row from famo_private.live_pk_transport_roster(p) where pk_id=p and broadcast_id=(p_body->>'broadcastId')::uuid;
 if not found or not exists(select 1 from famo_private.broadcast_members where broadcast_id=side_row.broadcast_id and user_id=side_row.host_id and identity=p_body->>'hostIdentity' and admitted) or coalesce(p_body->>'hostSid','')='' then raise exception 'pk_source_changed';end if;
 insert into famo_private.live_pk_exports(pk_id,broadcast_id,host_identity,host_sid,state) values(p,side_row.broadcast_id,p_body->>'hostIdentity',p_body->>'hostSid','CREATING') returning * into ex;
 update famo_private.live_pk_exports set room_name='famo-pk-'||ex.id::text where id=ex.id returning * into ex;return to_jsonb(ex);
 end if;
 select * into ex from famo_private.live_pk_exports where pk_id=p and id=(p_body->>'exportId')::uuid for update;
 if not found or ex.generation is distinct from (p_body->>'generation')::bigint or ex.state='CLOSED' then raise exception 'pk_stale_generation';end if;
 if p_body->>'state'='READY' and (not active or ex.state not in('CREATING','READY')) then raise exception 'pk_stale_generation';end if;
 if p_body->>'state' not in('READY','DRAINING','CLOSED') then raise exception 'pk_invalid';end if;
 update famo_private.live_pk_exports set state=p_body->>'state',tracks=coalesce(p_body->'tracks',tracks),observed_at=clock_timestamp(),closed_at=case when p_body->>'state'='CLOSED' then clock_timestamp() end where id=ex.id;
 if p_body->>'state'<>'READY' then update famo_private.live_pk_observers set state='REVOKED',reason='generation_retired' where export_id=ex.id and state in('ACTIVE','PENDING');end if;return '{}';
 end if;
 if p_actor is null then raise exception 'pk_actor_required';end if;
 if p_action='source' then
 if not active then raise exception 'pk_closed';end if;
 select * into side_row from famo_private.live_pk_transport_roster(p) where pk_id=p and host_id=p_actor;
 if not found then raise exception 'pk_host_required';end if;
 select * into ex from famo_private.live_pk_exports where pk_id=p and broadcast_id=side_row.broadcast_id and state='READY';
 if not found or ex.host_sid is distinct from p_body->>'hostSid' then raise exception 'pk_source_changed';end if;
 for track in select * from jsonb_array_elements(p_body->'tracks') loop
 if not exists(select 1 from jsonb_array_elements(ex.tracks)t where t->>'sid'=track->>'sid' and t->>'mid'=track->>'mid' and not coalesce((t->>'muted')::boolean,true)) then continue;end if;
 select * into prev from famo_private.live_pk_source_progress where pk_id=p and host_id=p_actor and track_sid=track->>'sid';
 if coalesce(track->>'senderEpoch','')='' or coalesce((track->>'sequence')::bigint,0)<1 then raise exception 'pk_media_unproven';end if;
 -- Sequence never rolls back within a provider Host session, including sender epoch changes.
 if prev.host_sid=ex.host_sid and prev.sequence >= (track->>'sequence')::bigint then continue;end if;
 insert into famo_private.live_pk_source_progress(pk_id,host_id,host_sid,track_sid,mid,packets,advanced,sender_epoch,sequence,generation)
 values(p,p_actor,ex.host_sid,track->>'sid',track->>'mid',(track->>'packets')::bigint,
 coalesce(prev.host_sid=ex.host_sid and prev.generation=ex.generation and prev.mid=track->>'mid' and prev.sender_epoch=track->>'senderEpoch' and prev.observed_at>clock_timestamp()-interval '6 seconds' and (track->>'packets')::bigint>prev.packets,false),track->>'senderEpoch',(track->>'sequence')::bigint,ex.generation)
 on conflict(pk_id,host_id,track_sid) do update set host_sid=excluded.host_sid,mid=excluded.mid,packets=excluded.packets,advanced=excluded.advanced,sender_epoch=excluded.sender_epoch,sequence=excluded.sequence,generation=excluded.generation,observed_at=clock_timestamp();
 end loop;return '{}';
 elsif p_action='admit' then
 if s.mode='team2v2' and p_body->>'targetId' is null then raise exception 'pk_invalid';end if;
 if not active then raise exception 'pk_closed';end if;
 select * into side_row from famo_private.live_pk_transport_roster(p) where pk_id=p and broadcast_id=(p_body->>'primaryId')::uuid;
 if not found then raise exception 'pk_unavailable';end if;
 select * into ex from famo_private.live_pk_exports where pk_id=p and broadcast_id<>side_row.broadcast_id and (p_body->>'targetId' is null or broadcast_id=(p_body->>'targetId')::uuid) and exists(select 1 from famo_private.live_pk_transport_roster(p) tr where tr.broadcast_id=live_pk_exports.broadcast_id) and state='READY' and observed_at>clock_timestamp()-interval '10 seconds';
 if not found then raise exception 'pk_media_pending';end if;
 if exists(select 1 from famo_private.live_pk_observers where pk_id=p and actor_id=p_actor and target_id=ex.broadcast_id and state<>'CLOSED') then raise exception 'pk_observer_cleanup_required';end if;
 oid=gen_random_uuid();insert into famo_private.live_pk_observers(id,pk_id,actor_id,primary_id,target_id,export_id,identity,state,expires_at) values(oid,p,p_actor,side_row.broadcast_id,ex.broadcast_id,ex.id,'pk-observer-'||oid::text,'PENDING',clock_timestamp()+interval '20 seconds') returning * into o;
 return to_jsonb(o)||jsonb_build_object('room',ex.room_name,'generation',ex.generation);
 
 elsif p_action='supersede' then
  if s.mode='team2v2' and p_body->>'targetId' is null then raise exception 'pk_invalid';end if;
  if not active then raise exception 'pk_closed';end if;
  select * into side_row from famo_private.live_pk_transport_roster(p) where pk_id=p and broadcast_id=(p_body->>'primaryId')::uuid;
  if not found then raise exception 'pk_unavailable';end if;
  update famo_private.live_pk_observers set state='REVOKED',reason='superseded'
   where pk_id=p and actor_id=p_actor and state in('PENDING','ACTIVE')
    and ((p_body->>'targetId' is not null and target_id=(p_body->>'targetId')::uuid) or (p_body->>'targetId' is null and target_id<>side_row.broadcast_id));
  return '{}';
 end if;
 select * into o from famo_private.live_pk_observers where id=(p_body->>'observerId')::uuid and pk_id=p and actor_id=p_actor for update;
 if not found then raise exception 'pk_observer_unavailable';end if;
 select * into ex from famo_private.live_pk_exports where id=o.export_id;
 if p_action='heartbeat' and o.state in('REVOKED','CLOSED') and o.reason='superseded' then raise exception 'pk_observer_superseded';end if;
 if p_action='detach' then update famo_private.live_pk_observers set state='REVOKED',reason='detached' where id=o.id and state<>'CLOSED';return jsonb_build_object('room',ex.room_name,'identity',o.identity);end if;
 if p_action in('recover_probe','recover','recovery_removed') then
 if o.recovery_operation is not null and p_action<>'recovery_removed' then
  if o.recovery_operation=(p_body->>'operationId')::uuid then raise exception 'pk_recovery_replayed';end if;
  raise exception 'pk_stale_generation';
 end if;
 if ex.generation is distinct from (p_body->>'generation')::bigint or ex.host_sid is distinct from p_body->>'hostSid' then raise exception 'pk_stale_generation';end if;
 if p_action='recovery_removed' then
  if o.recovery_operation is distinct from (p_body->>'operationId')::uuid or o.replacement_id is null then raise exception 'pk_stale_generation';end if;
  update famo_private.live_pk_observers set state='CLOSED' where id=o.id and state='REVOKED';return '{}';
 end if;
 end if;
 select coalesce(bool_and(bc.state='live' and bc.host_connected and not bc.host_away and bc.observed_at>clock_timestamp()-interval '30 seconds'),false) into eligible
 from famo_private.live_pk_transport_roster(p) sides join famo_private.broadcasts bc on bc.id=sides.broadcast_id where sides.pk_id=p;
 eligible=eligible and (ex.state='CLOSED' or ex.observed_at>clock_timestamp()-interval '20 seconds');
 -- A retired export can recover only to a server-observed NEW original
 -- Host session, after the ordinary dual-access gate above. No client SID hint.
 if p_action='heartbeat' and active and eligible and ex.state='CLOSED' and o.state='CLOSED'
 and o.reason is distinct from 'host_session_replaced'
 and exists(select 1 from famo_private.live_pk_exports fresh where fresh.pk_id=p and fresh.broadcast_id=ex.broadcast_id
 and fresh.state='READY' and fresh.generation>ex.generation and fresh.host_sid<>ex.host_sid
 and fresh.observed_at>clock_timestamp()-interval '10 seconds' and exists(select 1 from jsonb_array_elements(fresh.tracks)t where t->>'muted'='false' and t->>'source' in('camera','microphone','music'))) then
 insert into famo_private.live_pk_recovery_budgets(pk_id,actor_id) values(p,p_actor) on conflict do nothing;
 select * into budget from famo_private.live_pk_recovery_budgets where pk_id=p and actor_id=p_actor for update;
 if budget.attempts>=2 or budget.next_at>clock_timestamp() then raise exception 'pk_recovery_exhausted';end if;
 update famo_private.live_pk_recovery_budgets set attempts=attempts+1,next_at=clock_timestamp()+make_interval(secs=>30*(attempts+1)) where pk_id=p and actor_id=p_actor;
 update famo_private.live_pk_observers set reason='host_session_replaced' where id=o.id;
 return jsonb_build_object('replaceHostSession',true,'room',ex.room_name,'identity',o.identity,'primaryId',o.primary_id,'targetId',ex.broadcast_id);
 end if;
 -- No media lease is renewed during an authoritative Host transition.
 -- Each heartbeat re-runs live_pk_advance + dual access; its existing 30s
 -- unavailable_since grace cancels the battle rather than extending ends_at.
 if p_action='heartbeat' and active and ex.state in('DRAINING','CLOSED')
 and o.state in('REVOKED','CLOSED') and o.reason is distinct from 'host_session_replaced' then
 return jsonb_build_object('awaitingHostSession',true);
 end if;
 if not exists(select 1 from famo_private.live_pk_transport_roster(p) tr where tr.broadcast_id=o.target_id) or not active or ex.state<>'READY' or ex.observed_at<clock_timestamp()-interval '20 seconds' or o.state not in('PENDING','ACTIVE') or o.expires_at<=clock_timestamp() then raise exception 'pk_observer_unavailable';end if;
 if p_action='commit' and o.telemetry ? 'recoveryOf' then
 if not eligible or not exists(select 1 from famo_private.live_pk_observers old where old.id=(o.telemetry->>'recoveryOf')::uuid and old.pk_id=p and old.actor_id=p_actor and old.replacement_id=o.id and old.state='CLOSED') then raise exception 'pk_stale_generation';end if;
 if p_body->>'verifiedHostSid' is distinct from ex.host_sid then raise exception 'pk_media_unproven';end if;
 if o.telemetry->>'senderEpoch' is not null and not exists(select 1 from famo_private.live_pk_source_progress sp where sp.pk_id=p and sp.host_sid=ex.host_sid and sp.generation=ex.generation and sp.track_sid=o.telemetry->>'trackSid' and sp.mid=o.telemetry->>'mid' and sp.sender_epoch=o.telemetry->>'senderEpoch' and sp.advanced and sp.observed_at>clock_timestamp()-interval '5 seconds') then raise exception 'pk_media_unproven';end if;
 if not exists(select 1 from jsonb_array_elements(p_body->'verifiedTracks')t where t->>'sid'=o.telemetry->>'trackSid' and t->>'mid'=o.telemetry->>'mid' and t->>'muted'='false') then raise exception 'pk_media_unproven';end if;
 end if;
 if p_action='commit' or p_action='heartbeat' then
 update famo_private.live_pk_observers set state='ACTIVE',expires_at=clock_timestamp()+interval '20 seconds' where id=o.id;
 return jsonb_build_object('generation',ex.generation,'hostSid',ex.host_sid,'hostIdentity',ex.host_identity,'recoveryEligible',eligible,'tracks',ex.tracks,'sourceProgress',coalesce((select jsonb_agg(jsonb_build_object('sid',track_sid,'mid',mid,'senderEpoch',sender_epoch,'advanced',advanced,'fresh',true)) from famo_private.live_pk_source_progress where pk_id=p and host_sid=ex.host_sid and generation=ex.generation and observed_at>clock_timestamp()-interval '6 seconds'),'[]'::jsonb));
 elsif p_action in('recover_probe','recover') then
 if not eligible or coalesce(p_body->>'operationId','')='' then raise exception 'pk_media_unproven';end if;
 select t into track from jsonb_array_elements(ex.tracks)t where t->>'sid'=p_body->>'trackSid' and t->>'mid'=p_body->>'mid' and not coalesce((t->>'muted')::boolean,true) and t->>'source' in('camera','microphone','music');
 if track is null then raise exception 'pk_media_unproven';end if;
 if track->>'source'<>'camera' and not exists(select 1 from famo_private.live_pk_source_progress sp where sp.pk_id=p and sp.host_sid=ex.host_sid and sp.generation=ex.generation and sp.track_sid=track->>'sid' and sp.mid=track->>'mid' and sp.sender_epoch=p_body->>'senderEpoch' and sp.advanced and sp.observed_at>clock_timestamp()-interval '5 seconds') then raise exception 'pk_media_unproven';end if;
 if p_action='recover_probe' then return jsonb_build_object('sourceRoom','famo-live-'||ex.broadcast_id::text,'hostIdentity',ex.host_identity,'hostSid',ex.host_sid,'room',ex.room_name,'generation',ex.generation);end if;
 -- These fields are populated only by the Edge provider read, never accepted by the HTTP validator.
 if p_body->>'verifiedHostSid' is distinct from ex.host_sid or not exists(select 1 from jsonb_array_elements(p_body->'verifiedTracks') t where t->>'sid'=track->>'sid' and t->>'mid'=track->>'mid' and t->>'source'=track->>'source' and t->>'muted'='false') then raise exception 'pk_media_unproven';end if;
 insert into famo_private.live_pk_recovery_budgets(pk_id,actor_id) values(p,p_actor) on conflict do nothing;
 select * into budget from famo_private.live_pk_recovery_budgets where pk_id=p and actor_id=p_actor for update;
 if budget.attempts>=2 or budget.next_at>clock_timestamp() then raise exception 'pk_recovery_exhausted';end if;
 update famo_private.live_pk_recovery_budgets set attempts=attempts+1,next_at=clock_timestamp()+make_interval(secs=>30*(attempts+1)) where pk_id=p and actor_id=p_actor;
 oid=gen_random_uuid();
 update famo_private.live_pk_observers set state='REVOKED',reason='media_stall',recovery_operation=(p_body->>'operationId')::uuid,replacement_id=oid where id=o.id;
 insert into famo_private.live_pk_observers(id,pk_id,actor_id,primary_id,target_id,export_id,identity,state,expires_at,telemetry)
 values(oid,p,p_actor,o.primary_id,ex.broadcast_id,ex.id,'pk-observer-'||oid::text,'PENDING',clock_timestamp()+interval '20 seconds',jsonb_build_object('recoveryOf',o.id,'generation',ex.generation,'hostSid',ex.host_sid,'trackSid',track->>'sid','mid',track->>'mid','senderEpoch',p_body->>'senderEpoch')) returning * into replacement;
 return to_jsonb(replacement)||jsonb_build_object('room',ex.room_name,'oldIdentity',o.identity);

 end if;
 raise exception 'pk_invalid';
end$function$;

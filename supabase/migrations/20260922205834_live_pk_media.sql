begin;
set local lock_timeout='5s';
create table famo_private.live_pk_media_owners(pk_id uuid primary key references famo_private.live_pk_sessions(id),owner uuid,until_at timestamptz);
create table famo_private.live_pk_exports(
 id uuid primary key default gen_random_uuid(),pk_id uuid not null references famo_private.live_pk_sessions(id),broadcast_id uuid not null references famo_private.broadcasts(id),
 generation bigint generated always as identity unique,room_name text unique,host_identity text not null,host_sid text not null,
 state text not null check(state in('CREATING','READY','DRAINING','CLOSED')),tracks jsonb not null default '[]',observed_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),closed_at timestamptz
);
create unique index live_pk_export_current on famo_private.live_pk_exports(pk_id,broadcast_id) where state<>'CLOSED';
create table famo_private.live_pk_observers(
 id uuid primary key default gen_random_uuid(),pk_id uuid not null references famo_private.live_pk_sessions(id),actor_id uuid not null references public.profiles(id),primary_id uuid not null references famo_private.broadcasts(id),export_id uuid not null references famo_private.live_pk_exports(id),
 identity text not null unique,state text not null check(state in('PENDING','ACTIVE','REVOKED','CLOSED')),expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),reason text,telemetry jsonb not null default '{}'
);
create unique index live_pk_one_observer on famo_private.live_pk_observers(pk_id,actor_id) where state in('PENDING','ACTIVE');
create index live_pk_observers_cleanup on famo_private.live_pk_observers(state,expires_at);
create table famo_private.live_pk_recovery_budgets(pk_id uuid not null references famo_private.live_pk_sessions(id),actor_id uuid not null references public.profiles(id),attempts int not null default 0,next_at timestamptz,primary key(pk_id,actor_id));
create table famo_private.live_pk_source_progress(
 pk_id uuid not null references famo_private.live_pk_sessions(id),host_id uuid not null references public.profiles(id),host_sid text not null,track_sid text not null,
 mid text not null,packets bigint not null check(packets>=0),advanced boolean not null,observed_at timestamptz not null default clock_timestamp(),
 primary key(pk_id,host_id,track_sid)
);
do $$declare t text;begin foreach t in array array['live_pk_media_owners','live_pk_exports','live_pk_observers','live_pk_recovery_budgets','live_pk_source_progress'] loop
 execute format('alter table famo_private.%I enable row level security',t);execute format('revoke all on famo_private.%I from public,anon,authenticated,service_role',t);
 end loop;end$$;
create function public.live_pk_media_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare p uuid=(p_body->>'pkId')::uuid;own uuid=(p_body->>'owner')::uuid;s famo_private.live_pk_sessions;ex famo_private.live_pk_exports;o famo_private.live_pk_observers;
 side_row famo_private.live_pk_sides;b famo_private.broadcasts;track jsonb;prev famo_private.live_pk_source_progress;budget famo_private.live_pk_recovery_budgets;oid uuid;active boolean;
begin
 if p_action='work' then return jsonb_build_object('sessions',coalesce((select jsonb_agg(id) from (select id from famo_private.live_pk_sessions where state in('setup','countdown','battle') union select pk_id from famo_private.live_pk_exports where state<>'CLOSED' union select pk_id from famo_private.live_pk_observers where state<>'CLOSED')q),'[]'::jsonb));end if;
 if p is null then raise exception 'pk_invalid';end if;
 perform pg_advisory_xact_lock(7220922,1);perform famo_private.live_pk_advance(p);
 select * into s from famo_private.live_pk_sessions where id=p;
 if not found then raise exception 'pk_unavailable';end if;
 active=s.state in('setup','countdown','battle') and (select enabled from famo_private.live_pk_config where singleton);
 -- Cleanup remains possible after access loss; no new media authority is returned.
 if p_action='revoke_actor' and p_actor is null then
 update famo_private.live_pk_observers set state='REVOKED',reason='access_or_service_unverified' where pk_id=p and actor_id=(p_body->>'actorId')::uuid and state in('PENDING','ACTIVE');
 return coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'identity',v.identity,'room',e.room_name)) from famo_private.live_pk_observers v join famo_private.live_pk_exports e on e.id=v.export_id where v.pk_id=p and v.actor_id=(p_body->>'actorId')::uuid and v.state='REVOKED'),'[]'::jsonb);
 end if;
 if p_actor is not null and p_action<>'detach' and (not famo_private.live_pk_enabled(p_actor) or not famo_private.live_pk_access(p_actor,p,false)) then raise exception 'pk_unavailable';end if;
 if p_action='authorize' then
 if p_actor is null or not active then raise exception 'pk_unavailable';end if;
 return jsonb_build_object('active',true);
 end if;
 if p_action='claim' then
 if own is null then raise exception 'pk_invalid';end if;
 insert into famo_private.live_pk_media_owners(pk_id,owner,until_at) values(p,own,clock_timestamp()+interval '45 seconds') on conflict(pk_id) do update set owner=excluded.owner,until_at=excluded.until_at where live_pk_media_owners.until_at<clock_timestamp() or live_pk_media_owners.owner=own;
 if not found then raise exception 'pk_media_busy';end if;
 return jsonb_build_object('active',active,'sides',(select jsonb_agg(to_jsonb(q)||jsonb_build_object('identity',m.identity,'source_room','famo-live-'||q.broadcast_id::text)) from famo_private.live_pk_sides q left join famo_private.broadcast_members m on m.broadcast_id=q.broadcast_id and m.user_id=q.host_id where q.pk_id=p),
 'exports',coalesce((select jsonb_agg(to_jsonb(e)) from famo_private.live_pk_exports e where e.pk_id=p and e.state<>'CLOSED'),'[]'::jsonb),
 'observers',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('allowed',active and v.expires_at>clock_timestamp() and famo_private.live_pk_access(v.actor_id,p,false))) from famo_private.live_pk_observers v where v.pk_id=p and v.state<>'CLOSED'),'[]'::jsonb));
 elsif p_action in('allocate','export_update','observer_closed','release','fence') then
 if own is null or not exists(select 1 from famo_private.live_pk_media_owners where pk_id=p and owner=own and until_at>clock_timestamp()) then raise exception 'pk_stale_owner';end if;
 if p_action='fence' then
 update famo_private.live_pk_media_owners set until_at=clock_timestamp()+interval '45 seconds' where pk_id=p and owner=own;
 return jsonb_build_object('active',active);
 end if;
 if p_action='release' then update famo_private.live_pk_media_owners set until_at=clock_timestamp() where pk_id=p and owner=own;return '{}';end if;
 if p_action='observer_closed' then update famo_private.live_pk_observers set state='CLOSED',reason=coalesce(p_body->>'reason','cleanup') where pk_id=p and id=(p_body->>'observerId')::uuid;return '{}';end if;
 if p_action='allocate' then
 if not active then raise exception 'pk_closed';end if;
 select * into side_row from famo_private.live_pk_sides where pk_id=p and broadcast_id=(p_body->>'broadcastId')::uuid;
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
 select * into side_row from famo_private.live_pk_sides where pk_id=p and host_id=p_actor;
 if not found then raise exception 'pk_host_required';end if;
 select * into ex from famo_private.live_pk_exports where pk_id=p and broadcast_id=side_row.broadcast_id and state='READY';
 if not found or ex.host_sid is distinct from p_body->>'hostSid' then raise exception 'pk_source_changed';end if;
 for track in select * from jsonb_array_elements(p_body->'tracks') loop
 if not exists(select 1 from jsonb_array_elements(ex.tracks)t where t->>'sid'=track->>'sid' and t->>'mid'=track->>'mid' and not coalesce((t->>'muted')::boolean,true)) then continue;end if;
 select * into prev from famo_private.live_pk_source_progress where pk_id=p and host_id=p_actor and track_sid=track->>'sid';
 insert into famo_private.live_pk_source_progress(pk_id,host_id,host_sid,track_sid,mid,packets,advanced) values(p,p_actor,ex.host_sid,track->>'sid',track->>'mid',(track->>'packets')::bigint,coalesce(prev.host_sid=ex.host_sid and prev.mid=track->>'mid' and prev.observed_at>clock_timestamp()-interval '6 seconds' and (track->>'packets')::bigint>prev.packets,false))
 on conflict(pk_id,host_id,track_sid) do update set host_sid=excluded.host_sid,mid=excluded.mid,packets=excluded.packets,advanced=coalesce(excluded.advanced,false),observed_at=clock_timestamp();
 end loop;return '{}';
 elsif p_action='admit' then
 if not active then raise exception 'pk_closed';end if;
 select * into side_row from famo_private.live_pk_sides where pk_id=p and broadcast_id=(p_body->>'primaryId')::uuid;
 if not found then raise exception 'pk_unavailable';end if;
 select * into ex from famo_private.live_pk_exports where pk_id=p and broadcast_id<>side_row.broadcast_id and state='READY' and observed_at>clock_timestamp()-interval '10 seconds';
 if not found then raise exception 'pk_media_pending';end if;
 if exists(select 1 from famo_private.live_pk_observers where pk_id=p and actor_id=p_actor and state<>'CLOSED') then raise exception 'pk_observer_cleanup_required';end if;
 oid=gen_random_uuid();insert into famo_private.live_pk_observers(id,pk_id,actor_id,primary_id,export_id,identity,state,expires_at) values(oid,p,p_actor,side_row.broadcast_id,ex.id,'pk-observer-'||oid::text,'PENDING',clock_timestamp()+interval '20 seconds') returning * into o;
 return to_jsonb(o)||jsonb_build_object('room',ex.room_name,'generation',ex.generation);
 end if;
 select * into o from famo_private.live_pk_observers where id=(p_body->>'observerId')::uuid and pk_id=p and actor_id=p_actor for update;
 if not found then raise exception 'pk_observer_unavailable';end if;
 select * into ex from famo_private.live_pk_exports where id=o.export_id;
 if p_action='detach' then update famo_private.live_pk_observers set state='REVOKED',reason='detached' where id=o.id and state<>'CLOSED';return jsonb_build_object('room',ex.room_name,'identity',o.identity);end if;
 if not active or ex.state<>'READY' or ex.observed_at<clock_timestamp()-interval '20 seconds' or o.state not in('PENDING','ACTIVE') or o.expires_at<=clock_timestamp() then raise exception 'pk_observer_unavailable';end if;
 if p_action='commit' or p_action='heartbeat' then
 update famo_private.live_pk_observers set state='ACTIVE',expires_at=clock_timestamp()+interval '20 seconds' where id=o.id;
 return jsonb_build_object('generation',ex.generation,'hostSid',ex.host_sid,'tracks',ex.tracks,'sourceProgress',coalesce((select jsonb_agg(jsonb_build_object('sid',track_sid,'advanced',advanced,'at',extract(epoch from observed_at)*1000)) from famo_private.live_pk_source_progress where pk_id=p and host_sid=ex.host_sid and observed_at>clock_timestamp()-interval '6 seconds'),'[]'::jsonb));
 elsif p_action='recover' then
 if not exists(select 1 from jsonb_array_elements(ex.tracks)t where t->>'sid'=p_body->>'trackSid' and not coalesce((t->>'muted')::boolean,true) and (t->>'source'='camera' or exists(select 1 from famo_private.live_pk_source_progress where pk_id=p and host_sid=ex.host_sid and track_sid=t->>'sid' and advanced and observed_at>clock_timestamp()-interval '5 seconds'))) then raise exception 'pk_media_unproven';end if;
 insert into famo_private.live_pk_recovery_budgets(pk_id,actor_id) values(p,p_actor) on conflict do nothing;
 select * into budget from famo_private.live_pk_recovery_budgets where pk_id=p and actor_id=p_actor for update;
 if budget.attempts>=2 or budget.next_at>clock_timestamp() then raise exception 'pk_recovery_exhausted';end if;
 update famo_private.live_pk_recovery_budgets set attempts=attempts+1,next_at=clock_timestamp()+make_interval(secs=>30*(attempts+1)) where pk_id=p and actor_id=p_actor;
 update famo_private.live_pk_observers set state='REVOKED',reason='media_stall' where id=o.id;
 return jsonb_build_object('room',ex.room_name,'identity',o.identity,'primaryId',o.primary_id);
 end if;
 raise exception 'pk_invalid';
end$$;
revoke all on function public.live_pk_media_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.live_pk_media_gateway(uuid,text,jsonb) to service_role;
commit;

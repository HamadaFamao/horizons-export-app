begin;
set local lock_timeout='5s';
create function famo_private.live_pk_snapshot(a uuid,bid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid;s famo_private.live_pk_sessions; b famo_private.broadcasts;begin
 select * into b from famo_private.broadcasts where id=bid;
 if not found or not famo_private.live_pk_enabled(a) or not famo_private.broadcast_allowed(a,b) then raise exception 'pk_unavailable';end if;
 select q.pk_id into p from famo_private.live_pk_sides q join famo_private.live_pk_sessions x on x.id=q.pk_id where q.broadcast_id=bid order by (x.result is null) desc,x.created_at desc limit 1;
 if p is not null and exists(select 1 from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and not coalesce(famo_private.broadcast_allowed(a,x),false)) then p=null;end if;
 select * into s from famo_private.live_pk_sessions where id=p;
 return jsonb_build_object('server_time',clock_timestamp(),'enabled',true,'accept_challenges',coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=b.host_id),false),
 'queue_until',(select expires_at from famo_private.live_pk_queue where broadcast_id=bid and host_id=a),
 'session',case when p is null then null else to_jsonb(s) end,
 'recent_gifts',coalesce((select jsonb_agg(to_jsonb(e) order by e.sent_gift_id) from (select g.sent_gift_id,g.side,g.accepted_at,c.name_en,c.icon_url,c.animation_asset_url from famo_private.live_pk_gifts g join public.sent_gifts sg on sg.id=g.sent_gift_id join public.gift_catalog c on c.id=sg.gift_id where g.pk_id=p and g.accepted_at>clock_timestamp()-interval '20 seconds' order by g.sent_gift_id desc limit 10)e),'[]'::jsonb),
 'sides',coalesce((select jsonb_agg(to_jsonb(x) order by x.side) from (select q.*,h.name,h.avatar_url,h.profile_id,coalesce((select sum(coins_spent) from famo_private.live_pk_gifts where pk_id=p and side=q.side),0) score,
 coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('name',case when famo_private.collaboration_allowed(a,hp.id) then hp.name else 'Supporter' end,'avatar_url',case when famo_private.collaboration_allowed(a,hp.id) then hp.avatar_url end) order by g.contribution desc,g.sender_id) from (select sender_id,sum(coins_spent) contribution from famo_private.live_pk_gifts where pk_id=p and side=q.side group by sender_id)g join public.profiles hp on hp.id=g.sender_id),'[]'::jsonb) supporters
 from famo_private.live_pk_sides q join public.profiles h on h.id=q.host_id where q.pk_id=p)x),'[]'::jsonb));
end$$;
create function famo_private.live_pk_pair(a uuid,primary_id uuid,rival_id uuid,duration int,quick boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts;r famo_private.broadcasts;p uuid; existing uuid;begin
 if primary_id=rival_id or duration not in(60,180,300) then raise exception 'pk_invalid';end if;
 perform 1 from famo_private.broadcasts where id in(primary_id,rival_id) order by id for update;
 select * into b from famo_private.broadcasts where id=primary_id;select * into r from famo_private.broadcasts where id=rival_id;
 if b.host_id is distinct from a then raise exception 'pk_host_required';end if;
 if r.id is null or b.host_id=r.host_id or not famo_private.live_pk_eligible(a,b) or not famo_private.live_pk_eligible(a,r)
 or not famo_private.live_pk_eligible(r.host_id,b) or not famo_private.live_pk_eligible(r.host_id,r)
 or (select count(*) from famo_private.live_pk_preferences where host_id in(b.host_id,r.host_id) and accept_challenges)<>2 then raise exception 'pk_rival_unavailable';end if;
 select x.pk_id into existing from famo_private.live_pk_reservations x join famo_private.live_pk_reservations y on x.pk_id=y.pk_id where x.broadcast_id=b.id and y.broadcast_id=r.id;
 if existing is not null then return existing;end if;
 if exists(select 1 from famo_private.live_pk_reservations where broadcast_id in(b.id,r.id)) then raise exception 'pk_reserved';end if;
 if quick and (select count(*) from famo_private.live_pk_queue where broadcast_id in(b.id,r.id) and expires_at>clock_timestamp() and duration_seconds=duration)<>2 then raise exception 'pk_intent_expired';end if;
 insert into famo_private.live_pk_sessions(state,invited_by,duration_seconds,setup_until) values(case when quick then 'setup' else 'invited' end,a,duration,case when quick then clock_timestamp()+interval '120 seconds' end) returning id into p;
 insert into famo_private.live_pk_sides(pk_id,side,broadcast_id,host_id) values(p,'A',b.id,b.host_id),(p,'B',r.id,r.host_id);
 insert into famo_private.live_pk_reservations values(b.id,p),(r.id,p);
 delete from famo_private.live_pk_queue where broadcast_id in(b.id,r.id);
 return p;
end$$;
create function public.live_pk_gateway(p_actor uuid,p_action text,p_body jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts;s famo_private.live_pk_sessions; prior famo_private.live_pk_commands; bid uuid;p uuid;rid uuid;req uuid;duration int; answer jsonb;candidate record;start_time timestamptz;
begin
 if p_actor is null or not famo_private.live_pk_enabled(p_actor) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if jsonb_typeof(p_body)<>'object' or length(p_body::text)>4096 then raise exception 'pk_invalid';end if;
 bid=(p_body->>'broadcastId')::uuid;
 if p_action not in('read','discover','preference','invite','accept','decline','cancel','duration','ready','quick','quick_cancel') then raise exception 'pk_invalid';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform famo_private.live_pk_expire();
 select * into b from famo_private.broadcasts where id=bid;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'pk_unavailable';end if;
 if p_action='read' then return famo_private.live_pk_snapshot(p_actor,bid);end if;
 if b.host_id<>p_actor then raise exception 'pk_host_required' using errcode='42501';end if;
 if not famo_private.live_pk_eligible(p_actor,b) then raise exception 'pk_host_unavailable';end if;
 if p_action='discover' then
 return jsonb_build_object('rivals',coalesce((select jsonb_agg(to_jsonb(x)) from (select r.id broadcast_id,r.host_id,r.channel_id,r.title,h.name,h.avatar_url from famo_private.broadcasts r join public.profiles h on h.id=r.host_id join famo_private.live_pk_preferences pr on pr.host_id=r.host_id and pr.accept_challenges
 where r.host_id<>p_actor and famo_private.live_pk_eligible(p_actor,r) and famo_private.live_pk_eligible(r.host_id,b) and not exists(select 1 from famo_private.live_pk_reservations where broadcast_id=r.id) order by r.started_at desc limit 30)x),'[]'::jsonb));end if;
 req=(p_body->>'requestId')::uuid;if req is null then raise exception 'pk_request_required';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=p_actor and request_id=req;
 if found then if prior.command<>p_action or prior.payload<>p_body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 if (select count(*) from famo_private.live_pk_commands where actor_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=60 then raise exception 'pk_rate_limit';end if;
 if p_action='preference' then
 if jsonb_typeof(p_body->'enabled') is distinct from 'boolean' then raise exception 'pk_invalid';end if;
 insert into famo_private.live_pk_preferences values(p_actor,(p_body->>'enabled')::boolean) on conflict(host_id) do update set accept_challenges=excluded.accept_challenges;
 if not (p_body->>'enabled')::boolean then delete from famo_private.live_pk_queue where host_id=p_actor;perform famo_private.live_pk_expire();end if;
 elsif p_action='quick_cancel' then delete from famo_private.live_pk_queue where broadcast_id=bid;
 elsif p_action in('invite','quick') then
 duration=(p_body->>'duration')::int;if duration is null or duration not in(60,180,300) then raise exception 'pk_invalid';end if;
 if p_action='invite' then p=famo_private.live_pk_pair(p_actor,bid,(p_body->>'rivalId')::uuid,duration);
 else
 if not coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=p_actor),false) or exists(select 1 from famo_private.live_pk_reservations where broadcast_id=bid) then raise exception 'pk_unavailable';end if;
 insert into famo_private.live_pk_queue values(bid,p_actor,duration,clock_timestamp()+interval '30 seconds') on conflict(broadcast_id) do update set expires_at=excluded.expires_at,duration_seconds=excluded.duration_seconds;
 for candidate in select q.broadcast_id from famo_private.live_pk_queue q join famo_private.broadcasts r on r.id=q.broadcast_id where q.broadcast_id<>bid and q.expires_at>clock_timestamp() and q.duration_seconds=duration and famo_private.live_pk_eligible(p_actor,r) and famo_private.live_pk_eligible(r.host_id,b) order by q.expires_at loop
 begin p=famo_private.live_pk_pair(p_actor,bid,candidate.broadcast_id,duration,true);exit;exception when raise_exception then if sqlerrm not in('pk_rival_unavailable','pk_reserved','pk_intent_expired') then raise;end if;end;
 end loop;
 end if;
 else
 p=(p_body->>'pkId')::uuid;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found or not exists(select 1 from famo_private.live_pk_sides where pk_id=p and broadcast_id=bid and host_id=p_actor) or not famo_private.live_pk_access(p_actor,p,false) then raise exception 'pk_unavailable';end if;
 if s.result is not null then raise exception 'pk_closed';end if;
 if p_action='accept' then
 if s.state<>'invited' or s.invited_by=p_actor or s.invite_until<=clock_timestamp() or not famo_private.live_pk_access(p_actor,p,true) then raise exception 'pk_invitation_changed';end if;
 update famo_private.live_pk_sessions set state='setup',setup_until=clock_timestamp()+interval '120 seconds',revision=revision+1 where id=p;
 elsif p_action in('decline','cancel') then
 if p_action='decline' and (s.state<>'invited' or s.invited_by=p_actor) then raise exception 'pk_invalid';end if;
 perform famo_private.live_pk_finish(p,'cancelled',p_action);
 elsif p_action='duration' then
 duration=(p_body->>'duration')::int;if s.state<>'setup' or duration is null or duration not in(60,180,300) then raise exception 'pk_invalid';end if;
 update famo_private.live_pk_sessions set duration_seconds=duration,revision=revision+1 where id=p;
 update famo_private.live_pk_sides set ready=false where pk_id=p;
 elsif p_action='ready' then
 if s.state<>'setup' or (p_body->>'revision')::bigint is distinct from s.revision or not famo_private.live_pk_access(p_actor,p,true) then raise exception 'pk_setup_changed';end if;
 if (select count(*) from famo_private.live_pk_exports where pk_id=p and state='READY' and observed_at>clock_timestamp()-interval '20 seconds')<>2 then raise exception 'pk_media_pending';end if;
 update famo_private.live_pk_sides set ready=true where pk_id=p and host_id=p_actor;
 if (select count(*) from famo_private.live_pk_sides where pk_id=p and ready)=2 then
 start_time=clock_timestamp()+interval '3 seconds';
 update famo_private.live_pk_sessions set state='countdown',starts_at=start_time,ends_at=start_time+make_interval(secs=>duration_seconds),revision=revision+1 where id=p;
 end if;
 end if;
 end if;
 answer=famo_private.live_pk_snapshot(p_actor,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(p_actor,req,p_action,p_body,answer);
 return answer;
end$$;
revoke all on function famo_private.live_pk_snapshot(uuid,uuid),famo_private.live_pk_pair(uuid,uuid,uuid,int,boolean),public.live_pk_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.live_pk_gateway(uuid,text,jsonb) to service_role;
commit;

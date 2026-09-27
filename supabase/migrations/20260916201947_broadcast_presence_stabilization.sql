-- LOCAL ONLY. Preserve all grants and product rules; QA branch only.
-- A delayed Leave from an old tab must never evict a newer media admission.
do $migration$
declare definition text; needle text;
begin
 definition=pg_get_functiondef('famo_private.broadcast_api(uuid,text,jsonb)'::regprocedure);
 needle=$old$if p_action in ('start','allow','revoke','leave') then$old$;
 if strpos(definition,needle)=0 then raise exception 'Unexpected broadcast API baseline';end if;
 definition=replace(definition,needle,$new$if p_action='leave' and p_actor<>b.host_id then
 if p_body->>'identity' is null or p_body->>'identity' is distinct from m.identity then
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 end if;
 if p_action in ('start','allow','revoke','leave') then$new$);
 needle=$old$insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'viewer') on conflict(broadcast_id,user_id) do update set admitted=true,issued_at=clock_timestamp();$old$;
 if strpos(definition,needle)=0 then raise exception 'Unexpected QA join baseline';end if;
 definition=replace(definition,needle,$new$-- Fresh explicit admission supersedes prior tab credentials, without restoring roles.
 if m.user_id is not null and m.admitted then
 perform famo_private.broadcast_change_media(b.id,p_actor,m.role,m.seat,m.mic_blocked);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'viewer') on conflict(broadcast_id,user_id) do update set admitted=true,issued_at=clock_timestamp();$new$);
 execute definition;
 definition=pg_get_functiondef('famo_private.broadcast_state(uuid,uuid)'::regprocedure);
 needle=$old$'hostIdentity',$old$;
 if strpos(definition,needle)=0 then raise exception 'Unexpected state baseline';end if;
 definition=replace(definition,needle,$new$'presence',(select jsonb_build_object('connected',pr.connected,'lastSeenAt',pr.last_seen_at) from famo_private.broadcast_presence pr where pr.broadcast_id=b.id and pr.user_id=a),
 'hostIdentity',$new$);
 execute definition;
end $migration$;

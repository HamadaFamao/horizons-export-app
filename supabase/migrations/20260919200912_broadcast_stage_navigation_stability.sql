-- Intentional navigation suspends publication, not seats or presentation.
-- Existing authorization and broadcast row locks remain authoritative.
do $$declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_community_api(uuid,text,jsonb)'::regprocedure);
 if strpos(d,'if m.role=''guest'' then return famo_private.broadcast_channel_base_api(p_actor,''guest_leave'',p_body);end if;')=0 then
  raise exception 'Stage navigation baseline mismatch';
 end if;
 d=replace(d,'''guest_suspend''','''guest_suspend'',''guest_resume''');
 d=replace(d,'if p_action=''guest_suspend'',''guest_resume'' then','if p_action in (''guest_suspend'',''guest_resume'') then');
 d=replace(d,'if m.role=''guest'' then return famo_private.broadcast_channel_base_api(p_actor,''guest_leave'',p_body);end if;',$p$
   if m.role<>'guest' or m.joined_at is null then raise exception 'broadcast_guest_required';end if;
   if m.media_suspended=(p_action='guest_suspend') then return famo_private.broadcast_state(p_actor,b.id);end if;
   insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
   update famo_private.broadcast_members set media_suspended=(p_action='guest_suspend'),identity=gen_random_uuid()::text
    where broadcast_id=b.id and user_id=p_actor;
   update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details)
    values(b.channel_id,b.id,p_actor,p_action,jsonb_build_object('identity_rotated',true,'seat_preserved',true));
 $p$);
 d=replace(d,'disconnect_deadline=null,main_stage_user_id=null,host_connected=false','disconnect_deadline=null,host_connected=false');
 -- Return stays in bounded Away until the trusted provider sees the new Host
 -- identity. This avoids treating the credential handoff as a network failure.
 d=replace(d,'set host_away=false,away_returned_at=clock_timestamp()','set host_away=true,away_returned_at=clock_timestamp()');
 execute d;
 d=pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure);
 if strpos(d,'main_stage_user_id=case when host_connected_value then main_stage_user_id else null end')=0 then raise exception 'Stage worker baseline mismatch';end if;
 d=replace(d,'if not host_connected_value and b.main_stage_user_id is not null then','if not host_connected_value and not b.host_away and b.main_stage_user_id is not null then');
 d=replace(d,'main_stage_user_id=case when host_connected_value then main_stage_user_id else null end','main_stage_user_id=case when host_connected_value or b.host_away then main_stage_user_id else null end');
 d=replace(d,'if b.state=''preparing'' and b.start_requested_at is not null',$p$
  if host_connected_value and b.host_away and b.away_returned_at is not null then
   update famo_private.broadcasts set host_away=false where id=b.id;
  end if;
  if b.state='preparing' and b.start_requested_at is not null$p$);
 execute d;
end$$;

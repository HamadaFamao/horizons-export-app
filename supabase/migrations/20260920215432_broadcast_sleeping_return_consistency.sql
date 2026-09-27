begin;
set local lock_timeout='5s';
-- One authoritative grace across entry, provider reconciliation and settlement.
-- No timeout, grant, price or reward changes.
do $$declare d text;old text;begin
 d=pg_get_functiondef('famo_private.broadcast_core_api(uuid,text,jsonb)'::regprocedure);
 old='b.state=''reconnecting'' and b.disconnect_deadline<=clock_timestamp()';
 if strpos(d,old)=0 then raise exception 'Sleeping core baseline mismatch';end if;
 d=replace(d,old,old||' and not coalesce(b.host_navigation_until>clock_timestamp(),false)');execute d;
 d=pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure);
 old='b.state=''reconnecting'' and host_connected_value and b.disconnect_deadline>clock_timestamp()';
 if strpos(d,old)=0 then raise exception 'Sleeping worker baseline mismatch';end if;
 d=replace(d,old,'b.state=''reconnecting'' and host_connected_value and (b.disconnect_deadline>clock_timestamp() or b.host_navigation_until>clock_timestamp())');
 d=replace(d,'if not host_connected_value and not b.host_away and b.main_stage_user_id is not null then','if not host_connected_value and not b.host_away and not coalesce(b.host_navigation_until>clock_timestamp(),false) and b.main_stage_user_id is not null then');
 d=replace(d,'case when host_connected_value or b.host_away then main_stage_user_id','case when host_connected_value or b.host_away or b.host_navigation_until>clock_timestamp() then main_stage_user_id');execute d;
 d=pg_get_functiondef('famo_private.broadcast_end(uuid,text)'::regprocedure);
 old='end_reason=p_reason,viewer_count=0';
 if strpos(d,old)=0 then raise exception 'Sleeping end baseline mismatch';end if;
 d=replace(d,old,'end_reason=p_reason,host_navigation_until=null,host_navigation_request=null,viewer_count=0');execute d;
 -- Interaction-only local fixtures do not include the financial ingress.
 if to_regprocedure('public.send_gift_request(uuid,text,jsonb)') is not null then
  d=pg_get_functiondef('public.send_gift_request(uuid,text,jsonb)'::regprocedure);
  old='b.state=''reconnecting'' and b.disconnect_deadline<=clock_timestamp()';
  if strpos(d,old)=0 then raise exception 'Sleeping gift baseline mismatch';end if;
  d=replace(d,old,old||' and not coalesce(b.host_navigation_until>clock_timestamp(),false)');execute d;
 end if;
end$$;
commit;

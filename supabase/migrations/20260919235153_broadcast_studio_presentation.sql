-- Local proposal: additive Session presentation only. No roles/media grants.
-- Rollback: restore the captured pre-migration broadcast_session_api definition;
-- leave the inert column/history intact. Old clients safely ignore the column.
alter table famo_private.broadcasts add column stage_presentation jsonb not null
 default '{"mode":"classic","preset":"modern","shot":"wide","anchor":"right"}'::jsonb;

do $migration$
declare d text; needle text;
begin
 d:=pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure);
 needle:='update famo_private.broadcasts set stage_layout=p_body->>''layout'',stage_order=array(select value::uuid from jsonb_array_elements_text(p_body->''order'')) where id=b.id;';
 if strpos(d,needle)=0 then raise exception 'Unexpected Stage layout baseline';end if;
 d:=replace(d,needle,$patch$
 if p_body ? 'presentation' then
  if jsonb_typeof(p_body->'presentation')<>'object'
   or coalesce(p_body#>>'{presentation,mode}','') not in ('classic','podcast')
   or coalesce(p_body#>>'{presentation,preset}','') not in ('modern','minimal','night')
   or coalesce(p_body#>>'{presentation,shot}','') not in ('wide','host','guest','conversation')
   or coalesce(p_body#>>'{presentation,anchor}','') not in ('left','right')
   or (p_body->'presentation')-array['mode','preset','shot','anchor']<>'{}'::jsonb
   then raise exception 'broadcast_invalid';end if;
 end if;
 update famo_private.broadcasts set stage_layout=p_body->>'layout',
 stage_order=array(select value::uuid from jsonb_array_elements_text(p_body->'order')),
 stage_presentation=coalesce(p_body->'presentation',stage_presentation) where id=b.id;
 $patch$);
 execute d;
end $migration$;

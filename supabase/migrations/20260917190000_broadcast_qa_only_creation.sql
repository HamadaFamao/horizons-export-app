-- Approved post-incident QA reintroduction. No role, media or Recovery/End changes.
-- Fail closed by default; production creation remains disabled until explicit QA activation.
alter table famo_private.broadcast_config add column qa_creation_only boolean not null default true;
update famo_private.broadcast_config set creation_enabled=false;
do $migration$
declare definition text;
begin
 select pg_get_functiondef('famo_private.broadcast_core_api(uuid,text,jsonb)'::regprocedure) into definition;
 if position('if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor)' in definition)=0
 or position('insert into famo_private.broadcasts(host_id,request_id,title,visibility)' in definition)=0 then
  raise exception 'Unexpected broadcast_core_api definition; review before migration';
 end if;
 definition:=replace(definition,
 '  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor)',
 '  if cfg.qa_creation_only and not famo_private.broadcast_qa_allowed(p_actor) then raise exception ''broadcast_disabled'';end if;
  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor)');
 definition:=replace(definition,
 'insert into famo_private.broadcasts(host_id,request_id,title,visibility) values(p_actor,(p_body->>''requestId'')::uuid,btrim(p_body->>''title''),p_body->>''visibility'')',
 'insert into famo_private.broadcasts(host_id,request_id,title,visibility,qa_test) values(p_actor,(p_body->>''requestId'')::uuid,btrim(p_body->>''title''),p_body->>''visibility'',cfg.qa_creation_only)');
 if position('if cfg.qa_creation_only and not' in definition)=0 or position('cfg.qa_creation_only) returning' in definition)=0 then
  raise exception 'QA creation patch did not match exactly';
 end if;
 execute definition;
end $migration$;
comment on column famo_private.broadcast_config.qa_creation_only is 'Creation-only gate: require the current unexpired QA allowlist and atomically mark new broadcasts QA. Never grants a role; recovery/end are unchanged.';

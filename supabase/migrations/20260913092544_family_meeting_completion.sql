-- Additive meeting data. No Family management policies are changed.
create function famo_private.family_meeting_can_moderate(p_actor uuid,p_family_id uuid,p_connected uuid[])
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(famo_private.family_role(p_family_id,p_actor)='leader' or
 (famo_private.family_role(p_family_id,p_actor)='moderator' and p_actor=any(p_connected)
 and not exists(select 1 from famo_private.family_meeting_participants p join famo_private.family_meetings m on m.id=p.meeting_id where m.family_id=p_family_id and m.ended_at is null and p.user_id=p_actor and p.removed_at is not null)),false);
$$;
revoke all on function famo_private.family_meeting_can_moderate(uuid,uuid,uuid[]) from public,anon,authenticated;

create table famo_private.family_meeting_notes (
 meeting_id uuid primary key references famo_private.family_meetings(id) on delete cascade,
 content text not null default '' check(length(content)<=50000),
 version integer not null default 0 check(version>=0),
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default clock_timestamp()
);
create index on famo_private.family_meeting_notes(updated_by);
create table famo_private.family_meeting_note_revisions (
 meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
 version integer not null,
 content text not null,
 edited_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(meeting_id,version)
);
create index on famo_private.family_meeting_note_revisions(edited_by);
alter table famo_private.family_meeting_notes enable row level security;
alter table famo_private.family_meeting_note_revisions enable row level security;
revoke all on famo_private.family_meeting_notes,famo_private.family_meeting_note_revisions from public,anon,authenticated;
alter table famo_private.family_meeting_files add column hidden_at timestamptz;

create function famo_private.family_meeting_card(p_meeting_id uuid,p_manage boolean default false)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',m.id,'title',m.title,'started_at',m.started_at,'ended_at',m.ended_at,
 'duration_seconds',greatest(0,extract(epoch from (coalesce(m.ended_at,now())-m.started_at)))::bigint,
 'participants',coalesce((select jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',coalesce(u.name,'Family member'),'avatar_url',u.avatar_url) order by p.joined_at,p.user_id) from famo_private.family_meeting_participants p left join public.profiles u on u.id=p.user_id where p.meeting_id=m.id),'[]'),
 'files',(select count(*) from famo_private.family_meeting_files f where f.meeting_id=m.id and f.ready_at is not null and (p_manage or f.hidden_at is null)),
 'notes_version',coalesce((select version from famo_private.family_meeting_notes where meeting_id=m.id),0),
 'recordings',(select count(*) from famo_private.family_meeting_recordings where meeting_id=m.id and status='ready'))
 from famo_private.family_meetings m where m.id=p_meeting_id;
$$;
revoke all on function famo_private.family_meeting_card(uuid,boolean) from public,anon,authenticated;

-- Preserve the existing file gateway and place additional authorization around it.
alter function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) rename to family_meeting_files_base;
create function famo_private.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb; v_manage boolean; v_items jsonb;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 v_manage:=coalesce(famo_private.family_role(p_family_id,p_actor) in ('leader','moderator'),false);
 if p_action='download' and not v_manage and exists(select 1 from famo_private.family_meeting_files where id=p_file_id and hidden_at is not null) then raise exception 'meeting_file_changed'; end if;
 v_result:=famo_private.family_meeting_files_base(p_actor,p_family_id,p_action,p_meeting_id,p_file_id,p_name,p_size,p_before);
 if p_action='archive' then
   select coalesce(jsonb_agg(famo_private.family_meeting_card((item->>'id')::uuid,v_manage) order by ord),'[]') into v_items from jsonb_array_elements(v_result->'meetings') with ordinality e(item,ord);
   return jsonb_build_object('meetings',v_items);
 end if;
 if v_result ? 'files' then
   select coalesce(jsonb_agg(item||jsonb_build_object('hidden',f.hidden_at is not null) order by ord),'[]') into v_items
   from jsonb_array_elements(v_result->'files') with ordinality e(item,ord) join famo_private.family_meeting_files f on f.id=(item->>'id')::uuid where v_manage or f.hidden_at is null;
   v_result:=v_result||jsonb_build_object('files',v_items,'can_manage',v_manage);
 end if;
 return v_result;
end;
$$;
revoke all on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) to service_role;

create function famo_private.family_meeting_collaboration_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_role text; v_meeting famo_private.family_meetings; v_note famo_private.family_meeting_notes; v_file famo_private.family_meeting_files;
 v_manage boolean; v_content text; v_id uuid; v_name text; v_size bigint; v_result jsonb;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 v_role:=famo_private.family_role(p_family_id,p_actor);
 if v_role is null then raise exception 'family_membership_required'; end if;
 select * into v_meeting from famo_private.family_meetings where id=p_meeting_id and family_id=p_family_id;
 if not found then raise exception 'meeting_changed'; end if;
 if exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is not null) then raise exception 'meeting_removed'; end if;
 v_manage:=v_role in ('leader','moderator');
 if p_action='card' then
   perform famo_private.family_meeting_files_api(p_actor,p_family_id,'list',p_meeting_id);
   return famo_private.family_meeting_card(p_meeting_id,v_manage);
 elsif p_action in ('notes_read','notes_save') then
   if p_action='notes_save' then
     if not v_manage then raise exception 'meeting_editor_required'; end if;
     v_content:=p_payload->>'content';
     if v_content is null or length(v_content)>50000 or jsonb_typeof(p_payload->'content')<>'string' then raise exception 'meeting_notes_invalid'; end if;
     insert into famo_private.family_meeting_notes(meeting_id) values(p_meeting_id) on conflict do nothing;
     select * into v_note from famo_private.family_meeting_notes where meeting_id=p_meeting_id for update;
     -- A repeated save after a lost response is safe. Concurrent edits never overwrite silently.
     if v_note.content is distinct from v_content then
       if (p_payload->>'version')::integer is distinct from v_note.version then
         return jsonb_build_object('conflict',true,'content',v_note.content,'version',v_note.version,'can_edit',true);
       end if;
       insert into famo_private.family_meeting_note_revisions(meeting_id,version,content,edited_by) values(p_meeting_id,v_note.version+1,v_content,p_actor);
       update famo_private.family_meeting_notes set content=v_content,version=version+1,updated_by=p_actor,updated_at=clock_timestamp() where meeting_id=p_meeting_id;
     end if;
   end if;
   select * into v_note from famo_private.family_meeting_notes where meeting_id=p_meeting_id;
   return jsonb_build_object('content',coalesce(v_note.content,''),'version',coalesce(v_note.version,0),'updated_at',v_note.updated_at,'can_edit',v_manage);
 elsif p_action='file_reserve' then
   v_id:=(p_payload->>'fileId')::uuid;v_name:=btrim(p_payload->>'name');v_size:=(p_payload->>'size')::bigint;
   if v_id is null or v_name is null or length(v_name) not between 1 and 180 or v_name ~ '[[:cntrl:]/\\]' or v_size is null or v_size not between 1 and 26214400 or v_name !~* '\.(txt|md|rtf|pdf|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp|csv|jpg|jpeg|png|gif|webp|avif|bmp|tif|tiff|heic|svg|zip)$' then raise exception 'meeting_file_invalid'; end if;
   select * into v_file from famo_private.family_meeting_files where id=v_id;
   if found then
     if v_file.family_id<>p_family_id or v_file.meeting_id<>p_meeting_id or v_file.uploaded_by is distinct from p_actor or v_file.name<>v_name or v_file.size<>v_size then raise exception 'meeting_file_changed'; end if;
     if v_file.ready_at is null and v_meeting.ended_at is null and exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is null and left_at is null and last_seen_at>now()-interval '90 seconds') then
       update famo_private.family_meeting_files set created_at=clock_timestamp() where id=v_id;
     end if;
     return jsonb_build_object('id',v_file.id,'path',v_file.storage_key);
   end if;
   if v_meeting.ended_at is not null or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is null and left_at is null and last_seen_at>now()-interval '90 seconds') then raise exception 'meeting_join_required'; end if;
   if (select count(*) from famo_private.family_meeting_files where meeting_id=p_meeting_id and (ready_at is not null or created_at>now()-interval '15 minutes'))>=100 then raise exception 'meeting_files_full'; end if;
   insert into famo_private.family_meeting_files(id,family_id,meeting_id,uploaded_by,name,size,storage_key) values(v_id,p_family_id,p_meeting_id,p_actor,v_name,v_size,p_family_id||'/'||p_meeting_id||'/'||v_id) returning * into v_file;
   return jsonb_build_object('id',v_file.id,'path',v_file.storage_key);
 elsif p_action in ('file_rename','file_hide','file_restore') then
   if not v_manage then raise exception 'meeting_editor_required'; end if;
   v_id:=(p_payload->>'fileId')::uuid;
   select * into v_file from famo_private.family_meeting_files where id=v_id and family_id=p_family_id and meeting_id=p_meeting_id and ready_at is not null;
   if not found then raise exception 'meeting_file_changed'; end if;
   if p_action='file_rename' then
     v_name:=btrim(p_payload->>'name');
     if v_name is null or length(v_name) not between 1 and 180 or v_name ~ '[[:cntrl:]/\\]' or lower(substring(v_name from '\.[^.]+$')) is distinct from lower(substring(v_file.name from '\.[^.]+$')) then raise exception 'meeting_file_invalid'; end if;
     update famo_private.family_meeting_files set name=v_name where id=v_id;
   else update famo_private.family_meeting_files set hidden_at=case when p_action='file_hide' then clock_timestamp() else null end where id=v_id; end if;
   return famo_private.family_meeting_files_api(p_actor,p_family_id,'list',p_meeting_id);
 else raise exception 'meeting_action_invalid'; end if;
end;
$$;
revoke all on function famo_private.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) to service_role;
create function public.family_meeting_collaboration_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_collaboration_api(p_actor,p_family_id,p_meeting_id,p_action,p_payload);$$;
revoke all on function public.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) to service_role;

create or replace function famo_private.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_claims text := current_setting('request.jwt.claims',true); v_state jsonb; v_jobs jsonb; v_targets uuid[]; v_host boolean;
begin
  if coalesce(v_claims::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'role','authenticated')::text,true);
  if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
  -- All mutations share the same Family lock as ownership changes.
  perform 1 from public.agencies where id=p_family_id for update;
  v_host := famo_private.family_meeting_can_host(p_actor,p_family_id,p_connected) or (p_action in ('mute','remove') and famo_private.family_meeting_can_moderate(p_actor,p_family_id,p_connected));
  delete from famo_private.family_meeting_media_actions where family_id=p_family_id and id=any(p_ack);
  if p_action='sync' then
    update famo_private.family_meeting_participants p set last_seen_at=now()
    from famo_private.family_meetings m where p.meeting_id=m.id and m.id=p_meeting_id and m.family_id=p_family_id and m.ended_at is null
      and p.user_id=any(p_connected) and p.left_at is null and p.removed_at is null and famo_private.family_role(p_family_id,p.user_id) is not null;
  end if;
  v_state := famo_private.family_meeting_host_state(p_family_id,case when p_action='sync' then 'read' else p_action end,p_meeting_id,p_target_user_id,v_host);
  if p_action in ('mute','remove','end') then
    if p_action='end' then
      select coalesce(array_agg(user_id),'{}') into v_targets from famo_private.family_meeting_participants where meeting_id=p_meeting_id;
    else v_targets := array[p_target_user_id]; end if;
    insert into famo_private.family_meeting_media_actions(family_id,meeting_id,action,targets) values(p_family_id,p_meeting_id,p_action,v_targets);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'meeting_id',meeting_id,'action',action,'targets',targets) order by created_at,id),'[]')
    into v_jobs from famo_private.family_meeting_media_actions where family_id=p_family_id;
  v_state := v_state || jsonb_build_object('can_moderate',famo_private.family_meeting_can_moderate(p_actor,p_family_id,p_connected));
  perform set_config('request.jwt.claims',coalesce(v_claims,''),true);
  return jsonb_build_object('state',v_state,'jobs',v_jobs);
end;
$$;
create or replace function famo_private.family_meeting_screen(
  p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,
  p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',
  p_connected uuid[] default null,p_screens uuid[] default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_role text; v_host boolean; v_meeting uuid; v_grant famo_private.family_meeting_screen_grants;
  v_active jsonb; v_invitation jsonb; v_requests jsonb; v_event jsonb; v_jobs jsonb; v_now timestamptz := clock_timestamp();
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform 1 from public.agencies where id=p_family_id for update;
  v_role := famo_private.family_role(p_family_id,p_actor);
  if v_role is null then raise exception 'family_membership_required'; end if;
  v_host := famo_private.family_meeting_can_moderate(p_actor,p_family_id,p_connected);
  if p_action is null or p_action not in ('read','invite','accept','decline','stop','request','withdraw','approve','start_self') then raise exception 'meeting_action_invalid'; end if;
  select id into v_meeting from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
  update famo_private.family_meeting_screen_grants set revoked_at=v_now where family_id=p_family_id and status='stopped' and id=any(p_ack);
  -- Consent survives a host's departure, but never a loss of their canonical role.
  update famo_private.family_meeting_screen_grants g set status='stopped',stopped_at=v_now,
    reason=case when g.meeting_id is distinct from v_meeting then 'meeting_ended'
      when g.status<>'requested' and coalesce(famo_private.family_role(p_family_id,g.invited_by),'') not in ('leader','moderator') then 'leader_changed'
      when g.status in ('pending','requested') and g.expires_at<=v_now then 'expired' else 'presenter_disconnected' end
    where g.family_id=p_family_id and g.status in ('requested','pending','accepted') and (
      g.meeting_id is distinct from v_meeting
      or (g.status<>'requested' and coalesce(famo_private.family_role(p_family_id,g.invited_by),'') not in ('leader','moderator'))
      or famo_private.family_role(p_family_id,g.user_id) is null
      or not exists(select 1 from famo_private.family_meeting_participants p where p.meeting_id=g.meeting_id and p.user_id=g.user_id and p.left_at is null and p.removed_at is null)
      or (p_connected is not null and not(g.user_id=any(p_connected)))
      or (g.status in ('pending','requested') and g.expires_at<=v_now));
  update famo_private.family_meeting_screen_grants set seen_at=v_now where family_id=p_family_id and status='accepted' and id=any(p_screens);
  update famo_private.family_meeting_screen_grants set status='stopped',reason='presenter_disconnected',stopped_at=v_now
    where family_id=p_family_id and status='accepted' and p_screens is not null and not(id=any(p_screens))
      and coalesce(seen_at+interval '15 seconds',accepted_at+interval '45 seconds')<v_now;

  if p_action <> 'read' then
    if v_meeting is null or p_meeting_id is distinct from v_meeting then raise exception 'meeting_changed'; end if;
    if p_action in ('invite','approve','start_self') and not v_host then raise exception 'family_leader_required'; end if;
    if p_action in ('request','start_self') then p_target:=p_actor; end if;
    if p_action in ('invite','request','start_self') then
      if p_target is null or famo_private.family_role(p_family_id,p_target) is null
        or p_connected is null or not(p_target=any(p_connected))
        or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=v_meeting and user_id=p_target and left_at is null and removed_at is null)
        then raise exception 'meeting_target_invalid'; end if;
      if exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_target and status='accepted') then
        if p_action<>'start_self' or not exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_actor and id=p_grant_id and status='accepted') then raise exception 'screen_already_sharing'; end if;
      elsif p_action='request' then
        if not exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_actor and status in ('pending','requested')) then
          insert into famo_private.family_meeting_screen_grants(family_id,meeting_id,user_id,status,expires_at) values(p_family_id,v_meeting,p_actor,'requested',v_now+interval '5 minutes');
        end if;
      else
        update famo_private.family_meeting_screen_grants set status='stopped',reason='replaced',stopped_at=v_now where meeting_id=v_meeting and (status='pending' or (status='requested' and user_id=p_target));
        if p_action='start_self' then
          if p_grant_id is null or exists(select 1 from famo_private.family_meeting_screen_grants where id=p_grant_id) then raise exception 'screen_invitation_changed'; end if;
          update famo_private.family_meeting_screen_grants set status='stopped',reason='switched',stopped_at=v_now where meeting_id=v_meeting and status='accepted';
          insert into famo_private.family_meeting_screen_grants(id,family_id,meeting_id,user_id,invited_by,status,accepted_at) values(p_grant_id,p_family_id,v_meeting,p_actor,p_actor,'accepted',v_now);
        else
          insert into famo_private.family_meeting_screen_grants(family_id,meeting_id,user_id,invited_by) values(p_family_id,v_meeting,p_target,p_actor);
        end if;
      end if;
    else
      select * into v_grant from famo_private.family_meeting_screen_grants where id=p_grant_id and meeting_id=v_meeting;
      if not found or v_grant.status='stopped' then raise exception 'screen_invitation_changed'; end if;
      if p_action='approve' then
        if v_grant.status<>'requested' then raise exception 'screen_invitation_changed'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason='replaced',stopped_at=v_now where meeting_id=v_meeting and status='pending';
        update famo_private.family_meeting_screen_grants set status='pending',invited_by=p_actor,expires_at=v_now+interval '2 minutes' where id=p_grant_id;
      elsif p_action='accept' then
        if v_grant.status not in ('pending','accepted') or v_grant.user_id<>p_actor or p_connected is null or not(p_actor=any(p_connected)) then raise exception 'screen_invitation_required'; end if;
        if v_grant.status='pending' then
          update famo_private.family_meeting_screen_grants set status='stopped',reason='switched',stopped_at=v_now where meeting_id=v_meeting and status='accepted';
          update famo_private.family_meeting_screen_grants set status='accepted',accepted_at=v_now where id=p_grant_id;
        end if;
      elsif p_action in ('decline','withdraw') then
        if v_grant.status not in ('requested','pending') or (v_grant.user_id<>p_actor and not v_host)
          or (p_action='withdraw' and (v_grant.user_id<>p_actor or v_grant.status<>'requested')) then raise exception 'screen_invitation_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when p_action='withdraw' then 'cancelled' else 'declined' end,stopped_at=v_now where id=p_grant_id;
      elsif p_action='stop' then
        if v_grant.user_id<>p_actor and not v_host then raise exception 'family_leader_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when v_grant.user_id=p_actor then 'stopped' else 'leader_stopped' end,stopped_at=v_now where id=p_grant_id;
      end if;
    end if;
  end if;
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'identity','family-screen:'||g.id,'status',case when g.seen_at is null then 'connecting' else 'sharing' end)
    into v_active from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='accepted';
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'invited_by',g.invited_by,'inviter_name',host.name,'expires_at',g.expires_at)
    into v_invitation from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id join public.profiles host on host.id=g.invited_by where g.meeting_id=v_meeting and g.status='pending';
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'expires_at',g.expires_at) order by g.created_at),'[]')
    into v_requests from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='requested' and (v_host or g.user_id=p_actor);
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'reason',g.reason,'at',g.stopped_at)
    into v_event from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='stopped' order by g.stopped_at desc,g.id desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'meeting_id',meeting_id,'identity','family-screen:'||id)),'[]') into v_jobs
    from famo_private.family_meeting_screen_grants where family_id=p_family_id and status='stopped' and accepted_at is not null and revoked_at is null;
  return jsonb_build_object('active',v_active,'invitation',v_invitation,'requests',v_requests,'event',v_event,'jobs',v_jobs,'checked_at',clock_timestamp());
end;
$$;

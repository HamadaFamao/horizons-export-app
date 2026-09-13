-- Meeting-specific audience, durable deletion jobs, and a short-lived recording
-- lease only. No recording bytes, buckets, Egress or recording archive writes.
alter table famo_private.family_meeting_plans add column audience text not null default 'everyone' check(audience in ('everyone','moderators','selected'));
alter table famo_private.family_meeting_plans add column selected_members uuid[] not null default '{}';
alter table famo_private.family_meetings add column archive_deleted_at timestamptz;
alter table famo_private.family_meeting_files add column deleting boolean not null default false;
alter table famo_private.family_meetings add column temporary_recording_id uuid;
alter table famo_private.family_meetings add column temporary_recorder uuid references public.profiles(id) on delete set null;
alter table famo_private.family_meetings add column temporary_recording_until timestamptz;
create index on famo_private.family_meetings(temporary_recorder);

create function famo_private.family_meeting_audience_allows(p_actor uuid,p_family_id uuid,p_meeting_id uuid default null,p_plan_id uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(famo_private.family_role(p_family_id,p_actor) is not null and
 (famo_private.family_role(p_family_id,p_actor)='leader' or not exists(
 select 1 from famo_private.family_meeting_plans p where p.family_id=p_family_id
 and (p.id=p_plan_id or p.meeting_id=p_meeting_id) and not(
 p.audience='everyone' or (p.audience='moderators' and famo_private.family_role(p_family_id,p_actor)='moderator')
 or (p.audience='selected' and p_actor=any(p.selected_members))))),false);
$$;
revoke all on function famo_private.family_meeting_audience_allows(uuid,uuid,uuid,uuid) from public,anon,authenticated;

create or replace function famo_private.family_meeting_upload_allowed(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.family_meeting_files f join famo_private.family_meetings m on m.id=f.meeting_id
 join famo_private.family_meeting_participants p on p.meeting_id=m.id and p.user_id=(select auth.uid())
 where f.storage_key=p_key and f.uploaded_by=(select auth.uid()) and f.ready_at is null and not f.deleting
 and f.created_at>now()-interval '15 minutes' and m.ended_at is null and m.archive_deleted_at is null
 and p.left_at is null and p.removed_at is null and p.last_seen_at>now()-interval '90 seconds'
 and famo_private.family_meeting_audience_allows((select auth.uid()),f.family_id,m.id));
$$;

alter function famo_private.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) rename to family_meeting_preparation_base;
-- The old public signature is replaced, not overloaded (PostgREST ambiguity).
drop function public.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz);
create function famo_private.family_meeting_preparation_v2(p_family_id uuid,p_action text,p_plan_id uuid,p_title text,p_starts_at timestamptz,p_time_zone text,p_mode text,p_revision timestamptz,p_audience text,p_selected_members uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;v_plans jsonb;v_members jsonb:='[]';v_audience text;v_selected uuid[];v_existing famo_private.family_meeting_plans;
begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 if p_action<>'read' then perform 1 from public.agencies where id=p_family_id for update; end if;
 select * into v_existing from famo_private.family_meeting_plans where id=p_plan_id and family_id=p_family_id;
 v_audience:=coalesce(p_audience,v_existing.audience,'everyone');
 v_selected:=case when v_audience='selected' then coalesce(p_selected_members,v_existing.selected_members,'{}') else '{}'::uuid[] end;
 if p_action in ('create','update') then
   if v_audience not in ('everyone','moderators','selected') or cardinality(v_selected)>500
     or (v_audience='selected' and cardinality(v_selected)=0)
     or exists(select 1 from unnest(v_selected) u where u is null or famo_private.family_role(p_family_id,u) is null)
     then raise exception 'meeting_audience_invalid'; end if;
   select coalesce(array_agg(distinct u order by u),'{}') into v_selected from unnest(v_selected) u;
   if p_action='create' and v_existing.id is not null and (v_existing.audience<>v_audience or v_existing.selected_members<>v_selected) then raise exception 'meeting_plan_changed'; end if;
 end if;
 v_result:=famo_private.family_meeting_preparation_base(p_family_id,p_action,p_plan_id,p_title,p_starts_at,p_time_zone,p_mode,p_revision);
 if p_action in ('create','update') then
   update famo_private.family_meeting_plans set audience=v_audience,selected_members=v_selected where id=p_plan_id and family_id=p_family_id;
 end if;
 select coalesce(jsonb_agg(e.item||jsonb_build_object('audience',coalesce(p.audience,'everyone'),'selected_members',case when v_result->>'role'='leader' then to_jsonb(coalesce(p.selected_members,'{}')) else '[]'::jsonb end) order by e.ord),'[]') into v_plans
 from jsonb_array_elements(v_result->'plans') with ordinality e(item,ord)
 left join famo_private.family_meeting_plans p on p.id=(e.item->>'plan_id')::uuid
 left join famo_private.family_meetings m on m.id=(e.item->>'meeting_id')::uuid
 where m.archive_deleted_at is null and famo_private.family_meeting_audience_allows(auth.uid(),p_family_id,m.id,p.id);
 if v_result->>'role'='leader' then
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'avatar_url',u.avatar_url,'role',famo_private.family_role(p_family_id,u.id)) order by case when famo_private.family_role(p_family_id,u.id)='leader' then 0 else 1 end,u.name,u.id),'[]') into v_members
 from public.profiles u where u.id in(select user_id from public.agency_memberships where agency_id=p_family_id and left_at is null union select owner_user_id from public.agencies where id=p_family_id)
 and famo_private.family_role(p_family_id,u.id) is not null;
 end if;
 return v_result||jsonb_build_object('plans',v_plans,'members',v_members);
end;$$;
revoke all on function famo_private.family_meeting_preparation_v2(uuid,text,uuid,text,timestamptz,text,text,timestamptz,text,uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_preparation_v2(uuid,text,uuid,text,timestamptz,text,text,timestamptz,text,uuid[]) to authenticated;
create function famo_private.family_meeting_preparation(p_family_id uuid,p_action text default 'read',p_plan_id uuid default null,p_title text default null,p_starts_at timestamptz default null,p_time_zone text default null,p_mode text default 'scheduled',p_revision timestamptz default null)
returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_preparation_v2(p_family_id,p_action,p_plan_id,p_title,p_starts_at,p_time_zone,p_mode,p_revision,null,null);$$;
revoke all on function famo_private.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) from public,anon;
grant execute on function famo_private.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) to authenticated;
create function public.family_meeting_preparation(p_family_id uuid,p_action text default 'read',p_plan_id uuid default null,p_title text default null,p_starts_at timestamptz default null,p_time_zone text default null,p_mode text default 'scheduled',p_revision timestamptz default null,p_audience text default null,p_selected_members uuid[] default null)
returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_preparation_v2(p_family_id,p_action,p_plan_id,p_title,p_starts_at,p_time_zone,p_mode,p_revision,p_audience,p_selected_members);$$;
revoke all on function public.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz,text,uuid[]) from public,anon;
grant execute on function public.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz,text,uuid[]) to authenticated;

create function famo_private.family_meeting_access(p_actor uuid,p_family_id uuid,p_meeting_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
 if not exists(select 1 from famo_private.family_meetings where id=p_meeting_id and family_id=p_family_id and archive_deleted_at is null) then raise exception 'meeting_changed'; end if;
 if not famo_private.family_meeting_audience_allows(p_actor,p_family_id,p_meeting_id) then raise exception 'meeting_audience_denied'; end if;
 if exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is not null) then raise exception 'meeting_removed'; end if;
end;$$;
revoke all on function famo_private.family_meeting_access(uuid,uuid,uuid) from public,anon,authenticated;

alter function famo_private.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) rename to family_meeting_gateway_collaboration;
create function famo_private.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid;v_result jsonb;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 select id into v_id from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
 if v_id is not null and not famo_private.family_meeting_audience_allows(p_actor,p_family_id,v_id) then raise exception 'meeting_audience_denied'; end if;
 -- Demoted moderators / departed selected members lose their media access too.
 update famo_private.family_meeting_participants p set left_at=coalesce(left_at,clock_timestamp()) where p.meeting_id=v_id and not famo_private.family_meeting_audience_allows(p.user_id,p_family_id,v_id);
 v_result:=famo_private.family_meeting_gateway_collaboration(p_actor,p_family_id,p_action,p_meeting_id,p_target_user_id,p_ack,p_connected);
 return v_result;
end;$$;
revoke all on function famo_private.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) to service_role;
-- Rebind the SQL wrapper after renaming its implementation.
create or replace function public.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_gateway(p_actor,p_family_id,p_action,p_meeting_id,p_target_user_id,p_ack,p_connected);$$;

alter function famo_private.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) rename to family_meeting_collaboration_base;
create function famo_private.family_meeting_collaboration_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
 perform 1 from public.agencies where id=p_family_id for update;
 perform famo_private.family_meeting_access(p_actor,p_family_id,p_meeting_id);
 if p_action like 'file_%' and exists(select 1 from famo_private.family_meeting_files where id=(p_payload->>'fileId')::uuid and deleting) then raise exception 'meeting_file_changed'; end if;
 v_result:=famo_private.family_meeting_collaboration_base(p_actor,p_family_id,p_meeting_id,p_action,p_payload);
 return v_result||jsonb_build_object('can_delete',famo_private.family_role(p_family_id,p_actor)='leader');
end;$$;
revoke all on function famo_private.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_collaboration_api(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.family_meeting_collaboration_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text,p_payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_collaboration_api(p_actor,p_family_id,p_meeting_id,p_action,p_payload);$$;

alter function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) rename to family_meeting_files_completed;
create function famo_private.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;v_role text;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 v_role:=famo_private.family_role(p_family_id,p_actor);
 if v_role is null then raise exception 'family_membership_required'; end if;
 if p_action='archive' then
 perform famo_private.family_meeting_files_completed(p_actor,p_family_id,'archive',null,null,null,null,p_before);
 select coalesce(jsonb_agg(famo_private.family_meeting_card(m.id,v_role in ('leader','moderator'))||jsonb_build_object('can_delete',v_role='leader') order by m.ended_at desc),'[]') into v_result
 from(select * from famo_private.family_meetings m where m.family_id=p_family_id and m.ended_at is not null and m.archive_deleted_at is null and (p_before is null or m.ended_at<p_before)
 and famo_private.family_meeting_audience_allows(p_actor,p_family_id,m.id)
 and not exists(select 1 from famo_private.family_meeting_participants p where p.meeting_id=m.id and p.user_id=p_actor and p.removed_at is not null)
 order by m.ended_at desc limit 30)m;
 return jsonb_build_object('meetings',v_result,'can_delete',v_role='leader');
 end if;
 perform famo_private.family_meeting_access(p_actor,p_family_id,p_meeting_id);
 if p_file_id is not null and exists(select 1 from famo_private.family_meeting_files where id=p_file_id and deleting) then raise exception 'meeting_file_changed'; end if;
 v_result:=famo_private.family_meeting_files_completed(p_actor,p_family_id,p_action,p_meeting_id,p_file_id,p_name,p_size,p_before);
 if v_result ? 'files' then
 v_result:=jsonb_set(v_result,'{files}',coalesce((select jsonb_agg(e) from jsonb_array_elements(v_result->'files') e where not exists(select 1 from famo_private.family_meeting_files f where f.id=(e->>'id')::uuid and f.deleting)),'[]'));
 end if;
 return v_result||jsonb_build_object('can_delete',v_role='leader');
end;$$;
revoke all on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) to service_role;
create or replace function public.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null) returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_files_api(p_actor,p_family_id,p_action,p_meeting_id,p_file_id,p_name,p_size,p_before);$$;

create table famo_private.family_meeting_deletions(
 id uuid primary key,family_id uuid not null references public.agencies(id) on delete cascade,
 kind text not null,meeting_id uuid,item_id uuid,meetings uuid[] not null default '{}',files uuid[] not null default '{}',paths text[] not null default '{}',finished boolean not null default false
);
create index on famo_private.family_meeting_deletions(family_id);
alter table famo_private.family_meeting_deletions enable row level security;
revoke all on famo_private.family_meeting_deletions from public,anon,authenticated;
create function famo_private.family_meeting_delete(p_actor uuid,p_family_id uuid,p_operation uuid,p_kind text,p_meeting_id uuid default null,p_item_id uuid default null,p_finish boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_job famo_private.family_meeting_deletions;v_meetings uuid[];v_files uuid[];v_paths text[];
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 if famo_private.family_role(p_family_id,p_actor) is distinct from 'leader' then raise exception 'family_leader_required'; end if;
 if p_operation is null or p_kind not in ('meeting','history','file','notes','recording') then raise exception 'meeting_action_invalid'; end if;
 select * into v_job from famo_private.family_meeting_deletions where id=p_operation for update;
 if found then
 if v_job.family_id<>p_family_id or v_job.kind<>p_kind or v_job.meeting_id is distinct from p_meeting_id or v_job.item_id is distinct from p_item_id then raise exception 'meeting_action_invalid'; end if;
 else
 if p_finish then raise exception 'meeting_action_invalid'; end if;
 if p_kind<>'history' and not exists(select 1 from famo_private.family_meetings where id=p_meeting_id and family_id=p_family_id and ended_at is not null) then raise exception 'meeting_archive_only'; end if;
 if p_kind='history' then select coalesce(array_agg(id),'{}') into v_meetings from famo_private.family_meetings where family_id=p_family_id and ended_at is not null;
 elsif p_kind='meeting' then v_meetings:=array[p_meeting_id];else v_meetings:='{}';end if;
 if p_kind='file' and not exists(select 1 from famo_private.family_meeting_files where id=p_item_id and meeting_id=p_meeting_id and family_id=p_family_id) then raise exception 'meeting_file_changed';end if;
 select coalesce(array_agg(id),'{}'),coalesce(array_agg(storage_key),'{}') into v_files,v_paths from famo_private.family_meeting_files where family_id=p_family_id and (meeting_id=any(v_meetings) or (p_kind='file' and id=p_item_id and meeting_id=p_meeting_id));
 update famo_private.family_meetings set archive_deleted_at=clock_timestamp() where id=any(v_meetings);
 update famo_private.family_meeting_files set deleting=true where id=any(v_files);
 if p_kind='notes' then
 delete from famo_private.family_meeting_note_revisions where meeting_id=p_meeting_id;
 -- Preserve only a blank version marker so stale editors cannot resurrect notes.
 insert into famo_private.family_meeting_notes(meeting_id,content,version,updated_by) values(p_meeting_id,'',1,p_actor) on conflict(meeting_id) do update set content='',version=family_meeting_notes.version+1,updated_by=p_actor,updated_at=clock_timestamp();
 elsif p_kind='recording' then
 delete from famo_private.family_meeting_recordings where id=p_item_id and meeting_id=p_meeting_id and family_id=p_family_id and status in ('ready','failed');
 if not found then raise exception 'recording_changed'; end if;
 end if;
 insert into famo_private.family_meeting_deletions(id,family_id,kind,meeting_id,item_id,meetings,files,paths) values(p_operation,p_family_id,p_kind,p_meeting_id,p_item_id,v_meetings,v_files,v_paths) returning * into v_job;
 end if;
 if p_finish and not v_job.finished then
 -- Edge has removed bytes via Storage API before this metadata transaction.
 delete from famo_private.family_meeting_files where id=any(v_job.files) and family_id=p_family_id;
 delete from famo_private.family_meetings where id=any(v_job.meetings) and family_id=p_family_id and ended_at is not null;
 update famo_private.family_meeting_deletions set finished=true,paths='{}',files='{}',meetings='{}' where id=p_operation returning * into v_job;
 end if;
 return jsonb_build_object('paths',v_job.paths,'finished',v_job.finished);
end;$$;
revoke all on function famo_private.family_meeting_delete(uuid,uuid,uuid,text,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_delete(uuid,uuid,uuid,text,uuid,uuid,boolean) to service_role;
create function public.family_meeting_delete(p_actor uuid,p_family_id uuid,p_operation uuid,p_kind text,p_meeting_id uuid default null,p_item_id uuid default null,p_finish boolean default false) returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_delete(p_actor,p_family_id,p_operation,p_kind,p_meeting_id,p_item_id,p_finish);$$;
revoke all on function public.family_meeting_delete(uuid,uuid,uuid,text,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.family_meeting_delete(uuid,uuid,uuid,text,uuid,uuid,boolean) to service_role;

create function famo_private.family_meeting_temporary_recording(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text default 'read',p_session_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_meeting famo_private.family_meetings;v_premium boolean;v_role text;
begin
 perform 1 from public.agencies where id=p_family_id for update;
 perform famo_private.family_meeting_access(p_actor,p_family_id,p_meeting_id);
 select * into v_meeting from famo_private.family_meetings where id=p_meeting_id;
 v_role:=famo_private.family_role(p_family_id,p_actor);
 select coalesce(is_vip and vip_until>clock_timestamp(),false) into v_premium from public.profiles where id=p_actor;
 if v_meeting.temporary_recording_until<=clock_timestamp() or v_meeting.ended_at is not null or
 famo_private.family_role(p_family_id,v_meeting.temporary_recorder) is distinct from 'leader' or not exists(select 1 from public.profiles where id=v_meeting.temporary_recorder and is_vip and vip_until>clock_timestamp()) or
 not exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=v_meeting.temporary_recorder and left_at is null and removed_at is null) then
 update famo_private.family_meetings set temporary_recording_id=null,temporary_recorder=null,temporary_recording_until=null where id=p_meeting_id returning * into v_meeting;
 end if;
 if p_action in ('start','heartbeat') then
 if v_role<>'leader' then raise exception 'family_leader_required'; end if;
 if not coalesce(v_premium,false) then raise exception 'recording_premium_required'; end if;
 if p_session_id is null or v_meeting.ended_at is not null or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and left_at is null and removed_at is null and last_seen_at>now()-interval '90 seconds') then raise exception 'meeting_join_required'; end if;
 if (p_action='heartbeat' and v_meeting.temporary_recording_id is distinct from p_session_id) or (v_meeting.temporary_recording_id is not null and v_meeting.temporary_recording_id<>p_session_id) then raise exception 'recording_changed'; end if;
 update famo_private.family_meetings set temporary_recording_id=p_session_id,temporary_recorder=p_actor,temporary_recording_until=clock_timestamp()+interval '20 seconds' where id=p_meeting_id returning * into v_meeting;
 elsif p_action='stop' then
 if v_meeting.temporary_recorder=p_actor and v_meeting.temporary_recording_id=p_session_id then update famo_private.family_meetings set temporary_recording_id=null,temporary_recorder=null,temporary_recording_until=null where id=p_meeting_id returning * into v_meeting; end if;
 elsif p_action<>'read' then raise exception 'meeting_action_invalid'; end if;
 return jsonb_build_object('premium',coalesce(v_premium,false),'can_record',v_role='leader' and coalesce(v_premium,false) and v_meeting.ended_at is null,'active',v_meeting.temporary_recording_id is not null,'session_id',v_meeting.temporary_recording_id,'recorder_id',v_meeting.temporary_recorder,'expires_at',v_meeting.temporary_recording_until);
end;$$;
revoke all on function famo_private.family_meeting_temporary_recording(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_temporary_recording(uuid,uuid,uuid,text,uuid) to service_role;
create function public.family_meeting_temporary_recording(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text default 'read',p_session_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_temporary_recording(p_actor,p_family_id,p_meeting_id,p_action,p_session_id);$$;
revoke all on function public.family_meeting_temporary_recording(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.family_meeting_temporary_recording(uuid,uuid,uuid,text,uuid) to service_role;

alter function famo_private.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) rename to family_meeting_screen_collaboration;
create function famo_private.family_meeting_screen(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null,p_screens uuid[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 if p_meeting_id is not null and not famo_private.family_meeting_audience_allows(p_actor,p_family_id,p_meeting_id) then raise exception 'meeting_audience_denied'; end if;
 if p_target is not null and not famo_private.family_meeting_audience_allows(p_target,p_family_id,p_meeting_id) then raise exception 'meeting_audience_denied'; end if;
 update famo_private.family_meeting_screen_grants g set status='stopped',reason='presenter_disconnected',stopped_at=clock_timestamp() where g.family_id=p_family_id and g.status in ('requested','pending','accepted') and not famo_private.family_meeting_audience_allows(g.user_id,p_family_id,g.meeting_id);
 return famo_private.family_meeting_screen_collaboration(p_actor,p_family_id,p_action,p_meeting_id,p_target,p_grant_id,p_ack,p_connected,p_screens);
end;$$;
revoke all on function famo_private.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) to service_role;
create or replace function public.family_meeting_screen(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null,p_screens uuid[] default null)
returns jsonb language sql security invoker set search_path='' as $$select famo_private.family_meeting_screen(p_actor,p_family_id,p_action,p_meeting_id,p_target,p_grant_id,p_ack,p_connected,p_screens);$$;

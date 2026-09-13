-- Expose scoped unfinished cleanup jobs to their current Leader and preserve
-- canonical membership errors before applying meeting-audience restrictions.
create or replace function famo_private.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null)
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
 return jsonb_build_object('meetings',v_result,'can_delete',v_role='leader','pending_deletions',case when v_role='leader' then coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'meeting_id',meeting_id,'item_id',item_id)) from famo_private.family_meeting_deletions where family_id=p_family_id and not finished),'[]') else '[]'::jsonb end);
 end if;
 perform famo_private.family_meeting_access(p_actor,p_family_id,p_meeting_id);
 if p_file_id is not null and exists(select 1 from famo_private.family_meeting_files where id=p_file_id and deleting) then raise exception 'meeting_file_changed'; end if;
 v_result:=famo_private.family_meeting_files_completed(p_actor,p_family_id,p_action,p_meeting_id,p_file_id,p_name,p_size,p_before);
 if v_result ? 'files' then
 v_result:=jsonb_set(v_result,'{files}',coalesce((select jsonb_agg(e) from jsonb_array_elements(v_result->'files') e where not exists(select 1 from famo_private.family_meeting_files f where f.id=(e->>'id')::uuid and f.deleting)),'[]'));
 end if;
 return v_result||jsonb_build_object('can_delete',v_role='leader');
end;$$;

create or replace function famo_private.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid;v_result jsonb;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 select id into v_id from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
 if v_id is not null and not famo_private.family_meeting_audience_allows(p_actor,p_family_id,v_id) then raise exception 'meeting_audience_denied'; end if;
 -- Demoted moderators / departed selected members lose their media access too.
 update famo_private.family_meeting_participants p set left_at=coalesce(left_at,clock_timestamp()) where p.meeting_id=v_id and not famo_private.family_meeting_audience_allows(p.user_id,p_family_id,v_id);
 v_result:=famo_private.family_meeting_gateway_collaboration(p_actor,p_family_id,p_action,p_meeting_id,p_target_user_id,p_ack,p_connected);
 return v_result;
end;$$;

create or replace function famo_private.family_meeting_screen(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null,p_screens uuid[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 if p_meeting_id is not null and not famo_private.family_meeting_audience_allows(p_actor,p_family_id,p_meeting_id) then raise exception 'meeting_audience_denied'; end if;
 if p_target is not null and not famo_private.family_meeting_audience_allows(p_target,p_family_id,p_meeting_id) then raise exception 'meeting_audience_denied'; end if;
 update famo_private.family_meeting_screen_grants g set status='stopped',reason='presenter_disconnected',stopped_at=clock_timestamp() where g.family_id=p_family_id and g.status in ('requested','pending','accepted') and not famo_private.family_meeting_audience_allows(g.user_id,p_family_id,g.meeting_id);
 return famo_private.family_meeting_screen_collaboration(p_actor,p_family_id,p_action,p_meeting_id,p_target,p_grant_id,p_ack,p_connected,p_screens);
end;$$;

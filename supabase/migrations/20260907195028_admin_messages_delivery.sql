-- Admin Messages only. Run before publishing the matching Vite build.
alter table public.admin_messages
  add column request_id uuid,
  add column media_path text,
  add column segments text[],
  add column push_status text not null default 'not_requested';
create unique index admin_messages_request_key on public.admin_messages(created_by, request_id);
create index admin_messages_due on public.admin_messages(scheduled_at)
  where status = 'scheduled' and request_id is not null;
create index message_recipients_user_read on public.message_recipients(user_id, is_read);

-- Bootstrap current senders once. Subsequent grants require a trusted server/SQL Editor.
-- Never authorize a broadcast from user-editable profile roles alone.
update auth.users u set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || '{"admin_messages_sender":true}'::jsonb
where exists (select 1 from public.staff_user_permissions s where s.user_id=u.id
  and (s.can_manage_notifications or s.can_send_notifications));

create or replace function public.can_send_admin_system_message()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    join public.profiles p on p.id=u.id
    join public.staff_user_permissions s on s.user_id=u.id
    where u.id=auth.uid()
      and u.raw_app_meta_data->>'admin_messages_sender'='true'
      and (s.can_manage_notifications or s.can_send_notifications)
      and not coalesce(p.is_blocked,false)
      and (u.banned_until is null or u.banned_until <= now())
  );
$$;
revoke all on function public.can_send_admin_system_message() from public, anon;
grant execute on function public.can_send_admin_system_message() to authenticated;

create or replace function public.send_admin_system_message(
  p_request_id uuid, p_content text, p_message_types text[],
  p_delivery_methods text[], p_segments text[], p_title text default null,
  p_media_path text default null, p_scheduled_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_message public.admin_messages%rowtype;
  v_count integer;
  v_metadata jsonb;
  v_warning text;
begin
  if not public.can_send_admin_system_message() then
    raise exception 'You do not have permission to send Admin Messages' using errcode='42501';
  end if;
  if p_request_id is null then raise exception 'Request ID is required'; end if;
  -- Serializes retries, including two concurrent submissions with the same ID.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text,0));
  select * into v_message from public.admin_messages
    where created_by=auth.uid() and request_id=p_request_id;
  if found then
    if v_message.content is distinct from btrim(p_content)
      or v_message.title is distinct from nullif(btrim(p_title),'')
      or v_message.media_path is distinct from p_media_path
      or v_message.message_type is distinct from p_message_types
      or v_message.delivery_method is distinct from p_delivery_methods
      or v_message.segments is distinct from p_segments
      or v_message.scheduled_at is distinct from p_scheduled_at then
      raise exception 'Request ID already used for a different message';
    end if;
  else
    if coalesce(length(btrim(p_content)),0) not between 1 and 20000
      or coalesce(length(p_title),0)>200 then raise exception 'Invalid message length (title 200, content 20000 maximum)'; end if;
    if coalesce(cardinality(p_message_types),0)=0 or array_position(p_message_types,null) is not null
      or not p_message_types <@ array['chat','notification'] then raise exception 'Invalid message types'; end if;
    if coalesce(cardinality(p_delivery_methods),0)=0 or array_position(p_delivery_methods,null) is not null
      or not p_delivery_methods <@ array['in_app','push'] then raise exception 'Invalid delivery methods'; end if;
    if not 'in_app'=any(p_delivery_methods) then
      raise exception 'Push is not configured. Select in-app delivery.';
    end if;
    if coalesce(cardinality(p_segments),0)=0 or array_position(p_segments,null) is not null
      or not p_segments <@ array['all','active_famous','recent_chargers','inactive_chargers','new_users','agents','recharge_agents'] then
      raise exception 'Invalid recipient segments'; end if;
    if p_scheduled_at is not null and p_scheduled_at<=now() then raise exception 'Scheduled time must be in the future'; end if;
    if p_media_path is not null then
      if p_media_path !~ ('^admin-messages/' || auth.uid()::text || '/' || p_request_id::text || '\.(jpg|png|webp|gif|mp4|webm|mov)$') then
        raise exception 'Invalid attachment path'; end if;
      select metadata into v_metadata from storage.objects where bucket_id='admin-content' and name=p_media_path;
      if not found then raise exception 'Attachment was not uploaded'; end if;
      if coalesce(v_metadata->>'mimetype','') not in ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime')
        or coalesce((v_metadata->>'size')::bigint,0)<=0
        or (v_metadata->>'size')::bigint > (case when v_metadata->>'mimetype' like 'video/%' then 104857600 else 10485760 end) then
        raise exception 'Invalid attachment type or size'; end if;
    end if;
    insert into public.admin_messages(created_by,request_id,title,content,media_path,media_url,
      message_type,delivery_method,segments,send_type,scheduled_at,status,push_status)
    values(auth.uid(),p_request_id,nullif(btrim(p_title),''),btrim(p_content),p_media_path,
      case when p_media_path is not null then '/storage/v1/object/authenticated/admin-content/' || p_media_path end,
      p_message_types,p_delivery_methods,p_segments,
      case when p_scheduled_at is null then 'immediate' else 'scheduled' end,p_scheduled_at,'draft',
      case when 'push'=any(p_delivery_methods) then 'not_configured' else 'not_requested' end)
    returning * into v_message;

    -- Snapshot the audience at submission. UNION-like OR semantics avoid duplicate users.
    insert into public.message_recipients(message_id,user_id,recipient_segment)
    select v_message.id,p.id,array_to_string(p_segments,',')
    from public.profiles p join auth.users u on u.id=p.id
    where not coalesce(p.is_blocked,false) and (u.banned_until is null or u.banned_until<=now())
    and (
      'all'=any(p_segments)
      or ('active_famous'=any(p_segments) and (p.is_vip or p.verified or p.last_seen_at>=now()-interval '7 days'))
      or ('new_users'=any(p_segments) and p.created_at>=now()-interval '30 days')
      or ('agents'=any(p_segments) and p.is_agent)
      or ('recharge_agents'=any(p_segments) and exists(select 1 from public.recharge_agents a where a.user_id=p.id and a.is_active))
      or ('recent_chargers'=any(p_segments) and exists(select 1 from public.recharge_agent_transfers t where t.client_user_id=p.id and t.amount>0 and t.created_at>=now()-interval '30 days'))
      or ('inactive_chargers'=any(p_segments)
        and exists(select 1 from public.recharge_agent_transfers t where t.client_user_id=p.id and t.amount>0 and t.created_at<now()-interval '5 months')
        and not exists(select 1 from public.recharge_agent_transfers t where t.client_user_id=p.id and t.amount>0 and t.created_at>=now()-interval '5 months'))
    );
    get diagnostics v_count=row_count;
    if v_count=0 then raise exception 'No users match the selected segments'; end if;
    update public.admin_messages set total_recipients=v_count,
      status=case when p_scheduled_at is null then 'sent' else 'scheduled' end,
      sent_at=case when p_scheduled_at is null then now() end
      where id=v_message.id returning * into v_message;
  end if;
  if v_message.push_status='not_configured' then
    v_warning := 'تم حفظ التوصيل داخل التطبيق. Push غير مفعّل ولم يتم إرساله.';
  end if;
  return jsonb_build_object('success',true,'messageId',v_message.id,'status',v_message.status,
    'recipientCount',v_message.total_recipients,'warning',v_warning,'pushStatus',v_message.push_status);
end;
$$;
revoke all on function public.send_admin_system_message(uuid,text,text[],text[],text[],text,text,timestamptz) from public,anon;
grant execute on function public.send_admin_system_message(uuid,text,text[],text[],text[],text,text,timestamptz) to authenticated;

create or replace function public.get_my_admin_system_messages(p_count_only boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  with delivered as (
    select r.id,r.is_read,m.title,m.content,m.media_path,m.media_url,m.message_type,
      coalesce(m.sent_at,m.created_at) as created_at
    from public.message_recipients r join public.admin_messages m on m.id=r.message_id
    where r.user_id=auth.uid() and m.status='sent' and 'in_app'=any(m.delivery_method)
  ) select jsonb_build_object(
    'unread',(select count(*) from delivered where not is_read),
    'messages',case when p_count_only then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at desc)
      from (select * from delivered order by created_at desc limit 50) d),'[]'::jsonb) end);
$$;
revoke all on function public.get_my_admin_system_messages(boolean) from public,anon;
grant execute on function public.get_my_admin_system_messages(boolean) to authenticated;

-- Avoid recursive policies between parent and recipients.
create or replace function public.can_read_admin_system_message(p_message_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.admin_messages m where m.id=p_message_id and
    ((m.created_by=auth.uid() and public.can_send_admin_system_message()) or
      (m.status='sent' and 'in_app'=any(m.delivery_method) and exists(
        select 1 from public.message_recipients r where r.message_id=m.id and r.user_id=auth.uid()))));
$$;
revoke all on function public.can_read_admin_system_message(uuid) from public,anon;
grant execute on function public.can_read_admin_system_message(uuid) to authenticated;

do $$ declare p record; begin
  for p in select tablename,policyname from pg_policies where schemaname='public'
    and tablename in ('admin_messages','message_recipients') loop
    execute format('drop policy %I on public.%I',p.policyname,p.tablename);
  end loop;
end $$;
alter table public.admin_messages enable row level security;
alter table public.message_recipients enable row level security;
revoke all on public.admin_messages,public.message_recipients from anon,authenticated;
grant select on public.admin_messages,public.message_recipients to authenticated;
grant update(is_read,read_at) on public.message_recipients to authenticated;
create policy admin_message_read on public.admin_messages for select to authenticated
  using(public.can_read_admin_system_message(id));
create policy admin_recipient_read on public.message_recipients for select to authenticated
  using(user_id=auth.uid() and public.can_read_admin_system_message(message_id));
create policy admin_recipient_mark_read on public.message_recipients for update to authenticated
  using(user_id=auth.uid() and public.can_read_admin_system_message(message_id))
  with check(user_id=auth.uid() and public.can_read_admin_system_message(message_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('admin-content','admin-content',false,104857600,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']);
create or replace function public.can_read_admin_message_attachment(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (public.can_send_admin_system_message() and split_part(p_path,'/',2)=auth.uid()::text)
    or exists(select 1 from public.admin_messages m where m.media_path=p_path and public.can_read_admin_system_message(m.id));
$$;
revoke all on function public.can_read_admin_message_attachment(text) from public,anon;
grant execute on function public.can_read_admin_message_attachment(text) to authenticated;
create policy admin_attachment_upload on storage.objects for insert to authenticated
  with check(bucket_id='admin-content' and public.can_send_admin_system_message()
    and name ~ ('^admin-messages/' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$'));
create policy admin_attachment_read on storage.objects for select to authenticated
  using(bucket_id='admin-content' and public.can_read_admin_message_attachment(name));

create or replace function public.dispatch_due_admin_system_messages()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.admin_messages set status='sent',sent_at=now()
    where status='scheduled' and request_id is not null and scheduled_at<=now();
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;
revoke all on function public.dispatch_due_admin_system_messages() from public,anon,authenticated;
grant execute on function public.dispatch_due_admin_system_messages() to service_role;
create extension if not exists pg_cron;
select cron.schedule('admin-messages-delivery','* * * * *','select public.dispatch_due_admin_system_messages();');
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='message_recipients') then
    alter publication supabase_realtime add table public.message_recipients;
  end if;
end $$;

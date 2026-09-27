-- Drain unread messages first so older unread rows remain reachable without changing the UI.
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
      from (select * from delivered order by is_read asc, created_at desc limit 50) d),'[]'::jsonb) end);
$$;
revoke all on function public.get_my_admin_system_messages(boolean) from public,anon;
grant execute on function public.get_my_admin_system_messages(boolean) to authenticated;


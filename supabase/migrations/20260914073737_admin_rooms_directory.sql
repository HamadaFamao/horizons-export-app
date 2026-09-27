-- Admin directory: server-side paging/filtering, no PINs or private profile fields.
create function famo_private.admin_rooms_directory(p_search text,p_filters jsonb,p_page integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not famo_private.can_manage_rooms() then raise exception 'room_management_required' using errcode='42501'; end if;
 if p_page is null or p_page<0 or p_page>100000 or p_filters is null or jsonb_typeof(p_filters)<>'object' then
   raise exception 'invalid_directory_request' using errcode='22023';
 end if;
 return (
 with matching as (
   select r.created_at,r.id,to_jsonb(r)-array['pin_hash','lock_pin'] || jsonb_build_object(
     'owner',jsonb_build_object('id',p.id,'name',p.name,'profile_id',p.profile_id),
     'participant_count',presence.n) as item
   from public.live_rooms r join public.profiles p on p.id=r.owner_user_id
   cross join lateral (select count(*) n from public.live_room_participants a
     where a.room_id=r.id and a.left_at is null and a.last_seen_at>now()-interval '2 minutes'
     and not coalesce(a.is_banned,false)) presence
   where (coalesce(p_search,'')='' or r.title ilike '%'||p_search||'%' or p.name ilike '%'||p_search||'%'
     or r.public_room_id::text=p_search or r.id::text=p_search or p.profile_id::text=p_search)
   and (coalesce(p_filters->>'status','')='' or r.status=p_filters->>'status')
   and (coalesce(p_filters->>'visibility','')='' or r.visibility=p_filters->>'visibility')
   and (coalesce(p_filters->>'category','')='' or r.category=p_filters->>'category')
   and (coalesce(p_filters->>'owner','')='' or p.name ilike '%'||(p_filters->>'owner')||'%' or p.profile_id::text=p_filters->>'owner')
   and (coalesce(p_filters->>'presence','')='' or (p_filters->>'presence'='online' and presence.n>0)
     or (p_filters->>'presence'='offline' and presence.n=0))
   and (coalesce(p_filters->>'missing','')='' or (p_filters->>'missing'='cover' and nullif(btrim(r.avatar_url),'') is null)
     or (p_filters->>'missing'='background' and nullif(btrim(r.background_url),'') is null))
 ), paged as (
   select * from matching order by
     case when p_filters->>'sort'='oldest' then created_at end asc,
     case when coalesce(p_filters->>'sort','newest')<>'oldest' then created_at end desc,id
   limit 20 offset p_page*20
 )
 select jsonb_build_object('count',(select count(*) from matching),'rooms',coalesce((select jsonb_agg(item) from paged),'[]'::jsonb))
 );
end $$;
revoke all on function famo_private.admin_rooms_directory(text,jsonb,integer) from public,anon;
grant execute on function famo_private.admin_rooms_directory(text,jsonb,integer) to authenticated;
create function public.admin_rooms_directory(p_search text default '',p_filters jsonb default '{}',p_page integer default 0)
returns jsonb language sql security invoker set search_path='' as $$
 select famo_private.admin_rooms_directory(p_search,p_filters,p_page);
$$;
revoke all on function public.admin_rooms_directory(text,jsonb,integer) from public,anon;
grant execute on function public.admin_rooms_directory(text,jsonb,integer) to authenticated;

create or replace function public.finish_live_room_pk_session(p_pk_session_id uuid,p_winner_side text,p_winner_user_id uuid default null)
returns json language plpgsql security definer set search_path='' as $$
declare s public.live_room_pk_sessions%rowtype;
begin
 select * into s from public.live_room_pk_sessions where id=p_pk_session_id for update;
 if auth.uid() is null or not found or not coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
  or not coalesce(public.room_voice_access(s.room_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 return famo_private.voice_pk_finalize(p_pk_session_id);
end $$;
revoke all on function public.finish_live_room_pk_session(uuid,text,uuid) from public,anon;



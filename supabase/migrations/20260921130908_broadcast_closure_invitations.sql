begin;
set local lock_timeout='5s';

-- Evaluate all existing bans, QA and relationship boundaries before an explicit
-- Host invitation can supply the one missing, Session-specific access grant.
create or replace function famo_private.live_invitation_eligible(a uuid,r uuid,b famo_private.broadcasts)
returns boolean language plpgsql stable set search_path='' as $$
declare candidate famo_private.broadcasts:=b;
begin
 if b.visibility='private' and a=b.host_id then candidate.visibility='public';end if;
 return r<>a and famo_private.broadcast_allowed(a,b)
 and famo_private.broadcast_allowed(r,candidate)
 and exists(select 1 from auth.users where id=r and deleted_at is null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now()))
 and famo_private.connections_allowed(a,r)
 and exists(select 1 from public.profiles where id=r and not coalesce(is_blocked,false) and not coalesce(do_not_disturb,false));
end$$;
revoke all on function famo_private.live_invitation_eligible(uuid,uuid,famo_private.broadcasts) from public,anon,authenticated,service_role;

do $$declare original text;changed text;needle text;replacement text;begin
 select pg_get_functiondef('famo_private.broadcast_interaction_base_api(uuid,text,jsonb)'::regprocedure) into original;
 needle:=$old$if delivery is not null then
   insert into public.notifications$old$;
 replacement:=$new$if delivery is not null then
   if b.visibility='private' and p_actor=b.host_id then
    insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,rid)
     on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
   end if;
   insert into public.notifications$new$;
 if position(needle in original)=0 then raise exception 'closure_invitation_definition_changed';end if;
 changed:=replace(original,needle,replacement);execute changed;

 select pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure) into original;
 needle:=$old$elsif p_action='guest_invite' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;$old$;
 replacement:=$new$elsif p_action='guest_invite' then
 if p_actor<>b.host_id and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if (select count(*) from famo_private.broadcast_members where broadcast_id=b.id and admitted and role='guest' and seat is not null)>=4 then raise exception 'broadcast_full';end if;$new$;
 if position(needle in original)=0 then raise exception 'closure_guest_definition_changed';end if;
 changed:=replace(original,needle,replacement);
 needle:=$old$if b.visibility='private' then perform famo_private.broadcast_core_api(p_actor,'allow',p_body);end if;$old$;
 replacement:=$new$if b.visibility='private' then
  insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,target)
   on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
 end if;$new$;
 if position(needle in changed)=0 then raise exception 'closure_guest_access_definition_changed';end if;
 execute replace(changed,needle,replacement);
end$$;
commit;

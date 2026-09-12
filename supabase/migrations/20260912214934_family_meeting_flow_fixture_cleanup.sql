-- Remove only the isolated Family created by the lifecycle regression.
-- The table lock keeps other writers out until the original guard is restored.
set local lock_timeout='3s';
set local statement_timeout='15s';
do $cleanup$
declare v_family uuid; v_chat uuid; n integer;
begin
select id into v_family from public.agencies where name='LiveKit regression fc33c61e-0c10-4c36-b5f2-53040bddf100';
if v_family is null then return; end if;
select id into strict v_chat from public.agency_chats where agency_id=v_family;
if (select count(*) from public.agency_messages where chat_id=v_chat)<>1
  or not exists(select 1 from public.agency_messages where chat_id=v_chat and content='Isolated meeting flow regression')
  or exists(select 1 from public.agency_memberships m join auth.users u on u.id=m.user_id where m.agency_id=v_family)
  then raise exception 'fixture cleanup precondition failed'; end if;
lock table public.agency_messages in access exclusive mode;
alter table public.agency_messages disable trigger family_message_guard;
delete from public.agency_messages where chat_id=v_chat and content='Isolated meeting flow regression';
get diagnostics n=row_count;
if n<>1 then raise exception 'fixture message mismatch'; end if;
alter table public.agency_messages enable trigger family_message_guard;
delete from public.agencies where id=v_family;
end $cleanup$;

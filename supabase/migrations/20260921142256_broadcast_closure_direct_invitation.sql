begin;
set local lock_timeout='5s';

-- A successfully inserted direct share from the Host is an explicit invitation.
-- The existing message RLS, payment and delivery guards remain in force. A grant
-- rolls back with its message; request replay does not insert and cannot regrant.
create function famo_private.grant_delivered_live_invitation()
returns trigger language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; recipient uuid; content_id uuid;
begin
 if new.shared_content->>'kind' is distinct from 'live' then return new;end if;
 if auth.uid() is null or auth.uid()<>new.sender_id then return new;end if;
 content_id:=(new.shared_content->>'id')::uuid;
 select * into b from famo_private.broadcasts
  where (id=content_id or channel_id=content_id) and state in ('live','reconnecting')
  order by created_at desc limit 1 for update;
 if not found or b.visibility<>'private' or b.host_id<>new.sender_id then return new;end if;
 select case when user_a=new.sender_id then user_b else user_a end into recipient
  from public.threads where id=new.thread_id and new.sender_id in(user_a,user_b);
 if recipient is null or not famo_private.live_invitation_eligible(new.sender_id,recipient,b) then
  raise exception 'live_invitation_unavailable' using errcode='42501';
 end if;
 insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,recipient)
  on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
 return new;
end$$;
revoke all on function famo_private.grant_delivered_live_invitation() from public,anon,authenticated,service_role;
create trigger delivered_live_invitation after insert on public.messages
 for each row when (new.shared_content->>'kind'='live')
 execute function famo_private.grant_delivered_live_invitation();
commit;

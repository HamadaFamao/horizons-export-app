-- Measured QA feedback amplification: each unchanged provider observation emitted
-- realtime invalidations, causing all state and Chat readers to fetch again.
-- Keep every lease/observation write and all authorization/reconciliation intact.
-- Only suppress the notification when no externally meaningful field changed.
create or replace function famo_private.broadcast_signal() returns trigger
language plpgsql security definer set search_path='' as $$
declare bid uuid; recipient uuid;
begin
 if tg_table_name='broadcasts' then
  if tg_op='UPDATE' and
   (to_jsonb(new)-array['lease_id','lease_until','observed_at']) =
   (to_jsonb(old)-array['lease_id','lease_until','observed_at']) then return new;end if;
  bid=new.id;
 else bid=new.broadcast_id;end if;
 insert into public.broadcast_signals(broadcast_id) values(bid)
 on conflict(broadcast_id) do update set revision=gen_random_uuid();
 if tg_table_name='broadcast_guest_requests' then
  for recipient in select host_id from famo_private.broadcasts where id=bid union select new.user_id order by 1 loop
   insert into public.creator_invitation_signals(user_id) values(recipient)
   on conflict(user_id) do update set revision=gen_random_uuid(),updated_at=now();
  end loop;
 end if;
 return new;
end$$;
-- CREATE OR REPLACE preserves the existing private function grants and triggers.

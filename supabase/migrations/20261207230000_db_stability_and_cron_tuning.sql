begin;
set local lock_timeout = '5s';

do $$
declare
  v_job_id bigint;
  rec record;
begin
  for rec in
    select * from (values
      ('famo-broadcast-core', '15 seconds'),
      ('famo-voice-room-pk-expiry', '20 seconds'),
      ('famo-live-pk-expiry', '15 seconds'),
      ('voice-media-worker', '15 seconds'),
      ('famo-demo-online-presence', '*/5 * * * *'),
      ('famo-competitions-automation', '*/2 * * * *')
    ) as t(jname, jsched)
  loop
    select jobid into v_job_id
    from cron.job
    where jobname = rec.jname
    limit 1;

    if v_job_id is not null then
      perform cron.alter_job(job_id => v_job_id, schedule => rec.jsched);
    end if;
  end loop;
end
$$;

create index if not exists idx_profiles_active_last_seen_at
  on public.profiles (last_seen_at desc)
  where coalesce(is_blocked, false) = false;

create index if not exists idx_broadcast_guest_requests_lookup
  on famo_private.broadcast_guest_requests (broadcast_id, status, kind);

do $$
begin
  delete from net._http_response
  where created < now() - interval '1 hour';
exception when others then
  null;
end
$$;

commit;

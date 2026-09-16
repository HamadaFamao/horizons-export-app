-- PostgREST safe-update protection requires an explicit predicate even for
-- a singleton table. Preserve the exact worker definition and its ACLs.
do $migration$
declare definition text;
begin
 select pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure) into definition;
 if position('set worker_seen_at=clock_timestamp();' in definition)=0
 or position('set webhook_seen_at=clock_timestamp();' in definition)=0 then
  raise exception 'Unexpected broadcast_worker definition: review before applying';
 end if;
 definition=replace(definition,'set worker_seen_at=clock_timestamp();','set worker_seen_at=clock_timestamp() where singleton=true;');
 definition=replace(definition,'set webhook_seen_at=clock_timestamp();','set webhook_seen_at=clock_timestamp() where singleton=true;');
 execute definition;
end
$migration$;

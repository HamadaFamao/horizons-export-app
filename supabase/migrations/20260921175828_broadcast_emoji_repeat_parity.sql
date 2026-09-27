-- Preserve auth, moderation and idempotency. Bound bursts without dropping the
-- Voice Room's rapid taps / 800ms press-and-hold interaction.
do $$
declare f record; definition text; changed integer=0;
begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='famo_private' and p.proname like 'broadcast_%' loop
  definition=pg_get_functiondef(f.oid);
  if position('broadcast_emoji_events' in definition)>0 and position('800 milliseconds' in definition)>0 then
   execute replace(definition,'interval ''800 milliseconds''',
    '(case when b.qa_test and b.stage_presentation->>''mode''=''classic'' and (select qa_creation_only from famo_private.broadcast_config where singleton) and exists(select 1 from famo_private.broadcast_qa_accounts q where q.user_id=p_actor and q.expires_at>now()) then interval ''100 milliseconds'' else interval ''800 milliseconds'' end)');
   changed=changed+1;
  end if;
 end loop;
 if changed<>1 then raise exception 'Expected one Emoji rate guard; found %',changed;end if;
end $$;

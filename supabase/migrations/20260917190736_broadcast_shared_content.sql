BEGIN;
SET LOCAL lock_timeout='5s';
-- Extend the existing identity-only message envelope. No copied Live title,
-- host/media data, admission, invitation or access grant is created by sharing.
-- Opening /live/:id still performs the existing QA/visibility/block checks.
DO $$
DECLARE definition text;
BEGIN
 definition:=pg_get_functiondef('famo_private.shared_content_valid(jsonb)'::regprocedure);
 IF position('''post'',''room'',''studio'',''profile''' in definition)=0 THEN
   RAISE EXCEPTION 'shared_content_validator_drift';
 END IF;
 definition:=replace(definition,'''post'',''room'',''studio'',''profile''','''post'',''room'',''studio'',''profile'',''live''');
 definition:=replace(definition,'''room'',''studio''','''room'',''studio'',''live''');
 EXECUTE definition;
 definition:=pg_get_functiondef('public.send_shared_content_message(uuid,uuid,jsonb,text)'::regprocedure);
 IF position('WHEN ''profile'' THEN ''Famo profile''' in definition)=0 THEN
   RAISE EXCEPTION 'shared_content_sender_drift';
 END IF;
 definition:=replace(definition,'WHEN ''profile'' THEN ''Famo profile''','WHEN ''profile'' THEN ''Famo profile'' WHEN ''live'' THEN ''Famo Live''');
 definition:=replace(definition,'WHEN ''profile'' THEN ''user''','WHEN ''profile'' THEN ''user'' WHEN ''live'' THEN ''live''');
 EXECUTE definition;
END $$;
COMMIT;

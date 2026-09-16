-- User-approved bounded quarantine, deliberately ordered before board cutover.
-- Financial outcome UNKNOWN. No refund, prize, debit, or wallet mutation.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.room_race_sessions,public.room_race_players IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA IF NOT EXISTS famo_private;
CREATE TABLE IF NOT EXISTS famo_private.legacy_game_manual_reviews(
 game text NOT NULL CHECK(game='race'),session_id uuid NOT NULL,
 classification text NOT NULL CHECK(classification='legacy_manual_review'),
 financial_outcome text NOT NULL CHECK(financial_outcome='undetermined'),
 original_session jsonb NOT NULL,original_players jsonb NOT NULL,
 reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(game,session_id)
);
ALTER TABLE famo_private.legacy_game_manual_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.legacy_game_manual_reviews FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.room_race_sessions DROP CONSTRAINT room_race_sessions_status_check;
ALTER TABLE public.room_race_sessions ADD CONSTRAINT room_race_sessions_status_check
 CHECK(status IN ('waiting','playing','finished','cancelled','legacy_manual_review'));

DO $quarantine$
DECLARE v_id uuid:='1a56cca5-06d5-4ec1-9689-150952ebb112';s jsonb;p jsonb;r famo_private.legacy_game_manual_reviews%rowtype;
BEGIN
 SELECT to_jsonb(x) INTO s FROM public.room_race_sessions x WHERE id=v_id FOR UPDATE;
 SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) INTO p FROM public.room_race_players x WHERE session_id=v_id;
 IF s IS NULL THEN RETURN;END IF; -- Clean/new environments have no historical session.
 SELECT * INTO r FROM famo_private.legacy_game_manual_reviews WHERE game='race' AND session_id=v_id;
 IF FOUND THEN
  IF s IS DISTINCT FROM jsonb_set(r.original_session,'{status}','"legacy_manual_review"') OR p IS DISTINCT FROM r.original_players THEN
   RAISE EXCEPTION 'legacy_review_snapshot_changed';
  END IF;
  RETURN;
 END IF;
 IF s IS DISTINCT FROM to_jsonb(jsonb_populate_record(null::public.room_race_sessions,'{"cancelled_at":null,"created_at":"2026-04-23T16:38:18.692717+00:00","created_by":"9a74a93d-1aa2-4426-86d8-bdc20974cc8e","current_turn_user_id":null,"entry_cost":100,"finished_at":null,"id":"1a56cca5-06d5-4ec1-9689-150952ebb112","max_players":2,"platform_fee_percent":10,"room_id":"bbcb63d6-f229-4f40-b87a-cefcb3e1a3b2","started_at":null,"status":"waiting","team_mode":false,"track_length":100,"winner_coins":null,"winner_id":null,"winner_team":null}'::jsonb)) OR p IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) FROM jsonb_populate_recordset(null::public.room_race_players,'[{"color":"#f43f5e","id":"d41791ad-2ba5-48ec-bf7f-fe1ff676a52c","joined_at":"2026-04-23T16:38:34.046543+00:00","last_roll":null,"left_at":null,"position":0,"refunded_at":null,"seat_number":1,"session_id":"1a56cca5-06d5-4ec1-9689-150952ebb112","team_key":null,"user_id":"9a74a93d-1aa2-4426-86d8-bdc20974cc8e"}]'::jsonb) x) THEN
  RAISE EXCEPTION 'legacy_race_evidence_changed_review_required';
 END IF;
 IF EXISTS(SELECT 1 FROM public.wallet_events e WHERE to_jsonb(e)::text LIKE '%'||v_id::text||'%')
 OR EXISTS(SELECT 1 FROM public.audit_log a WHERE to_jsonb(a)::text LIKE '%'||v_id::text||'%') THEN
  RAISE EXCEPTION 'legacy_race_new_financial_evidence_review_required';
 END IF;
 INSERT INTO famo_private.legacy_game_manual_reviews(game,session_id,classification,financial_outcome,original_session,original_players,reason)
 VALUES('race',v_id,'legacy_manual_review','undetermined',s,p,
 'Authoritative available records do not establish historical 100-Coin debit, refund or prize. Preserve for manual review; no automatic financial action.');
 UPDATE public.room_race_sessions SET status='legacy_manual_review' WHERE id=v_id;
 INSERT INTO public.audit_log(entity_type,entity_id,action,old_value,new_value,reason)
 VALUES('room_race_session',v_id::text,'phase_a_legacy_manual_review',s,jsonb_set(s,'{status}','"legacy_manual_review"'),
 'User-approved nonfinancial quarantine. Historical financial outcome undetermined; no balance change or settlement.');
END $quarantine$;

CREATE OR REPLACE FUNCTION famo_private.guard_legacy_race_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE old_id uuid;new_id uuid;
BEGIN
 IF TG_TABLE_NAME='room_race_sessions' THEN
  IF TG_OP<>'INSERT' THEN old_id:=OLD.id;END IF;
  IF TG_OP<>'DELETE' THEN new_id:=NEW.id;END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN old_id:=OLD.session_id;END IF;
  IF TG_OP<>'DELETE' THEN new_id:=NEW.session_id;END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM famo_private.legacy_game_manual_reviews WHERE game='race' AND session_id IN(old_id,new_id)) THEN
  RAISE EXCEPTION 'legacy_manual_review_no_automatic_action' USING ERRCODE='55000';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION famo_private.guard_legacy_race_review() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS phase_a_legacy_race_review ON public.room_race_sessions;
CREATE TRIGGER phase_a_legacy_race_review BEFORE INSERT OR UPDATE OR DELETE ON public.room_race_sessions
 FOR EACH ROW EXECUTE FUNCTION famo_private.guard_legacy_race_review();
DROP TRIGGER IF EXISTS phase_a_legacy_race_review ON public.room_race_players;
CREATE TRIGGER phase_a_legacy_race_review BEFORE INSERT OR UPDATE OR DELETE ON public.room_race_players
 FOR EACH ROW EXECUTE FUNCTION famo_private.guard_legacy_race_review();
COMMIT;

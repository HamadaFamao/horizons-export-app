-- Approved partial-Cycle payouts: a paid request is final, not an active request.
-- Preserve one pending/approved request per user/Cycle and every historical row.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $check$
BEGIN
  IF to_regclass('public.uq_withdraw_one_active_per_user_cycle') IS NULL
     OR to_regclass('public.uniq_gem_withdrawal_active_per_cycle_user') IS NULL THEN
    RAISE EXCEPTION 'withdrawal_active_index_missing';
  END IF;
END $check$;
DROP INDEX public.uq_withdraw_one_active_per_user_cycle;
CREATE UNIQUE INDEX uq_withdraw_one_active_per_user_cycle
  ON public.gem_withdrawal_requests (cycle_id, user_id)
  WHERE status IN ('pending', 'approved');
COMMENT ON INDEX public.uq_withdraw_one_active_per_user_cycle IS
  'One open request per owner/Cycle; paid history remains eligible for additional remaining-balance withdrawals.';
-- The second legacy index independently included paid rows. Preserve its
-- paid_by_recharge_agent state: submitted Agent payment is not final payment.
DROP INDEX public.uniq_gem_withdrawal_active_per_cycle_user;
CREATE UNIQUE INDEX uniq_gem_withdrawal_active_per_cycle_user
  ON public.gem_withdrawal_requests (cycle_id, user_id)
  WHERE status IN ('pending', 'approved', 'paid_by_recharge_agent');
COMMIT;

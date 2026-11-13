import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PremiumIdDialog from './PremiumIdDialog';
import { createPremiumIdClient } from '@/lib/premiumIdClient';
import { normalizeNumberSearch } from '@/lib/premiumIdCatalog';

const REASON_KEYS = {
  price: 's1.premium_auction.reason_price',
  reserved: 's1.premium_auction.reason_reserved',
};

const ERROR_KEYS = {
  not_authorized: 's1.premium_auction.err_not_authorized',
  not_accepting_offers: 's1.premium_auction.err_not_accepting_offers',
  offer_already_pending: 's1.premium_auction.err_offer_already_pending',
  offer_below_start_or_term_changed: 's1.premium_auction.err_offer_below_start',
  review_pending_bids_first: 's1.premium_auction.err_review_pending_first',
  listing_changed: 's1.premium_auction.err_listing_changed',
  number_unavailable: 's1.premium_auction.err_number_unavailable',
  public_store_number: 's1.premium_auction.err_public_store_number',
  use_store_checkout: 's1.premium_auction.err_use_store_checkout',
  existing_premium_id: 's1.premium_auction.err_existing_premium_id',
  bid_already_reviewed: 's1.premium_auction.err_bid_already_reviewed',
  offer_rate_limit: 's1.premium_auction.err_offer_rate_limit',
};

const STATUS_KEYS = {
  pending: 's1.premium_auction.status_pending',
  accepted: 's1.premium_auction.status_accepted',
  rejected: 's1.premium_auction.status_rejected',
  completed: 's1.premium_auction.status_completed',
  expired: 's1.premium_auction.status_expired',
};

const localDate = (offset) => {
  const d = new Date(Date.now() + offset);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function PremiumIdAuction({
  accountId,
  rpc,
  admin = false,
  onPay,
  searchNumber = '',
  checkoutBusy = false,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const formatDate = (v) => new Date(v).toLocaleString(lang);

  const client = useMemo(
    () =>
      createPremiumIdClient({
        accountId,
        storage: {
          getItem: (k) => localStorage.getItem('auction:' + k),
          setItem: (k, v) => localStorage.setItem('auction:' + k, v),
          removeItem: (k) => localStorage.removeItem('auction:' + k),
        },
        rpc: (method, p) =>
          rpc('premium_auction_write', {
            ...p,
            p_data: { ...p.p_data, expectedActor: accountId },
          }),
      }),
    [accountId, rpc]
  );

  const [data, setData] = useState(null);
  const [msgState, setMsgState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => client.pending());
  const [confirm, setConfirm] = useState(null);
  const [number, setNumber] = useState('');
  const [coins, setCoins] = useState('');
  const [days, setDays] = useState(30);
  const [start, setStart] = useState(() => localDate(0));
  const [end, setEnd] = useState(() => localDate(86400000));
  const [visible, setVisible] = useState(false);
  const [reason, setReason] = useState('price');

  const lock = useRef(false);
  const sequence = useRef(0);
  const feedback = useRef(null);

  const message = msgState?.key ? t(msgState.key) : msgState?.raw || '';

  useEffect(() => {
    if (message && confirm) feedback.current?.focus();
  }, [message, confirm]);

  const numberValue = normalizeNumberSearch(number);
  const listing = data?.listings.find((a) => a.number === numberValue);

  async function refresh() {
    const seq = ++sequence.current;
    const r = await rpc('premium_auction_read', { p_admin: admin, p_number: numberValue });
    if (r.error) throw Error(r.error.message);
    if (seq === sequence.current) setData(r.data);
  }

  useEffect(() => {
    const timer = setTimeout(
      () => refresh().catch((e) => setMsgState({ raw: e.message })),
      200
    );
    return () => {
      clearTimeout(timer);
      sequence.current++;
    };
  }, [numberValue, admin, rpc]);

  useEffect(() => {
    if (/^[1-9]\d{3,5}$/.test(searchNumber)) setNumber(searchNumber);
  }, [searchNumber]);

  useEffect(() => {
    if (listing && !admin) setDays(listing.days);
  }, [listing?.number, listing?.days, admin]);

  useEffect(() => {
    const timer = setInterval(() => refresh().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, [numberValue, admin, rpc]);

  async function send(retry = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = retry
        ? await client.retry()
        : await client.write(confirm.action, confirm.data);
      setConfirm(null);
      setMsgState({
        key: result.submitted
          ? 's1.premium_auction.msg_offer_sent'
          : result.status === 'accepted'
            ? 's1.premium_auction.msg_accepted'
            : result.status === 'rejected'
              ? 's1.premium_auction.msg_declined'
              : 's1.premium_auction.msg_saved',
      });
      await refresh();
    } catch (e) {
      if (e.definitive) client.clearRejected();
      const errKey = ERROR_KEYS[e.message];
      setMsgState(errKey ? { key: errKey } : { raw: e.message });
    } finally {
      setPending(client.pending());
      setBusy(false);
      lock.current = false;
    }
  }

  function review(action, details) {
    setMsgState(null);
    setConfirm({ action, data: details });
  }

  function submit() {
    if (!/^[1-9]\d{3,5}$/.test(numberValue) || !Number.isSafeInteger(+coins) || +coins < 1) {
      setMsgState({ key: 's1.premium_auction.validation_submit' });
      return;
    }
    review('submit', { number: numberValue, coins: +coins, days: +days });
  }

  function save() {
    if (
      !/^[1-9]\d{3,5}$/.test(numberValue) ||
      !Number.isSafeInteger(+coins) ||
      +coins < 1 ||
      !start ||
      !end ||
      new Date(end) <= new Date(start)
    ) {
      setMsgState({ key: 's1.premium_auction.validation_save' });
      return;
    }
    review('save', {
      number: numberValue,
      coins: +coins,
      days: +days,
      opensAt: new Date(start).toISOString(),
      closesAt: new Date(end).toISOString(),
      visible,
      version: listing?.version,
    });
  }

  const pendingCount = data?.requests.filter((b) => b.status === 'pending').length || 0;

  return (
    <section
      className="premium-auction"
      aria-label={admin ? t('s1.premium_auction.admin_aria') : t('s1.premium_auction.user_aria')}
    >
      <header>
        <span className="store-eyebrow">{t('s1.premium_auction.eyebrow')}</span>
        <h2>{admin ? t('s1.premium_auction.admin_title') : t('s1.premium_auction.user_title')}</h2>
        <p>
          {admin
            ? t('s1.premium_auction.admin_pending_summary', { num: pendingCount })
            : t('s1.premium_auction.user_subtitle')}
        </p>
      </header>

      {admin && pendingCount > 0 && (
        <a className="auction-pending-notice" href="#auction-incoming" role="status">
          {pendingCount === 1
            ? t('s1.premium_auction.pending_banner_single', { num: pendingCount })
            : t('s1.premium_auction.pending_banner_plural', { num: pendingCount })}
        </a>
      )}

      <p role="status" aria-live="polite">
        {message}
      </p>

      {pending && (
        <div className="premium-feedback">
          <p>{t('s1.premium_auction.previous_request_paused')}</p>
          <button disabled={busy} onClick={() => send(true)}>
            {t('s1.premium_auction.retry_saved_request')}
          </button>
        </div>
      )}

      <button
        disabled={busy}
        onClick={() => refresh().catch((e) => setMsgState({ raw: e.message }))}
      >
        {t('s1.premium_auction.refresh_offers')}
      </button>

      {!data ? (
        <p>{t('s1.premium_auction.loading_offers')}</p>
      ) : (
        <>
          <div className="premium-grid">
            {data.listings.map((a) => {
              const itemPending = data.requests.filter(
                (b) => b.number === a.number && b.status === 'pending'
              ).length;
              return (
                <article key={a.number}>
                  <strong className="premium-number">{a.number}</strong>
                  {admin && itemPending > 0 && (
                    <a className="auction-pending-notice" href="#auction-incoming">
                      {t('s1.premium_auction.item_awaiting_review', { num: itemPending })}
                    </a>
                  )}
                  <p>
                    {t('s1.premium_auction.from_coins_valid_days', {
                      coins: a.coins.toLocaleString(lang),
                      days: a.days,
                    })}
                  </p>
                  <p>
                    {a.closed
                      ? t('s1.premium_auction.closed')
                      : t('s1.premium_auction.closes_at', { date: formatDate(a.closesAt) })}
                  </p>
                  {a.lastRejected && (
                    <p>
                      {t('s1.premium_auction.last_declined_card', {
                        coins: a.lastRejected.toLocaleString(lang),
                        days: a.days,
                      })}
                    </p>
                  )}
                  <button
                    aria-pressed={numberValue === a.number}
                    onClick={() => {
                      setNumber(a.number);
                      setCoins(String(a.coins));
                      setDays(a.days);
                      if (admin) {
                        setStart(
                          new Date(
                            new Date(a.opensAt).getTime() -
                              new Date(a.opensAt).getTimezoneOffset() * 60000
                          )
                            .toISOString()
                            .slice(0, 16)
                        );
                        setEnd(
                          new Date(
                            new Date(a.closesAt).getTime() -
                              new Date(a.closesAt).getTimezoneOffset() * 60000
                          )
                            .toISOString()
                            .slice(0, 16)
                        );
                        setVisible(a.visible);
                      }
                    }}
                  >
                    {t('s1.premium_auction.choose_number', { number: a.number })}
                  </button>
                  {admin && (
                    <>
                      <button
                        disabled={busy || !!pending}
                        onClick={() =>
                          review('visibility', {
                            number: a.number,
                            version: a.version,
                            visible: !a.visible,
                          })
                        }
                      >
                        {a.visible
                          ? t('s1.premium_auction.hide_listing')
                          : t('s1.premium_auction.show_listing')}
                      </button>
                      <button
                        disabled={busy || !!pending || a.closed}
                        onClick={() => review('close', { number: a.number, version: a.version })}
                      >
                        {t('s1.premium_auction.close_offers')}
                      </button>
                    </>
                  )}
                </article>
              );
            })}
          </div>

          <div className="premium-controls">
            <label>
              {t('s1.premium_auction.field_premium_id')}
              <input
                inputMode="numeric"
                value={number}
                maxLength={6}
                placeholder={t('s1.premium_auction.placeholder_number')}
                onChange={(e) => setNumber(e.target.value)}
              />
            </label>
            <label>
              {admin
                ? t('s1.premium_auction.field_starting_price')
                : t('s1.premium_auction.field_your_offer')}
              <input
                type="number"
                min="1"
                step="1"
                value={coins}
                onChange={(e) => setCoins(e.target.value)}
              />
            </label>
            <label>
              {t('s1.premium_auction.field_duration')}
              <select
                disabled={!admin && !!listing}
                value={days}
                onChange={(e) => setDays(+e.target.value)}
              >
                <option value={30}>{t('s1.premium_auction.days_option', { days: 30 })}</option>
                <option value={365}>{t('s1.premium_auction.days_option', { days: 365 })}</option>
              </select>
            </label>
          </div>

          {!admin &&
            data.history
              .filter((h) => h.days === days)
              .map((h) => (
                <p key={h.days}>
                  {t('s1.premium_auction.last_declined_history', {
                    coins: h.coins.toLocaleString(lang),
                    days: h.days,
                  })}
                </p>
              ))}

          {admin ? (
            <>
              <label>
                {t('s1.premium_auction.field_opens')}
                <input
                  type="datetime-local"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                {t('s1.premium_auction.field_closes')}
                <input
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => setVisible(e.target.checked)}
                />{' '}
                {t('s1.premium_auction.show_in_store_checkbox')}
              </label>
              <button className="premium-pay" disabled={busy || !!pending} onClick={save}>
                {t('s1.premium_auction.review_settings_btn')}
              </button>
              <p>{t('s1.premium_auction.admin_closing_note')}</p>
            </>
          ) : (
            <>
              <button className="premium-pay" disabled={busy || !!pending} onClick={submit}>
                {t('s1.premium_auction.make_offer_btn')}
              </button>
              <p>{t('s1.premium_auction.unlisted_request_note')}</p>
            </>
          )}

          <h3 id="auction-incoming">
            {admin
              ? t('s1.premium_auction.incoming_offers_heading')
              : t('s1.premium_auction.my_offers_heading')}
          </h3>

          {admin && (
            <label>
              {t('s1.premium_auction.rejection_reason_label')}
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="price">{t('s1.premium_auction.reason_opt_price')}</option>
                <option value="reserved">{t('s1.premium_auction.reason_opt_reserved')}</option>
              </select>
            </label>
          )}

          {!data.requests.length && <p>{t('s1.premium_auction.no_offers_yet')}</p>}

          {[...data.requests]
            .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
            .map((b) => {
              const statusText = STATUS_KEYS[b.status] ? t(STATUS_KEYS[b.status]) : b.status;
              return (
                <article key={b.id}>
                  {admin && b.status === 'pending' && (
                    <p className="auction-pending-notice">
                      {t('s1.premium_auction.awaiting_decision')}
                    </p>
                  )}
                  <strong className="premium-number">{b.number}</strong>
                  {admin && (
                    <p>
                      {t('s1.premium_auction.bidder_original_id', {
                        name: b.name,
                        id: b.originalId,
                      })}
                    </p>
                  )}
                  <p>
                    {t('s1.premium_auction.bid_summary_line', {
                      coins: b.coins.toLocaleString(lang),
                      days: b.days,
                      status: statusText,
                    })}
                  </p>
                  {b.reason && REASON_KEYS[b.reason] && <p>{t(REASON_KEYS[b.reason])}</p>}
                  {b.status === 'accepted' && (
                    <p>
                      {b.payable
                        ? t('s1.premium_auction.complete_payment_by', {
                            date: formatDate(b.expiresAt),
                          })
                        : t('s1.premium_auction.payment_window_ended')}
                    </p>
                  )}
                  {admin && b.status === 'pending' && (
                    <>
                      <button
                        className="premium-pay"
                        disabled={busy || !!pending}
                        onClick={() =>
                          review('accept', {
                            number: b.number,
                            bidId: b.id,
                            expectedCoins: b.coins,
                            name: b.name,
                            originalId: b.originalId,
                            days: b.days,
                          })
                        }
                      >
                        {t('s1.premium_auction.accept_reserve_btn')}
                      </button>
                      <button
                        disabled={busy || !!pending}
                        onClick={() =>
                          review('reject', {
                            number: b.number,
                            bidId: b.id,
                            expectedCoins: b.coins,
                            name: b.name,
                            originalId: b.originalId,
                            days: b.days,
                            reason,
                          })
                        }
                      >
                        {t('s1.premium_auction.reject_offer_btn')}
                      </button>
                    </>
                  )}
                  {!admin && b.payable && (
                    <button
                      className="premium-pay"
                      disabled={busy || checkoutBusy}
                      onClick={() => onPay(b.number, b.coins, b.days, b.offerId)}
                    >
                      {t('s1.premium_auction.review_payment_btn', {
                        coins: b.coins.toLocaleString(lang),
                      })}
                    </button>
                  )}
                </article>
              );
            })}
        </>
      )}

      {confirm && (
        <PremiumIdDialog
          title={
            confirm.action === 'submit'
              ? t('s1.premium_auction.confirm_offer_title')
              : t('s1.premium_auction.review_change_title')
          }
          busy={busy}
          onClose={() => setConfirm(null)}
        >
          <div
            ref={feedback}
            tabIndex={-1}
            className={message ? 'auction-action-feedback' : ''}
            role="alert"
            aria-live="assertive"
          >
            {message}
          </div>
          {busy && <p role="status">{t('s1.premium_auction.processing_wait')}</p>}
          <strong className="premium-number">{confirm.data.number}</strong>
          {confirm.data.coins && (
            <p>
              {t('s1.premium_auction.confirm_coins_days', {
                coins: confirm.data.coins.toLocaleString(lang),
                days: confirm.data.days,
              })}
            </p>
          )}
          {confirm.data.originalId && (
            <p>
              {t('s1.premium_auction.confirm_account_line', {
                name: confirm.data.name,
                id: confirm.data.originalId,
                days: confirm.data.days,
              })}
            </p>
          )}
          {confirm.data.expectedCoins && (
            <p>
              {t('s1.premium_auction.confirm_expected_coins', {
                coins: confirm.data.expectedCoins.toLocaleString(lang),
              })}
            </p>
          )}
          {confirm.action === 'accept' && <p>{t('s1.premium_auction.confirm_accept_note')}</p>}
          {confirm.action === 'reject' && REASON_KEYS[confirm.data.reason] && (
            <p>{t(REASON_KEYS[confirm.data.reason])}</p>
          )}
          {confirm.action === 'visibility' && (
            <p>
              {confirm.data.visible
                ? t('s1.premium_auction.confirm_show_listing')
                : t('s1.premium_auction.confirm_hide_listing')}
            </p>
          )}
          {confirm.action === 'close' && <p>{t('s1.premium_auction.confirm_close_note')}</p>}
          {confirm.action === 'save' && (
            <p>
              {t('s1.premium_auction.confirm_save_schedule', {
                opens: formatDate(confirm.data.opensAt),
                closes: formatDate(confirm.data.closesAt),
              })}{' '}
              {confirm.data.visible
                ? t('s1.premium_auction.visible_during_period')
                : t('s1.premium_auction.hidden_during_period')}
            </p>
          )}
          <p>{t('s1.premium_auction.no_coins_charged_note')}</p>
          <button disabled={busy} onClick={() => setConfirm(null)}>
            {t('s1.common.cancel')}
          </button>
          <button className="premium-pay" disabled={busy || !!pending} onClick={() => send()}>
            {busy
              ? t('s1.premium_auction.processing_short')
              : confirm.action === 'submit'
                ? t('s1.premium_auction.confirm_offer_btn')
                : t('s1.premium_auction.confirm_change_btn')}
          </button>
        </PremiumIdDialog>
      )}
    </section>
  );
}

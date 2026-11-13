import PremiumIdAuction from '@/components/PremiumIdAuction';
import PremiumIdDialog from '@/components/PremiumIdDialog';
import PremiumIdCatalog from '@/components/PremiumIdCatalog';
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { createPremiumIdClient } from '@/lib/premiumIdClient';
import { premiumIdEnabled } from '@/lib/premiumIdFeature';
import './premium-id.css';

const auctionEnabled = import.meta.env.VITE_PREMIUM_AUCTION_ENABLED === 'true';
const auctionRpc = (method, params) => supabase.rpc(method, params);

export default function PremiumIdPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  if (!premiumIdEnabled) {
    return (
      <main className="premium-shop">
        <h1>{t('s1.premium_page.title')}</h1>
        <p>{t('s1.premium_page.not_available')}</p>
        <Link to="/store">{t('s1.premium_page.back_to_store')}</Link>
      </main>
    );
  }
  return user?.id ? <AccountShop key={user.id} accountId={user.id} /> : null;
}

function AccountShop({ accountId }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;

  const client = useMemo(
    () =>
      createPremiumIdClient({
        accountId,
        rpc: async (method, params) => {
          if (method === 'premium_id_write') {
            params = { ...params, p_data: { ...params.p_data, expectedActor: accountId } };
          }
          return supabase.rpc(method, params);
        },
      }),
    [accountId]
  );

  const paymentLock = useRef(false);
  const [success, setSuccess] = useState(null);
  const [auctionSearch, setAuctionSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [mine, setMine] = useState(null);
  const [days, setDays] = useState(30);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msgState, setMsgState] = useState(null);
  const [pending, setPending] = useState(() => client.pending());

  async function refresh() {
    const m = await client.read('mine');
    setMine(m);
    setRevision((n) => n + 1);
    setPending(client.pending());
  }

  useEffect(() => {
    let alive = true;
    client
      .read('mine')
      .then((m) => {
        if (alive) {
          setMine(m);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (alive) {
          setMsgState({ raw: e.message });
          setLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [client]);

  async function send(retry = false) {
    if (paymentLock.current) return;
    paymentLock.current = true;
    setBusy(true);
    setMsgState({ key: 's1.premium_page.confirming_request' });
    try {
      const intent = retry ? client.pending()?.data?.intent : quote?.intent;
      const receipt = retry ? await client.retry() : await client.write('purchase', quote);
      setQuote(null);
      setSuccess({ ...receipt, intent });
      setMsgState({ key: 's1.premium_page.payment_confirmed' });
      try {
        await refresh();
      } catch {
        setMsgState({ key: 's1.premium_page.payment_confirmed_refresh_warn' });
      }
    } catch (e) {
      if (e.definitive) {
        client.clearRejected();
        setQuote(null);
        setRevision((n) => n + 1);
      }
      setMsgState(
        e.message?.includes('number_unavailable')
          ? { key: 's1.premium_page.number_unavailable' }
          : { raw: e.message }
      );
    } finally {
      setPending(client.pending());
      setBusy(false);
      paymentLock.current = false;
    }
  }

  const select = (number, cost, term, offerId) =>
    setQuote({
      number,
      expectedCoins: cost,
      days: term,
      intent: mine?.leases.some((l) => l.number === number) ? 'renew' : 'purchase',
      ...(offerId ? { offerId } : { priceVersion: 1 }),
    });

  const message = msgState?.key ? t(msgState.key) : msgState?.raw || '';

  return (
    <main className="premium-shop">
      <Link to="/store">{t('s1.premium_page.back_to_store_arrow')}</Link>
      <header className="premium-brand-heading">
        <span className="store-eyebrow">{t('s1.premium_page.eyebrow')}</span>
        <h1>{t('s1.premium_page.hero_title')}</h1>
      </header>
      <p>{t('s1.premium_page.hero_subtitle')}</p>
      <p role="status" aria-live="polite">
        {message || (!loaded ? t('s1.premium_page.loading_account') : '')}
      </p>

      {pending && <p>{t('s1.premium_page.pending_notice')}</p>}
      {pending && (
        <button disabled={busy} onClick={() => send(true)}>
          {t('s1.premium_page.resolve_previous_arrow')}
        </button>
      )}

      <PremiumIdCatalog
        onSearch={setAuctionSearch}
        rpc={(method, params) => supabase.rpc(method, params)}
        days={days}
        setDays={setDays}
        onSelect={select}
        busy={busy}
        pending={pending}
        revision={revision}
      />

      {mine && (
        <details className="premium-owned">
          <summary>{t('s1.premium_page.manage_summary')}</summary>
          <section>
            <p>{t('s1.premium_page.activated_desc')}</p>
            <p>{t('s1.premium_page.original_id', { id: mine.canonicalId })}</p>
            {mine.leases.map((l) => (
              <article key={l.id}>
                <strong className="premium-number">{l.number}</strong>
                <p>
                  {l.expiresAt === 'infinity'
                    ? l.suspended
                      ? t('s1.premium_page.suspended_permanent')
                      : t('s1.premium_page.permanent_no_expiry')
                    : l.suspended
                      ? t('s1.premium_page.suspended_expires', {
                          date: new Date(l.expiresAt).toLocaleString(lang),
                        })
                      : l.active
                        ? t('s1.premium_page.active_until', {
                            date: new Date(l.expiresAt).toLocaleString(lang),
                          })
                        : t('s1.premium_page.expired_reserved_until', {
                            date: new Date(l.reservedUntil).toLocaleString(lang),
                          })}
                </p>
                {[30, 365].map((d) =>
                  l['coins' + d] ? (
                    <button
                      disabled={busy || !!pending || l.suspended}
                      key={d}
                      onClick={() => select(l.number, l['coins' + d], d)}
                    >
                      {t('s1.premium_page.renew_btn', {
                        days: d,
                        coins: l['coins' + d].toLocaleString(lang),
                      })}
                    </button>
                  ) : null
                )}
                {!l.coins30 && l.expiresAt !== 'infinity' && (
                  <p>{t('s1.premium_page.contact_admin_renewal')}</p>
                )}
              </article>
            ))}
            {mine.offers.map((o) => (
              <article key={o.id}>
                <h3>{t('s1.premium_page.private_offer', { number: o.number })}</h3>
                <p>
                  {t('s1.premium_page.offer_terms', {
                    days: o.days,
                    coins: o.coins.toLocaleString(lang),
                  })}
                </p>
                <button
                  disabled={busy || !!pending}
                  onClick={() => select(o.number, o.coins, o.days, o.id)}
                >
                  {t('s1.premium_page.review_offer')}
                </button>
              </article>
            ))}
            <p>{t('s1.premium_page.expiry_policy')}</p>
          </section>
        </details>
      )}

      {auctionEnabled ? (
        <PremiumIdAuction
          accountId={accountId}
          rpc={auctionRpc}
          searchNumber={auctionSearch}
          onPay={select}
          checkoutBusy={busy || !!pending}
        />
      ) : (
        <section>
          <h2>{t('s1.premium_page.exclusive_ids_title')}</h2>
          <p>{t('s1.premium_page.exclusive_ids_desc')}</p>
        </section>
      )}

      {quote && (
        <PremiumIdDialog
          title={
            quote.intent === 'renew'
              ? t('s1.premium_page.confirm_renewal_title')
              : t('s1.premium_page.confirm_purchase_title')
          }
          busy={busy}
          onClose={() => setQuote(null)}
        >
          <strong className="premium-number">{quote.number}</strong>
          <p>
            {mine?.leases.some((l) => l.number === quote.number && l.active)
              ? t('s1.premium_page.quote_terms_renew', {
                  coins: quote.expectedCoins.toLocaleString(lang),
                  days: quote.days,
                })
              : t('s1.premium_page.quote_terms_new', {
                  coins: quote.expectedCoins.toLocaleString(lang),
                  days: quote.days,
                })}
          </p>
          <p>{t('s1.premium_page.no_auto_renewal')}</p>
          {mine?.leases.some((l) => l.number !== quote.number && !l.active && !l.suspended) && (
            <p>{t('s1.premium_page.expired_release_note')}</p>
          )}
          <p role="status">{busy ? t('s1.premium_page.processing_payment') : message}</p>
          <button autoFocus disabled={busy} onClick={() => setQuote(null)}>
            {t('s1.common.cancel')}
          </button>
          {pending && <p>{t('s1.premium_page.resolve_previous_first')}</p>}
          {pending && (
            <button disabled={busy} onClick={() => send(true)}>
              {t('s1.premium_page.resolve_previous')}
            </button>
          )}
          <button
            className="premium-pay"
            disabled={busy || !!pending}
            onClick={() => send()}
          >
            {t('s1.premium_page.confirm_pay_btn', {
              coins: quote.expectedCoins.toLocaleString(lang),
            })}
          </button>
        </PremiumIdDialog>
      )}

      {success && (
        <PremiumIdDialog
          title={
            success.intent === 'renew'
              ? t('s1.premium_page.renewed_title')
              : t('s1.premium_page.congrats_title')
          }
          onClose={() => setSuccess(null)}
        >
          <p>
            {success.intent === 'renew'
              ? t('s1.premium_page.renewed_desc')
              : t('s1.premium_page.active_now_desc')}
          </p>
          <strong className="premium-number">{success.number}</strong>
          <p>
            {t('s1.premium_page.active_until', {
              date: new Date(success.expiresAt).toLocaleString(lang),
            })}
          </p>
          <p>{t('s1.premium_page.original_unchanged')}</p>
          <button autoFocus className="premium-pay" onClick={() => setSuccess(null)}>
            {t('s1.premium_page.done')}
          </button>
        </PremiumIdDialog>
      )}
    </main>
  );
}

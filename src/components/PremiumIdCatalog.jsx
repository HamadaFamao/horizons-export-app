import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getPremiumCategories,
  getPremiumTierLabel,
  normalizeNumberSearch,
} from '@/lib/premiumIdCatalog';

export default function PremiumIdCatalog({
  rpc,
  days,
  setDays,
  onSelect,
  busy,
  revision = 0,
  onSearch,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('');
  const [digits, setDigits] = useState(0);
  const [page, setPage] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [retry, setRetry] = useState(0);

  const term = normalizeNumberSearch(search);
  const invalid = !/^[0-9]{0,6}$/.test(term);
  const key = JSON.stringify([term, tier, digits, page, revision, retry]);

  useEffect(() => {
    let alive = true;
    setHasError(false);
    if (invalid) return;
    const timer = setTimeout(() => {
      rpc('premium_id_catalog', {
        p_search: term,
        p_tier: tier,
        p_digits: digits,
        p_offset: page * 24,
      })
        .then(({ data, error }) => {
          if (!alive) return;
          if (error) throw Error(error.message);
          setSnapshot({ key, ...data });
        })
        .catch(() => {
          if (alive) setHasError(true);
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, invalid, rpc, term, tier, digits, page]);

  const loaded = snapshot?.key === key;
  const items = loaded ? snapshot.items : [];
  const total = loaded ? snapshot.total : 0;

  useEffect(() => {
    onSearch?.(term);
  }, [term, onSearch]);

  const filter = (fn, value) => {
    fn(value);
    setPage(0);
  };

  const categories = getPremiumCategories();

  return (
    <section className="premium-catalog">
      <header>
        <h2>{t('s1.premium_catalog.title')}</h2>
        <p>{t('s1.premium_catalog.subtitle')}</p>
      </header>

      <div
        className="premium-filter-tabs"
        role="group"
        aria-label={t('s1.premium_catalog.category_aria')}
      >
        {categories.map(([id, label, example]) => (
          <button key={id} aria-pressed={tier === id} onClick={() => filter(setTier, id)}>
            <span>{label}</span>
            {example && <small>{t('s1.premium_catalog.example_prefix', { example })}</small>}
          </button>
        ))}
      </div>

      <div
        className="premium-filter-tabs premium-digit-tabs"
        role="group"
        aria-label={t('s1.premium_catalog.length_aria')}
      >
        {[0, 4, 5, 6].map((n) => (
          <button key={n} aria-pressed={digits === n} onClick={() => filter(setDigits, n)}>
            {n
              ? t('s1.premium_catalog.n_digits', { digits: n })
              : t('s1.premium_catalog.any_length')}
          </button>
        ))}
      </div>

      <div className="premium-controls">
        <label>
          {t('s1.premium_catalog.search_label')}
          <input
            type="search"
            inputMode="numeric"
            maxLength={18}
            value={search}
            placeholder={t('s1.premium_catalog.search_placeholder')}
            onChange={(e) => {
              filter(setSearch, e.target.value);
              setTier('');
              setDigits(0);
            }}
          />
        </label>
        <label>
          {t('s1.premium_catalog.duration_label')}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={30}>{t('s1.premium_catalog.days_30')}</option>
            <option value={365}>{t('s1.premium_catalog.days_365_save')}</option>
          </select>
        </label>
      </div>

      {(term || tier || digits !== 0) && (
        <button
          onClick={() => {
            setSearch('');
            setTier('');
            setDigits(0);
            setPage(0);
          }}
        >
          {t('s1.premium_catalog.clear_filters')}
        </button>
      )}

      <div role="status" aria-live="polite">
        {invalid ? (
          t('s1.premium_catalog.invalid_digits')
        ) : hasError ? (
          <>
            <p>{t('s1.premium_catalog.load_error')}</p>
            <button onClick={() => setRetry((n) => n + 1)}>
              {t('s1.premium_catalog.retry_search')}
            </button>
          </>
        ) : !loaded ? (
          t('s1.premium_catalog.finding_numbers')
        ) : total === 1 ? (
          t('s1.premium_catalog.available_single', { total })
        ) : (
          t('s1.premium_catalog.available_plural', { total })
        )}
      </div>

      {!invalid && !hasError && loaded && !items.length && (
        <div className="premium-empty">
          <h3>{t('s1.premium_catalog.empty_title')}</h3>
          <p>{t('s1.premium_catalog.empty_desc')}</p>
        </div>
      )}

      <div className="premium-grid">
        {items.map((x) => (
          <article key={x.number}>
            <strong className="premium-number">{x.number}</strong>
            <p>
              {t('s1.premium_catalog.tier_and_digits', {
                tier: getPremiumTierLabel(x.tier),
                digits: x.number.length,
              })}
            </p>
            <div className="premium-price">
              {x['coins' + days].toLocaleString(lang)}{' '}
              <small>{t('s1.premium_catalog.coins_per_days', { days })}</small>
            </div>
            <button
              className="premium-pay"
              disabled={busy}
              onClick={() => onSelect(x.number, x['coins' + days], days)}
            >
              {t('s1.premium_catalog.choose_number', { number: x.number })}
            </button>
          </article>
        ))}
      </div>

      {loaded && total > 24 && (
        <nav className="premium-pagination" aria-label={t('s1.premium_catalog.pagination_aria')}>
          <button disabled={page === 0} onClick={() => setPage((n) => n - 1)}>
            {t('s1.premium_catalog.previous')}
          </button>
          <span>
            {t('s1.premium_catalog.page_of', {
              page: page + 1,
              pages: Math.ceil(total / 24),
            })}
          </span>
          <button disabled={(page + 1) * 24 >= total} onClick={() => setPage((n) => n + 1)}>
            {t('s1.premium_catalog.next')}
          </button>
        </nav>
      )}

      <p className="premium-catalog-note">{t('s1.premium_catalog.exclusive_note')}</p>
    </section>
  );
}

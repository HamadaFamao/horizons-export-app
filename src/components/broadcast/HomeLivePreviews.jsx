import React, { Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import useActiveLiveBroadcasts from '@/hooks/useActiveLiveBroadcasts';

const LivePreviewCard = lazy(() => import('./LivePreviewCard'));

export default function HomeLivePreviews({ prefetchedItems = null }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const { user } = useAuth();
  const { items: fetchedItems } = useActiveLiveBroadcasts({
    enabled: prefetchedItems === null,
    limit: 10,
  });
  const items = Array.isArray(prefetchedItems) ? prefetchedItems : fetchedItems;

  if (!items.length) return null;

  return (
    <Suspense fallback={null}>
      <section className="home-live-section" aria-label={t('s3.homePreviews.live_now')}>
        <div className="home-live-head">
          <h2 className="home-live-title">
            <span className="live-dot-pulse bg-rose-500" aria-hidden="true" />
            <span>{t('s3.homePreviews.live_now')}</span>
            <span className="home-live-count-pill">{items.length}</span>
          </h2>
          <Link to="/live" className="home-live-all-link">
            <span>{isAr ? 'عرض الكل' : 'See All'}</span>
            {isAr ? (
              <ArrowLeft size={14} aria-hidden="true" />
            ) : (
              <ArrowRight size={14} aria-hidden="true" />
            )}
          </Link>
        </div>
        <div className="home-live-previews">
          {items.map((item) => (
            <LivePreviewCard
              key={item.id}
              item={item}
              allowRetained
              variant="strip"
              isOwn={item.host_id === user?.id}
            />
          ))}
        </div>
      </section>
    </Suspense>
  );
}

import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Sparkles } from 'lucide-react';
import { recordAdCampaignEvent } from '@/lib/phase6Service';
import { BusinessCategoryChip, PromotedDisclosureChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

function openCampaignTarget(navigate, ctaType, ctaTarget, businessPage) {
  const target = String(ctaTarget || '').trim();
  if (ctaType === 'business_page' && (businessPage?.slug || businessPage?.id || target)) {
    const slugOrId = target.replace(/^\/business\//, '') || businessPage?.slug || businessPage?.id;
    navigate(`/business/${slugOrId}`);
    return;
  }
  if (!target) {
    if (businessPage?.slug || businessPage?.id) {
      navigate(`/business/${businessPage.slug || businessPage.id}`);
    }
    return;
  }
  if (/^https?:\/\//i.test(target)) {
    window.open(target, '_blank', 'noopener,noreferrer');
    return;
  }
  if (target.startsWith('/')) {
    navigate(target);
    return;
  }
  window.open(`https://${target}`, '_blank', 'noopener,noreferrer');
}

export function HomeCampaignCarouselShelf({ campaign }) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'ar').startsWith('ar');
  const impressedRef = useRef(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!campaign?.id || impressedRef.current || !rootRef.current) return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !impressedRef.current) {
          impressedRef.current = true;
          recordAdCampaignEvent(campaign.id, 'impression', null);
          obs.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    obs.observe(rootRef.current);
    return () => obs.disconnect();
  }, [campaign?.id]);

  if (!campaign || !Array.isArray(campaign.cards) || campaign.cards.length === 0) return null;

  const bp = campaign.business_page;

  return (
    <section
      ref={rootRef}
      dir={isAr ? 'rtl' : 'ltr'}
      className="my-3 rounded-2xl border border-amber-500/20 bg-gradient-to-b from-amber-50/70 to-white dark:from-[#161321] dark:to-[#10121c] p-3.5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div
          onClick={() => bp && navigate(`/business/${bp.slug || bp.id}`)}
          className={`flex items-center gap-2 min-w-0 ${bp ? 'cursor-pointer' : ''}`}
        >
          {bp?.logo_url ? (
            <img src={bp.logo_url} alt={bp.name} className="w-8 h-8 rounded-xl object-cover border border-amber-300/40 shrink-0" />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-500" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {bp?.name || campaign.title}
              </span>
              <VerifiedCheckBadge verified={bp?.is_verified} size="sm" />
              {bp?.category && <BusinessCategoryChip category={bp.category} compact />}
            </div>
            {bp && <p className="text-[11px] text-slate-600 dark:text-white/65 truncate">{campaign.title}</p>}
          </div>
        </div>
        <PromotedDisclosureChip label={campaign.disclosure_label} className="shrink-0" />
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar snap-x">
        {campaign.cards.map((card) => (
          <div
            key={card.id}
            onClick={() => {
              recordAdCampaignEvent(campaign.id, 'click', card.id);
              openCampaignTarget(navigate, card.cta_type || campaign.cta_type, card.cta_target || campaign.cta_target, bp);
            }}
            className="snap-start shrink-0 w-44 sm:w-48 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181b28] shadow-sm hover:shadow-md transition cursor-pointer flex flex-col"
          >
            <div className="relative h-32 bg-slate-100 dark:bg-black/40 overflow-hidden">
              {card.image_url ? (
                <img src={card.image_url} alt={card.title} className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">Famo</div>
              )}
              {card.price_label && (
                <span className="absolute bottom-2 start-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-sm">
                  {card.price_label}
                </span>
              )}
            </div>
            <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">{card.title}</h4>
                {card.description && (
                  <p className="text-[11px] text-slate-600 dark:text-white/65 line-clamp-2 mt-0.5">{card.description}</p>
                )}
              </div>
              <span className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 py-1.5 px-2 text-[11px] font-semibold">
                <span>{card.cta_label || (isAr ? 'استكشف الآن' : 'Explore')}</span>
                <ExternalLink className="w-3 h-3" />
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HomeBannerAdSlot({ campaign }) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'ar').startsWith('ar');
  const impressedRef = useRef(false);

  useEffect(() => {
    if (!campaign?.id || impressedRef.current) return;
    impressedRef.current = true;
    recordAdCampaignEvent(campaign.id, 'impression', null);
  }, [campaign?.id]);

  if (!campaign || !campaign.banner_image_url) return null;
  const bp = campaign.business_page;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={() => {
        recordAdCampaignEvent(campaign.id, 'click', null);
        openCampaignTarget(navigate, campaign.cta_type, campaign.cta_target, bp);
      }}
      className="my-3 cursor-pointer rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141724] shadow-sm hover:shadow-md transition"
    >
      <div className="relative h-40 sm:h-48 bg-slate-900">
        <img src={campaign.banner_image_url} alt={campaign.title} className="w-full h-full object-cover" loading="lazy" />
        <div className="absolute top-2.5 end-2.5">
          <PromotedDisclosureChip label={campaign.disclosure_label} />
        </div>
      </div>
      <div className="p-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {bp?.name && <span className="text-xs font-semibold text-amber-600 dark:text-amber-300">{bp.name}</span>}
            <VerifiedCheckBadge verified={bp?.is_verified} size="sm" />
            {bp?.category && <BusinessCategoryChip category={bp.category} compact />}
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{campaign.title}</h4>
          {campaign.subtitle && (
            <p className="text-xs text-slate-600 dark:text-white/65 line-clamp-1">{campaign.subtitle}</p>
          )}
        </div>
        <span className="shrink-0 rounded-xl bg-amber-500 text-black px-3 py-1.5 text-xs font-bold">
          {campaign.cta_label || (isAr ? 'عرض الآن' : 'Open')}
        </span>
      </div>
    </div>
  );
}

export function AdSenseFeedSlot({ adsenseConfig }) {
  const pushedRef = useRef(false);
  const pubId = String(adsenseConfig?.publisher_id || 'ca-pub-3507071828588353').trim();
  const slotId = String(adsenseConfig?.feed_slot_id || adsenseConfig?.banner_slot_id || '').trim();
  const enabled = Boolean(adsenseConfig?.enabled && pubId);

  useEffect(() => {
    if (!enabled || !pubId || typeof document === 'undefined') return;
    const existingScript = document.querySelector('script[data-famo-adsense="1"]');
    if (!existingScript) {
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}`;
      s.crossOrigin = 'anonymous';
      s.dataset.famoAdsense = '1';
      document.head.appendChild(s);
    }
    if (!pushedRef.current && slotId) {
      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        /* ignore while awaiting AdSense script readiness */
      }
    }
  }, [enabled, pubId, slotId]);

  if (!enabled || !slotId) return null;

  return (
    <div className="my-3 rounded-2xl border border-slate-200/70 dark:border-white/10 bg-white/80 dark:bg-white/[0.02] p-2 overflow-hidden">
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={pubId}
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}

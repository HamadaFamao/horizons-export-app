import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Megaphone,
  Palette,
  RefreshCw,
  Share2,
  Sparkles,
  Store,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import {
  RTL_LANGUAGES,
  applyDocumentDirection,
  ensureLocaleLoaded,
  normalizeLanguage,
} from '@/i18n';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import {
  DEFAULT_PUBLIC_PAYOUT_TIERS,
  PRESENTATION_SLUGS,
  buildStandalonePresentationHtml,
  getPresentationSpec,
} from '@/lib/partnerPresentationsRegistry';
import {
  adminRotatePresentationToken,
  buildPresentationDeckUrl,
  buildPresentationHubUrl,
  getMyAuthorizedPresentationLinks,
  getPartnerPresentationHubByToken,
} from '@/lib/partnerPresentationsClient';

const SLUG_ICONS = {
  [PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER]: Users,
  [PRESENTATION_SLUGS.CONTENT_CREATORS]: Video,
  [PRESENTATION_SLUGS.ADVERTISING_AGENCY]: Megaphone,
  [PRESENTATION_SLUGS.DIGITAL_CREATOR]: Palette,
  [PRESENTATION_SLUGS.RECHARGE_AGENT]: Store,
  [PRESENTATION_SLUGS.REGIONAL_DIRECTOR]: Globe,
};

export default function PartnerPresentationsHubPage() {
  const { hubToken } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const isExecutiveHubMode = Boolean(hubToken);
  const isAdmin = Boolean(
    user?.isadmin === true ||
    user?.isAdminOrManager === true ||
    user?.canSeeAdminPanel === true ||
    ['admin', 'super_admin', 'manager'].includes(String(user?.admin_role || '').toLowerCase()) ||
    ['super_admin', 'manager'].includes(String(user?.staff_role || '').toLowerCase())
  );
  const activeLang = normalizeLanguage(i18n.resolvedLanguage || i18n.language || 'en');
  const dir =
    typeof i18n.dir === 'function'
      ? i18n.dir(activeLang)
      : RTL_LANGUAGES.has(activeLang)
        ? 'rtl'
        : 'ltr';

  const [links, setLinks] = useState([]);
  const [hubLink, setHubLink] = useState(null);
  const [resolvedHubToken, setResolvedHubToken] = useState(null);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rotatingSlug, setRotatingSlug] = useState(null);
  const [liveConfig, setLiveConfig] = useState({});
  const [payoutTiers, setPayoutTiers] = useState(DEFAULT_PUBLIC_PAYOUT_TIERS);

  const lastAppliedParamLangRef = useRef(null);
  const paramLangReadyRef = useRef(false);
  const paramLang = searchParams.get('lang');

  // Apply ?lang=<code> ONCE per param change (never snap back when user picks a new language!)
  useEffect(() => {
    if (!paramLang) {
      paramLangReadyRef.current = true;
      return;
    }
    const normalized = normalizeLanguage(paramLang);
    if (lastAppliedParamLangRef.current === normalized) {
      paramLangReadyRef.current = true;
      return;
    }
    lastAppliedParamLangRef.current = normalized;
    const currentLang = normalizeLanguage(i18n.resolvedLanguage || i18n.language || 'en');
    if (normalized === currentLang) {
      paramLangReadyRef.current = true;
      return;
    }
    let active = true;
    ensureLocaleLoaded(normalized)
      .then(() => {
        if (!active) return;
        applyDocumentDirection(normalized);
        return i18n.changeLanguage(normalized, { skipDbSync: true });
      })
      .finally(() => {
        if (active) paramLangReadyRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [paramLang, i18n]);

  // Keep ?lang= query param synced when user switches language inside the hub
  useEffect(() => {
    if (!paramLangReadyRef.current) return;
    if (paramLang && normalizeLanguage(paramLang) !== activeLang) {
      lastAppliedParamLangRef.current = activeLang;
      setSearchParams({ lang: activeLang }, { replace: true });
    }
  }, [activeLang, paramLang, setSearchParams]);

  const loadExecutiveHub = useCallback(async () => {
    setLoading(true);
    setDenied(false);
    try {
      const res = await getPartnerPresentationHubByToken(hubToken);
      setLinks(Array.isArray(res?.links) ? res.links : []);
      setResolvedHubToken(res?.hub_token || hubToken);
      if (res?.live_config && typeof res.live_config === 'object') {
        setLiveConfig(res.live_config);
      }
      if (Array.isArray(res?.payout_tiers) && res.payout_tiers.length > 0) {
        setPayoutTiers(res.payout_tiers);
      }
    } catch {
      setLinks([]);
      setDenied(true);
    } finally {
      setLoading(false);
    }
  }, [hubToken]);

  const loadAdminHub = useCallback(async () => {
    setLoading(true);
    setDenied(false);
    try {
      const [authRes, cfgRes, tierRes] = await Promise.allSettled([
        getMyAuthorizedPresentationLinks(),
        supabase.from('phase6_platform_config').select('config').limit(1).maybeSingle(),
        supabase
          .from('agency_payout_tiers')
          .select('min_gems, payout_usd, is_active')
          .eq('is_active', true)
          .order('min_gems', { ascending: true }),
      ]);
      if (authRes.status === 'fulfilled') {
        setLinks(authRes.value.links || []);
        setHubLink(authRes.value.hubLink || null);
      }
      if (cfgRes.status === 'fulfilled' && cfgRes.value?.data?.config) {
        setLiveConfig(cfgRes.value.data.config);
      }
      if (
        tierRes.status === 'fulfilled' &&
        Array.isArray(tierRes.value?.data) &&
        tierRes.value.data.length > 0
      ) {
        setPayoutTiers(tierRes.value.data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isExecutiveHubMode) {
      loadExecutiveHub();
      return;
    }
    if (authLoading) return;
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    loadAdminHub();
  }, [isExecutiveHubMode, authLoading, isAdmin, loadExecutiveHub, loadAdminHub]);

  const handleCopyDeck = async (accessToken) => {
    // Always copy the isolated single-deck URL — NEVER leak the hub token
    const url = buildPresentationDeckUrl(accessToken, activeLang);
    try {
      await navigator.clipboard.writeText(url);
      toast({
        title: t('partnerPresentations.ui.linkCopiedTitle', 'Presentation link copied'),
        description: url,
      });
    } catch {
      toast({ title: t('partnerPresentations.ui.copyLink', 'Copy Link'), description: url });
    }
  };

  const handleCopyHub = async (targetToken) => {
    const url = buildPresentationHubUrl(targetToken, activeLang);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // fallback toast shows link
    }
    toast({
      title: t('partnerPresentations.ui.hubLinkCopied', 'Executive Hub link copied'),
      description: url,
    });
  };

  const handleRotate = async (slug) => {
    setRotatingSlug(slug);
    try {
      const updated = await adminRotatePresentationToken(slug);
      if (slug === 'executive-hub') {
        setHubLink((prev) => ({ ...(prev || {}), ...updated }));
        toast({
          title: 'Executive Hub link rotated',
          description: 'The previous hub link is now permanently invalid.',
        });
      } else {
        setLinks((prev) =>
          prev.map((item) => (item.slug === slug ? { ...item, ...updated } : item))
        );
        toast({
          title: 'Private link rotated',
          description: 'The old link is now permanently invalid.',
        });
      }
    } catch (err) {
      toast({
        title: 'Failed to rotate link',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setRotatingSlug(null);
    }
  };

  const handleDownload = (spec, accessToken) => {
    // Embedded shareUrl points strictly to the isolated single deck
    const shareUrl = buildPresentationDeckUrl(accessToken, activeLang);
    const html = buildStandalonePresentationHtml(spec, {
      locale: activeLang,
      dir,
      shareUrl,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `FAMO-${spec.slug}-${activeLang}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    toast({
      title: spec.ui.downloadedTitle,
      description: spec.ui.downloadedDesc,
    });
  };

  if ((!isExecutiveHubMode && authLoading) || loading) {
    return (
      <div dir={dir} className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  // Gate: /presentations requires HQ Admin; /decks/:hubToken requires valid active hub token
  if ((isExecutiveHubMode && denied) || (!isExecutiveHubMode && !isAdmin)) {
    return (
      <div dir={dir} className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-7 text-center space-y-4 shadow-sm">
          <img
            src="/branding/famo-mark-approved-transparent.png"
            alt="FAMO"
            className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 p-2 object-contain"
          />
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 dark:bg-amber-950/50 dark:border-amber-800 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
            <Lock className="w-3.5 h-3.5" />
            <span>
              {t('partnerPresentations.ui.restrictedTitle', 'Dedicated Invitation Link Required')}
            </span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'partnerPresentations.ui.restrictedDesc',
              'Each FAMO partner presentation is tailored to a specific role as part of our administrative organization. Please open the dedicated link shared with you by FAMO Administration or your manager.'
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <LanguageSwitcher variant="compact" align="center" />
            <Button asChild variant="outline" size="sm">
              <Link to="/">{t('partnerPresentations.ui.backHome', 'Back to FAMO')}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const showAdminControls = !isExecutiveHubMode && isAdmin;
  const activeHubTokenForLinks = isExecutiveHubMode ? resolvedHubToken || hubToken : null;

  return (
    <div dir={dir} className="min-h-screen w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 pb-16">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="FAMO"
              className="w-8 h-8 rounded-lg object-contain bg-indigo-50 dark:bg-indigo-950/60 p-1 shrink-0"
            />
            <span className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
              {showAdminControls
                ? 'FAMO Dedicated Partner Presentations (Admin Hub)'
                : t('partnerPresentations.ui.executiveHubTitle', 'FAMO Partner Presentations Hub')}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="compact" align="end" />
            {isAdmin ? (
              <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-xs font-bold gap-1">
                <Link to="/admin/agencies" title="Admin Agencies">
                  <ArrowLeft className={`w-3.5 h-3.5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
                  <span className="hidden sm:inline">Admin Agencies</span>
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-xs font-bold gap-1">
                <Link to="/">
                  <ArrowLeft className={`w-3.5 h-3.5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
                  <span className="hidden sm:inline">
                    {t('partnerPresentations.ui.backHome', 'Back to FAMO')}
                  </span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 sm:px-6 pt-5 sm:pt-8 space-y-6 sm:space-y-8">
        <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-900 to-slate-900 text-white p-6 sm:p-10 shadow-xl space-y-3">
          <Badge className="bg-white/15 border border-white/25 text-white hover:bg-white/20 gap-1.5 text-[11px]">
            <Lock className="w-3.5 h-3.5" />
            {showAdminControls
              ? 'Admin-Only Hub · Isolated Private Token Per Deck'
              : t(
                  'partnerPresentations.ui.executiveHubBadge',
                  'Executive Hub · Regional Directors & Senior Administration'
                )}
          </Badge>
          <h1 className="text-2xl sm:text-4xl font-black leading-tight max-w-3xl">
            {showAdminControls
              ? '6 Dedicated Partner Presentations'
              : t('partnerPresentations.ui.executiveHubTitle', 'FAMO Partner Presentations Hub')}
          </h1>
          <p className="text-sm sm:text-base text-white/85 max-w-3xl leading-relaxed">
            {showAdminControls
              ? 'Every deck has its own unguessable /deck/<token> URL, plus one shareable Executive Hub /decks/<token> URL for Regional Directors & Senior Administration.'
              : t(
                  'partnerPresentations.ui.executiveHubSubtitle',
                  'All 6 official FAMO partner presentations in one place (21 languages). Open any presentation, download an offline copy, or copy an isolated link for a specific partner tier.'
                )}
          </p>
        </section>

        {showAdminControls && hubLink?.access_token && (
          <section
            data-testid="executive-hub-share-card"
            className="rounded-2xl border border-indigo-300/80 bg-gradient-to-r from-indigo-50 via-white to-sky-50 dark:border-indigo-700/70 dark:from-indigo-950/50 dark:via-slate-900 dark:to-sky-950/30 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 text-indigo-950 dark:text-indigo-100">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shrink-0">
                  <Share2 className="w-4 h-4" />
                </span>
                <h2 className="text-sm sm:text-base font-black leading-snug">
                  {t(
                    'partnerPresentations.ui.hubShareTitle',
                    'Executive Hub Share Link (Regional Directors & Senior HQ)'
                  )}
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Share this single link with Regional Directors and Senior HQ members so they can browse all 6 presentations in 21 languages without login. When they copy any individual deck link from inside, it remains completely isolated.
              </p>
              <div
                className="rounded-lg bg-white dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-[11px] font-mono text-indigo-900 dark:text-indigo-200 truncate"
                dir="ltr"
              >
                {buildPresentationHubUrl(hubLink.access_token, activeLang)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                onClick={() => handleCopyHub(hubLink.access_token)}
                className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('partnerPresentations.ui.copyHubLink', 'Copy Hub Link')}</span>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-9 text-xs font-bold gap-1.5">
                <Link to={`/decks/${hubLink.access_token}?lang=${activeLang}`}>
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open</span>
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rotatingSlug === 'executive-hub'}
                onClick={() => handleRotate('executive-hub')}
                className="h-9 text-xs font-bold gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
                title="Generate new Executive Hub link & invalidate old one"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rotatingSlug === 'executive-hub' ? 'animate-spin' : ''}`} />
                <span>Rotate</span>
              </Button>
            </div>
          </section>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {links.map((item) => {
            const spec = getPresentationSpec(item.slug, {
              locale: activeLang,
              t,
              liveConfig,
              payoutTiers,
            });
            const Icon = SLUG_ICONS[item.slug] || Sparkles;
            const deckUrl = buildPresentationDeckUrl(item.access_token, activeLang);
            const openHref = activeHubTokenForLinks
              ? `/deck/${item.access_token}?lang=${activeLang}&hub=${activeHubTokenForLinks}`
              : `/deck/${item.access_token}?lang=${activeLang}`;
            return (
              <article
                key={item.slug}
                className="min-w-0 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm overflow-hidden"
              >
                <div>
                  <div className={`bg-gradient-to-br ${spec.theme.twHero} text-white p-5 space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 border border-white/25">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-white/15 border border-white/25 px-2.5 py-1 rounded-full">
                        {item.is_active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <h2 className="text-lg font-black leading-snug">{spec.title}</h2>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {spec.heroStats.slice(0, 2).map((st, idx) => (
                        <div key={idx} className="rounded-xl bg-white/12 border border-white/20 px-2.5 py-2">
                          <div className="text-base font-black leading-tight" dir="ltr">
                            <bdi>{st.value}</bdi>
                          </div>
                          <div className="text-[10px] text-white/85 mt-0.5 line-clamp-1">{st.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="p-4 space-y-2">
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                      {spec.subtitle}
                    </p>
                    <div className="rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate" dir="ltr">
                      {deckUrl}
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 space-y-2">
                  <Button asChild className="w-full h-9 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-bold gap-1.5">
                    <Link to={openHref}>
                      <span>{spec.ui.openLiveDeck}</span>
                      <ArrowRight className={`w-3.5 h-3.5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
                    </Link>
                  </Button>
                  <div className={showAdminControls ? 'grid grid-cols-3 gap-1.5' : 'grid grid-cols-2 gap-1.5'}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyDeck(item.access_token)}
                      className="h-8 text-[11px] font-semibold gap-1 px-2"
                    >
                      <Copy className="w-3 h-3" />
                      {spec.ui.copyLink}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownload(spec, item.access_token)}
                      className="h-8 text-[11px] font-semibold gap-1 px-2"
                    >
                      <Download className="w-3 h-3" />
                      HTML
                    </Button>
                    {showAdminControls && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={rotatingSlug === item.slug}
                        onClick={() => handleRotate(item.slug)}
                        className="h-8 text-[11px] font-semibold gap-1 px-2 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
                        title="Generate new private link & invalidate old one"
                      >
                        <RefreshCw className={`w-3 h-3 ${rotatingSlug === item.slug ? 'animate-spin' : ''}`} />
                        Rotate
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}

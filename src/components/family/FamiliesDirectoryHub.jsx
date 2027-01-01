import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  ChevronDown,
  Crown,
  ExternalLink,
  Flame,
  Gem,
  Globe,
  HelpCircle,
  Loader2,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  Trophy,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { getOrCreateThread } from '@/lib/messagingUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';

const AVAILABILITY_META = {
  available: { en: 'Online Now', ar: 'نشط الآن', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-300' },
  online: { en: 'Online Now', ar: 'نشط الآن', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-300' },
  busy: { en: 'Back Soon', ar: 'متاح قريباً', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-300' },
  away: { en: 'Back Soon', ar: 'متاح قريباً', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-300' },
  offline: { en: 'Offline', ar: 'غير متصل', dot: 'bg-slate-400', text: 'text-slate-500 dark:text-slate-400' },
};

const PODIUM_STYLES = {
  1: 'border-amber-400 bg-gradient-to-b from-amber-50 via-white to-amber-50/40 dark:from-amber-950/45 dark:via-slate-900 dark:to-amber-950/20 shadow-amber-200/40',
  2: 'border-slate-300 bg-gradient-to-b from-slate-100 via-white to-slate-50 dark:from-slate-800/70 dark:via-slate-900 dark:to-slate-900',
  3: 'border-orange-300 bg-gradient-to-b from-orange-50 via-white to-orange-50/30 dark:from-orange-950/40 dark:via-slate-900 dark:to-orange-950/15',
};

function AvatarMark({ src, name, size = 'w-10 h-10', rounded = 'rounded-full' }) {
  if (src) {
    return (
      <img
        src={src}
        alt={name || ''}
        className={`${size} ${rounded} object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
      />
    );
  }
  const initial = Array.from(String(name || 'F').trim())[0] || 'F';
  return (
    <div
      className={`${size} ${rounded} bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-black text-sm flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

export default function FamiliesDirectoryHub({
  isInFamily = false,
  pendingFamilyRequest = false,
  requestingId = null,
  onRequestJoin = null,
  embedded = false,
}) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const dir = isAr ? 'rtl' : 'ltr';

  const [period, setPeriod] = useState('today'); // today | week
  const [activeTab, setActiveTab] = useState('leaderboard'); // leaderboard | divisions
  const [search, setSearch] = useState('');
  const [myNetworkOnly, setMyNetworkOnly] = useState(false);
  const [divisionFilter, setDivisionFilter] = useState('all');
  const [guideOpen, setGuideOpen] = useState(false);
  const [messagingUserId, setMessagingUserId] = useState(null);
  const [expandedDivisions, setExpandedDivisions] = useState({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [directory, setDirectory] = useState({
    my_primary_family: null,
    families: [],
    divisions: [],
    unassigned_ad_agencies: [],
    unassigned_recharge_agents: [],
  });

  const loadDirectory = useCallback(async (targetPeriod = period) => {
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_families_and_divisions_directory', {
        p_period: targetPeriod,
      });
      if (rpcErr) throw rpcErr;
      if (!data?.success) throw new Error(data?.error || 'failed_to_load');
      const divs = Array.isArray(data.divisions) ? data.divisions : [];
      setDirectory({
        my_primary_family: data.my_primary_family || null,
        families: Array.isArray(data.families) ? data.families : [],
        divisions: divs,
        unassigned_ad_agencies: Array.isArray(data.unassigned_ad_agencies) ? data.unassigned_ad_agencies : [],
        unassigned_recharge_agents: Array.isArray(data.unassigned_recharge_agents) ? data.unassigned_recharge_agents : [],
      });
      setExpandedDivisions((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const init = {};
        if (divs[0]?.id) init[divs[0].id] = true;
        divs.forEach((d) => {
          if (d.is_my_division) init[d.id] = true;
        });
        return init;
      });
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر تحميل قائمة العائلات والإدارات.' : 'Failed to load families & divisions.'));
    } finally {
      setLoading(false);
    }
  }, [period, isAr]);

  useEffect(() => {
    void loadDirectory(period);
  }, [period, loadDirectory]);

  const handleMessageUser = async (targetUserId) => {
    if (!targetUserId) return;
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    if (targetUserId === user.id) {
      navigate('/profile');
      return;
    }
    setMessagingUserId(targetUserId);
    try {
      const thread = await getOrCreateThread(user.id, targetUserId);
      const tid = thread?.id || thread?.thread_id;
      if (tid) {
        navigate(`/messages/${tid}`);
      } else {
        navigate(`/user/${targetUserId}`);
      }
    } catch {
      navigate(`/user/${targetUserId}`);
    } finally {
      setMessagingUserId(null);
    }
  };

  const myFamilyEntry = useMemo(
    () => directory.families.find((f) => f.is_my_family) || null,
    [directory.families]
  );

  const normalizedQuery = search.trim().toLowerCase();

  const filteredFamilies = useMemo(() => {
    return directory.families.filter((f) => {
      if (myNetworkOnly && !f.is_my_family && !f.is_my_division && !f.is_my_ad_partner) return false;
      if (divisionFilter !== 'all' && f.division_id !== divisionFilter) return false;
      if (!normalizedQuery) return true;
      const hay = [
        f.name,
        f.agency_code,
        f.leader_name,
        f.leader_profile_id != null ? String(f.leader_profile_id) : '',
        f.division_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [directory.families, myNetworkOnly, divisionFilter, normalizedQuery]);

  const filteredDivisions = useMemo(() => {
    return directory.divisions.filter((d) => {
      if (myNetworkOnly) {
        const hasMyAd = (d.ad_agencies || []).some((a) => a.is_my_ad_partner);
        const hasMyAgent = (d.recharge_agents || []).some((ra) => ra.is_my_recharge_agent);
        if (!d.is_my_division && !hasMyAd && !hasMyAgent) return false;
      }
      if (!normalizedQuery) return true;
      const hayParts = [
        d.name,
        d.region_code,
        d.director_name,
        d.director_profile_id != null ? String(d.director_profile_id) : '',
        ...(d.ad_agencies || []).flatMap((a) => [a.name, a.agency_code, a.owner_name]),
        ...(d.recharge_agents || []).flatMap((ra) => [ra.name, String(ra.profile_id || '')]),
      ];
      return hayParts.filter(Boolean).join(' ').toLowerCase().includes(normalizedQuery);
    });
  }, [directory.divisions, myNetworkOnly, normalizedQuery]);

  const showUnassignedBlock = useMemo(() => {
    const ads = directory.unassigned_ad_agencies.filter((a) => {
      if (myNetworkOnly && !a.is_my_ad_partner) return false;
      if (!normalizedQuery) return true;
      return `${a.name} ${a.agency_code || ''} ${a.owner_name || ''}`.toLowerCase().includes(normalizedQuery);
    });
    const agents = directory.unassigned_recharge_agents.filter((ra) => {
      if (myNetworkOnly && !ra.is_my_recharge_agent) return false;
      if (!normalizedQuery) return true;
      return `${ra.name} ${ra.profile_id || ''}`.toLowerCase().includes(normalizedQuery);
    });
    return { ads, agents, hasAny: ads.length > 0 || agents.length > 0 };
  }, [directory.unassigned_ad_agencies, directory.unassigned_recharge_agents, myNetworkOnly, normalizedQuery]);

  const topThree = useMemo(() => {
    if (normalizedQuery || divisionFilter !== 'all' || myNetworkOnly) return [];
    return filteredFamilies.slice(0, 3);
  }, [filteredFamilies, normalizedQuery, divisionFilter, myNetworkOnly]);

  const listFamilies = useMemo(() => {
    if (topThree.length === 0) return filteredFamilies;
    return filteredFamilies.slice(3);
  }, [filteredFamilies, topThree]);

  const renderAdAgencyCard = (aa) => {
    const isMine = Boolean(aa.is_my_ad_partner);
    return (
      <div
        key={aa.id}
        className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 transition ${
          isMine
            ? 'border-sky-400 bg-sky-50/90 ring-2 ring-sky-400/35 dark:border-sky-500 dark:bg-sky-950/45'
            : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <AvatarMark src={aa.logo_url} name={aa.name} size="w-9 h-9" rounded="rounded-xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black text-slate-900 dark:text-white truncate">{aa.name}</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800">
                {aa.agency_type === 'hybrid'
                  ? isAr ? 'وكالة شاملة' : 'Full-Service'
                  : 'Ads Agent'}
              </span>
              {isMine && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-600 text-white">
                  {isAr ? 'وكالة أتعامل معها' : 'My Ad Partner'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {aa.owner_name || '—'} {aa.owner_profile_id ? `(#${aa.owner_profile_id})` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {aa.agency_code && (
            <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px] font-bold gap-1">
              <Link to={`/ad-agency/offers/${encodeURIComponent(aa.agency_code)}`}>
                <ExternalLink className="w-3 h-3" />
                {isAr ? 'العروض' : 'Offers'}
              </Link>
            </Button>
          )}
          {aa.owner_id && (
            <Button
              type="button"
              size="sm"
              disabled={messagingUserId === aa.owner_id}
              onClick={() => void handleMessageUser(aa.owner_id)}
              className="h-7 px-2.5 text-[11px] font-bold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <MessageCircle className="w-3 h-3" />
              {isAr ? 'تواصل' : 'Chat'}
            </Button>
          )}
        </div>
      </div>
    );
  };

  const renderRechargeAgentCard = (ra) => {
    const isMine = Boolean(ra.is_my_recharge_agent);
    const av = AVAILABILITY_META[String(ra.availability_status || 'offline').toLowerCase()] || AVAILABILITY_META.offline;
    return (
      <div
        key={ra.id}
        className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 transition ${
          isMine
            ? 'border-emerald-400 bg-emerald-50/90 ring-2 ring-emerald-400/35 dark:border-emerald-500 dark:bg-emerald-950/45'
            : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <AvatarMark src={ra.avatar_url} name={ra.name} size="w-9 h-9" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black text-slate-900 dark:text-white truncate">{ra.name}</span>
              <span className={`inline-flex items-center gap-1 text-[10px] font-bold ${av.text}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${av.dot}`} />
                {isAr ? av.ar : av.en}
              </span>
              {isMine && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                  {isAr ? 'وكيلي' : 'My Agent'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
              {ra.profile_id ? `#${ra.profile_id}` : ''} {ra.country_code ? `· ${ra.country_code}` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px] font-bold gap-1">
            <Link to="/recharge-agent/buy">
              <Wallet className="w-3 h-3" />
              {isAr ? 'شحن' : 'Top Up'}
            </Link>
          </Button>
          {ra.user_id && (
            <Button
              type="button"
              size="sm"
              disabled={messagingUserId === ra.user_id}
              onClick={() => void handleMessageUser(ra.user_id)}
              className="h-7 px-2.5 text-[11px] font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <MessageCircle className="w-3 h-3" />
              {isAr ? 'تواصل' : 'Chat'}
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div dir={dir} className={embedded ? 'space-y-4' : 'mx-auto max-w-5xl px-3 sm:px-5 pt-4 pb-16 space-y-4'}>
      {/* Hero Header with My Family Badge + Corner Guide Icon */}
      <section className="relative rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-900 text-white p-4 sm:p-6 shadow-lg overflow-hidden">
        <button
          type="button"
          data-testid="families-guide-btn"
          onClick={() => setGuideOpen(true)}
          title={isAr ? 'دليل الانضمام وإنشاء العائلات والوكالات' : 'How to join or create a family/agency'}
          aria-label={isAr ? 'دليل الانضمام وإنشاء العائلات والوكالات' : 'Guide'}
          className="absolute top-3 end-3 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <div className="space-y-3 pe-10">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-200">
            <Trophy className="w-3.5 h-3.5" />
            <span>{isAr ? 'الترتيب اليومي لنشاط العائلات والإدارات' : 'Daily Families Leaderboard & Divisions'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black leading-tight">
            {isAr ? 'العائلات والإدارات الإقليمية' : 'Families & Regional Divisions'}
          </h1>
          <p className="text-xs sm:text-sm text-white/80 max-w-2xl leading-relaxed">
            {isAr
              ? 'استكشف أنشط العائلات يومياً وتواصل مع المدير للانضمام، أو تصفح الإدارات الإقليمية ووكالات الإعلان والشحن التابعة لكل منطقة.'
              : 'Explore the most active families daily and message a leader to join, or browse Regional Divisions, Ad Agencies & Recharge Agents.'}
          </p>

          {directory.my_primary_family && (
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <Button
                asChild
                size="sm"
                data-testid="families-my-family-btn"
                className="h-8 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-full gap-1.5 shadow"
              >
                <Link to="/profile?space=family-hq">
                  <Crown className="w-3.5 h-3.5" />
                  <span>
                    {isAr
                      ? `عائلتي · ${directory.my_primary_family.name}`
                      : `My Family · ${directory.my_primary_family.name}`}
                  </span>
                </Link>
              </Button>
              {myFamilyEntry && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/25 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                  #{myFamilyEntry.rank} {isAr ? (period === 'today' ? 'اليوم' : 'هذا الأسبوع') : (period === 'today' ? 'Today' : 'This Week')}
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Search + Network Filter + Main Tabs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <Input
              data-testid="families-directory-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث باسم العائلة أو الكود أو المدير أو الإدارة أو الوكالة...'
                  : 'Search family name, code, leader, division or agency...'
              }
              className="h-9 ps-9 text-xs sm:text-sm rounded-xl"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant={myNetworkOnly ? 'default' : 'outline'}
            data-testid="families-my-network-toggle"
            onClick={() => setMyNetworkOnly((v) => !v)}
            className={`h-9 text-xs font-bold gap-1.5 rounded-xl ${myNetworkOnly ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isAr ? 'ارتباطاتي فقط' : 'My Network'}</span>
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={() => void loadDirectory(period)}
            className="h-9 w-9 rounded-xl shrink-0"
            title={isAr ? 'تحديث' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              data-testid="families-tab-leaderboard"
              onClick={() => setActiveTab('leaderboard')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeTab === 'leaderboard'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>{isAr ? 'ترتيب العائلات' : 'Leaderboard'}</span>
            </button>
            <button
              type="button"
              data-testid="families-tab-divisions"
              onClick={() => setActiveTab('divisions')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeTab === 'divisions'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isAr ? 'الإدارات الإقليمية' : 'Regional Divisions'}</span>
            </button>
          </div>

          {activeTab === 'leaderboard' && (
            <div className="inline-flex items-center gap-1 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-0.5">
              {[
                { id: 'today', ar: 'اليوم', en: 'Today' },
                { id: 'week', ar: 'هذا الأسبوع', en: 'This Week' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`families-period-${p.id}`}
                  onClick={() => setPeriod(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    period === p.id
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {isAr ? p.ar : p.en}
                </button>
              ))}
            </div>
          )}
        </div>

        {activeTab === 'leaderboard' && divisionFilter !== 'all' && (
          <div className="flex items-center gap-2 text-xs">
            <Badge variant="outline" className="gap-1.5 bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-200">
              <Building2 className="w-3 h-3" />
              {directory.divisions.find((d) => d.id === divisionFilter)?.name || 'Division'}
            </Badge>
            <button
              type="button"
              onClick={() => setDivisionFilter('all')}
              className="text-indigo-600 dark:text-indigo-400 font-bold underline"
            >
              {isAr ? 'إظهار جميع الإدارات' : 'Clear division filter'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 p-3 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : activeTab === 'leaderboard' ? (
        <div className="space-y-4">
          {/* Top 3 Podium */}
          {topThree.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {topThree.map((f) => {
                const isMine = Boolean(f.is_my_family);
                return (
                  <div
                    key={f.id}
                    className={`rounded-2xl border-2 p-4 flex flex-col gap-3 shadow-sm transition ${
                      isMine
                        ? 'border-amber-400 ring-2 ring-amber-400/50 bg-gradient-to-b from-amber-50 via-white to-indigo-50/40 dark:from-amber-950/50 dark:via-slate-900 dark:to-indigo-950/30'
                        : PODIUM_STYLES[f.rank] || 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 text-amber-300 dark:bg-amber-400 dark:text-slate-950 px-2.5 py-0.5 text-xs font-black">
                        <Crown className="w-3.5 h-3.5" />
                        #{f.rank}
                      </span>
                      <div className="flex flex-wrap justify-end gap-1">
                        {isMine && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                            {isAr ? 'عائلتي' : 'My Family'}
                          </span>
                        )}
                        {f.is_my_ad_partner && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-600 text-white">
                            {isAr ? 'أتعامل معها' : 'My Ad Partner'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarMark src={f.logo_url} name={f.name} size="w-12 h-12" rounded="rounded-2xl" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">{f.name}</h3>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                          {f.agency_code && <span className="font-mono font-bold">#{f.agency_code}</span>}
                          {f.division_name && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full font-bold ${
                                f.is_my_division
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200'
                              }`}
                            >
                              {f.division_name}
                              {f.is_my_division ? (isAr ? ' · إدارتي' : ' · Mine') : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-center rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2">
                      <div>
                        <div className="text-xs font-black text-amber-600 inline-flex items-center gap-0.5">
                          <Flame className="w-3 h-3" />
                          {Number(f.activity_score || 0).toLocaleString('en-US')}
                        </div>
                        <div className="text-[9.5px] text-slate-500">{isAr ? 'نقاط' : 'Score'}</div>
                      </div>
                      <div>
                        <div className="text-xs font-black text-indigo-600 inline-flex items-center gap-0.5">
                          <Gem className="w-3 h-3" />
                          {Number(f.period_gems || 0).toLocaleString('en-US')}
                        </div>
                        <div className="text-[9.5px] text-slate-500">{isAr ? 'جواهر' : 'Gems'}</div>
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-800 dark:text-slate-100">
                          {Number(f.members_count || 0)}
                        </div>
                        <div className="text-[9.5px] text-slate-500">{isAr ? 'أعضاء' : 'Members'}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <AvatarMark src={f.leader_avatar} name={f.leader_name} size="w-6 h-6" />
                      <Link to={f.leader_id ? `/user/${f.leader_id}` : '#'} className="font-bold hover:underline truncate">
                        {f.leader_name || '—'} {f.leader_profile_id ? `(#${f.leader_profile_id})` : ''}
                      </Link>
                    </div>

                    <div className="flex items-center gap-1.5 mt-auto">
                      {isMine ? (
                        <Button asChild size="sm" className="flex-1 h-8 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950">
                          <Link to="/profile?space=family-hq">{isAr ? 'دخول عائلتي' : 'Open My Family'}</Link>
                        </Button>
                      ) : (
                        <>
                          {f.leader_id && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={messagingUserId === f.leader_id}
                              onClick={() => void handleMessageUser(f.leader_id)}
                              className="flex-1 h-8 text-[11px] font-bold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              {isAr ? 'مراسلة المدير' : 'Message Leader'}
                            </Button>
                          )}
                          {!isInFamily && onRequestJoin && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={pendingFamilyRequest || requestingId === f.id}
                              onClick={() => onRequestJoin(f)}
                              className="h-8 text-[11px] font-bold"
                            >
                              {requestingId === f.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isAr ? 'طلب انضمام' : 'Join'}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ranked List */}
          {filteredFamilies.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              {isAr ? 'لا توجد عائلات مطابقة لبحثك.' : 'No families match your search.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {listFamilies.map((f) => {
                const isMine = Boolean(f.is_my_family);
                return (
                  <div
                    key={f.id}
                    className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition shadow-sm ${
                      isMine
                        ? 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-400/40 dark:border-amber-500 dark:bg-amber-950/35'
                        : f.is_my_division
                          ? 'border-purple-300/90 bg-purple-50/30 dark:border-purple-700/70 dark:bg-purple-950/15'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                        #{f.rank}
                      </span>
                      <AvatarMark src={f.logo_url} name={f.name} size="w-10 h-10" rounded="rounded-xl" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-black text-slate-900 dark:text-white truncate">{f.name}</span>
                          {f.agency_code && <span className="font-mono text-[10.5px] text-slate-400">#{f.agency_code}</span>}
                          {isMine && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                              {isAr ? 'عائلتي' : 'My Family'}
                            </span>
                          )}
                          {f.is_my_ad_partner && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-600 text-white">
                              {isAr ? 'وكالة أتعامل معها' : 'My Ad Partner'}
                            </span>
                          )}
                          {f.division_name && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                f.is_my_division
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-200'
                              }`}
                            >
                              {f.division_name}
                              {f.is_my_division ? (isAr ? ' · إدارتي' : ' · My Division') : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <Link to={f.leader_id ? `/user/${f.leader_id}` : '#'} className="inline-flex items-center gap-1 font-semibold hover:underline">
                            <UserCheck className="w-3 h-3 text-indigo-500" />
                            <span>{f.leader_name || '—'} {f.leader_profile_id ? `(#${f.leader_profile_id})` : ''}</span>
                          </Link>
                          <span>·</span>
                          <span className="font-bold text-amber-600">{Number(f.activity_score || 0).toLocaleString('en-US')} {isAr ? 'نقطة' : 'pts'}</span>
                          <span>·</span>
                          <span>{Number(f.members_count || 0)} {isAr ? 'عضو' : 'members'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isMine ? (
                        <Button asChild size="sm" className="h-8 text-[11px] font-bold bg-amber-400 hover:bg-amber-300 text-slate-950">
                          <Link to="/profile?space=family-hq">{isAr ? 'دخول عائلتي' : 'My Family'}</Link>
                        </Button>
                      ) : (
                        <>
                          {f.leader_id && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={messagingUserId === f.leader_id}
                              onClick={() => void handleMessageUser(f.leader_id)}
                              className="h-8 px-2.5 text-[11px] font-bold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              {isAr ? 'مراسلة' : 'Message'}
                            </Button>
                          )}
                          {!isInFamily && onRequestJoin && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={pendingFamilyRequest || requestingId === f.id}
                              onClick={() => onRequestJoin(f)}
                              className="h-8 px-2.5 text-[11px] font-bold"
                            >
                              {requestingId === f.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isAr ? 'انضمام' : 'Join'}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAB 2: REGIONAL DIVISIONS */
        <div className="space-y-3">
          {filteredDivisions.map((d) => {
            const isExpanded = Boolean(expandedDivisions[d.id] || normalizedQuery || myNetworkOnly);
            return (
              <div
                key={d.id}
                className={`rounded-2xl border overflow-hidden shadow-sm transition ${
                  d.is_my_division
                    ? 'border-purple-400 bg-purple-50/40 ring-2 ring-purple-400/35 dark:border-purple-500 dark:bg-purple-950/25'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">{d.name}</h3>
                        {d.is_my_division && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-600 text-white">
                            {isAr ? 'إدارتي' : 'My Division'}
                          </span>
                        )}
                        {Array.isArray(d.country_codes) && d.country_codes.length > 0 && (
                          <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                            {d.country_codes.join(' · ')}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <AvatarMark src={d.director_avatar} name={d.director_name} size="w-5 h-5" />
                        <span className="font-bold">
                          {isAr ? 'المدير الإقليمي:' : 'Director:'} {d.director_name || '—'} {d.director_profile_id ? `(#${d.director_profile_id})` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDivisionFilter(d.id);
                        setActiveTab('leaderboard');
                      }}
                      className="h-8 text-[11px] font-bold gap-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      {d.families_count} {isAr ? 'عائلة' : 'Families'}
                    </Button>
                    {d.director_id && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={messagingUserId === d.director_id}
                        onClick={() => void handleMessageUser(d.director_id)}
                        className="h-8 text-[11px] font-bold gap-1 bg-purple-600 hover:bg-purple-700 text-white"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {isAr ? 'تواصل مع المدير الإقليمي' : 'Contact Director'}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setExpandedDivisions((p) => ({ ...p, [d.id]: !p[d.id] }))}
                      className="h-8 w-8"
                      aria-label={isExpanded ? 'Collapse' : 'Expand'}
                    >
                      <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </Button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-4 bg-white/80 dark:bg-slate-900/70">
                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Megaphone className="w-3.5 h-3.5 text-amber-600" />
                        <span>{isAr ? `وكالات الإعلان (${d.ad_agencies?.length || 0})` : `Certified Ad Agencies (${d.ad_agencies?.length || 0})`}</span>
                      </h4>
                      {(d.ad_agencies || []).length === 0 ? (
                        <p className="text-xs text-slate-400">{isAr ? 'لا توجد وكالات إعلان مرتبطة بهذه الإدارة بعد.' : 'No Ad Agencies linked to this division yet.'}</p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {d.ad_agencies.map(renderAdAgencyCard)}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isAr ? `وكلاء الشحن (${d.recharge_agents?.length || 0})` : `Official Recharge Agents (${d.recharge_agents?.length || 0})`}</span>
                      </h4>
                      {(d.recharge_agents || []).length === 0 ? (
                        <p className="text-xs text-slate-400">{isAr ? 'لا يوجد وكلاء شحن مرتبطون بهذه الإدارة بعد.' : 'No Recharge Agents linked to this division yet.'}</p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {d.recharge_agents.map(renderRechargeAgentCard)}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {showUnassignedBlock.hasAny && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <Building2 className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-black">
                  {isAr ? 'وكالات ووكلاء شحن معتمدون (عام)' : 'Certified Agencies & Recharge Agents (General)'}
                </h3>
              </div>
              {showUnassignedBlock.ads.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {showUnassignedBlock.ads.map(renderAdAgencyCard)}
                </div>
              )}
              {showUnassignedBlock.agents.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {showUnassignedBlock.agents.map(renderRechargeAgentCard)}
                </div>
              )}
            </div>
          )}

          {filteredDivisions.length === 0 && !showUnassignedBlock.hasAny && (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              {isAr ? 'لا توجد إدارات أو وكالات مطابقة لبحثك.' : 'No divisions or agencies match your search.'}
            </div>
          )}
        </div>
      )}

      {/* Corner Guide Modal */}
      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent dir={dir} className="sm:max-w-md">
          <DialogHeader className="text-start">
            <DialogTitle className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-indigo-600" />
              <span>{isAr ? 'دليل الانضمام وإنشاء العائلات والوكالات' : 'How to Join or Create a Family / Agency'}</span>
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? 'كل الخطوات الرسمية للانضمام أو التأسيس على منصة فامو:'
                : 'Official steps to join a family or launch your own agency on FAMO:'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs sm:text-sm leading-relaxed">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 p-3 space-y-1">
              <div className="font-black text-indigo-900 dark:text-indigo-200">
                {isAr ? '1. الانضمام إلى عائلة مبدعين' : '1. Join a Creator Family'}
              </div>
              <p className="text-slate-700 dark:text-slate-300">
                {isAr
                  ? 'اختر العائلة المناسبة لك من ليدربورد العائلات اليومي، ثم اضغط «مراسلة المدير» للتفاهم أو «طلب انضمام» مباشرة.'
                  : 'Pick a family from the Daily Leaderboard, then tap "Message Leader" to chat or submit a direct Join request.'}
              </p>
            </div>
            <div className="rounded-xl border border-purple-200 bg-purple-50/70 dark:border-purple-800 dark:bg-purple-950/40 p-3 space-y-1">
              <div className="font-black text-purple-900 dark:text-purple-200">
                {isAr ? '2. إنشاء عائلة أو وكالة إعلان أو وكالة شحن' : '2. Create a Family, Ad Agency, or Recharge Agency'}
              </div>
              <p className="text-slate-700 dark:text-slate-300">
                {isAr
                  ? 'انتقل إلى تبويب «الإدارات الإقليمية» واضغط «تواصل مع المدير الإقليمي» لمنطقتك لاستلام رابط الدعوة الرسمية وتوثيق التأسيس.'
                  : 'Open the "Regional Divisions" tab and tap "Contact Director" for your region to receive an official direct onboarding invitation link.'}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setGuideOpen(false);
                setActiveTab('divisions');
              }}
            >
              {isAr ? 'عرض الإدارات الإقليمية' : 'View Regional Divisions'}
            </Button>
            <Button type="button" size="sm" onClick={() => setGuideOpen(false)} className="bg-indigo-600 text-white">
              {isAr ? 'فهمت' : 'Got it'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

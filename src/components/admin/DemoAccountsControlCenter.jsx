import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarClock,
  Clock,
  ExternalLink,
  Eye,
  Heart,
  Loader2,
  LogOut,
  MessageCircle,
  Mic,
  Power,
  Radio,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Square,
  Target,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  detectPostLanguage,
  evacuateDemoVisitors,
  extractPostIdFromInput,
  fetchDemoEngagementPosts,
  fetchDemoVisitTargets,
  runDemoPostEngagement,
  stopDemoTargetedVisit,
  triggerDemoOnlineRefresh,
  updateDemoVisitorConfig,
  upsertDemoTargetedVisit,
} from '@/lib/demoVisitorsService';
import { fetchAdminScheduledPosts } from '@/lib/scheduledPostsService';
import AdminDemoScheduledPostsPanel from '@/components/admin/AdminDemoScheduledPostsPanel';

const LANG_OPTIONS = [
  { id: 'auto', labelAr: 'تلقائي حسب لغة المنشور', labelEn: 'Auto-detect post language' },
  { id: 'ar', labelAr: 'العربية (AR)', labelEn: 'Arabic (AR)' },
  { id: 'en', labelAr: 'الإنجليزية (EN)', labelEn: 'English (EN)' },
  { id: 'fr', labelAr: 'الفرنسية (FR)', labelEn: 'French (FR)' },
  { id: 'tr', labelAr: 'التركية (TR)', labelEn: 'Turkish (TR)' },
  { id: 'es', labelAr: 'الإسبانية (ES)', labelEn: 'Spanish (ES)' },
  { id: 'de', labelAr: 'الألمانية (DE)', labelEn: 'German (DE)' },
  { id: 'nb', labelAr: 'النرويجية (NB)', labelEn: 'Norwegian (NB)' },
];

function getPostKindBadge(post, isAr) {
  if (post?.content_kind === 'moment') {
    return {
      label: isAr ? 'لحظة' : 'Moment',
      cls: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/20 dark:text-fuchsia-200',
    };
  }
  if (post?.type === 'photo') {
    return {
      label: isAr ? 'منشور صورة' : 'Photo Post',
      cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
    };
  }
  if (post?.type === 'video') {
    return {
      label: isAr ? 'منشور فيديو' : 'Video Post',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    };
  }
  return {
    label: isAr ? 'منشور نصي' : 'Text Post',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  };
}

export default function DemoAccountsControlCenter({
  demoConfig,
  setDemoConfig,
  demoLoading,
  onReloadConfig,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';

  const [activeTab, setActiveTab] = useState('online'); // 'online' | 'random' | 'targeted' | 'posts' | 'schedule'
  const [busyKey, setBusyKey] = useState('');
  const [upcomingScheduledCount, setUpcomingScheduledCount] = useState(0);

  // Targeted Visits State
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [activeRooms, setActiveRooms] = useState([]);
  const [activeBroadcasts, setActiveBroadcasts] = useState([]);
  const [targetedVisits, setTargetedVisits] = useState([]);
  const [targetSurface, setTargetSurface] = useState('voice_room');
  const [selectedContextId, setSelectedContextId] = useState('');
  const [manualContextId, setManualContextId] = useState('');
  const [targetVisitorCount, setTargetVisitorCount] = useState('8');
  const [targetDurationMinutes, setTargetDurationMinutes] = useState('20');

  // Post Engagement State
  const [postsLoading, setPostsLoading] = useState(false);
  const [postSearch, setPostSearch] = useState('');
  const [postKindFilter, setPostKindFilter] = useState('standard'); // 'standard' | 'moment' | 'all'
  const [postCounts, setPostCounts] = useState({ standard: 0, moment: 0 });
  const [postsList, setPostsList] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [selectedPostId, setSelectedPostId] = useState('');
  const [engViews, setEngViews] = useState('50');
  const [engLikes, setEngLikes] = useState('10');
  const [engComments, setEngComments] = useState('3');
  const [engLang, setEngLang] = useState('auto');
  const [customCommentsRaw, setCustomCommentsRaw] = useState('');

  const loadTargets = useCallback(async () => {
    setTargetsLoading(true);
    try {
      const res = await fetchDemoVisitTargets();
      setActiveRooms(res.activeRooms);
      setActiveBroadcasts(res.activeBroadcasts);
      setTargetedVisits(res.targetedVisits);
      setSelectedContextId((prev) => {
        if (prev) return prev;
        if (targetSurface === 'voice_room' && res.activeRooms[0]?.id) return res.activeRooms[0].id;
        if (targetSurface === 'broadcast' && res.activeBroadcasts[0]?.id) return res.activeBroadcasts[0].id;
        return '';
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setTargetsLoading(false);
    }
  }, [targetSurface, t]);

  const loadEngagementPosts = useCallback(
    async (query = '', kind = 'standard') => {
      setPostsLoading(true);
      try {
        const res = await fetchDemoEngagementPosts(query, 50, kind);
        setPostsList(res.posts);
        setRecentLogs(res.recentLogs);
        if (res.counts) setPostCounts(res.counts);
        setSelectedPostId((prev) => {
          if (res.extractedId && res.posts.some((p) => String(p.id) === String(res.extractedId))) {
            return String(res.extractedId);
          }
          if (prev && res.posts.some((p) => String(p.id) === String(prev))) return prev;
          return res.posts[0]?.id ? String(res.posts[0].id) : prev;
        });
      } catch (err) {
        toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
      } finally {
        setPostsLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  useEffect(() => {
    fetchAdminScheduledPosts({ status: 'upcoming', limit: 1 })
      .then((res) => setUpcomingScheduledCount(Number(res?.counts?.upcoming || 0)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEngagementPosts(postSearch, postKindFilter);
    }, postSearch.trim() ? 260 : 0);
    return () => clearTimeout(timer);
  }, [postSearch, postKindFilter, loadEngagementPosts]);

  // Keep selected context synced when switching surface tab
  useEffect(() => {
    const list = targetSurface === 'voice_room' ? activeRooms : activeBroadcasts;
    if (!list.some((item) => String(item.id) === String(selectedContextId))) {
      setSelectedContextId(list[0]?.id || '');
    }
  }, [targetSurface, activeRooms, activeBroadcasts, selectedContextId]);

  const patchAndSaveConfig = async (patch, key, successMessage) => {
    setBusyKey(key);
    try {
      const updated = await updateDemoVisitorConfig(patch);
      if (updated && typeof updated === 'object') {
        setDemoConfig((prev) => ({ ...prev, ...updated }));
      } else {
        await onReloadConfig?.();
      }
      if (successMessage) {
        toast({ title: successMessage });
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveOnlineLimits = async () => {
    const minC = Math.max(1, Math.min(120, Math.floor(Number(demoConfig.online_min_count) || 12)));
    const maxC = Math.max(minC, Math.min(120, Math.floor(Number(demoConfig.online_max_count) || 28)));
    const rotM = Math.max(2, Math.min(60, Math.floor(Number(demoConfig.online_rotation_minutes) || 8)));
    await patchAndSaveConfig(
      {
        online_presence_enabled: Boolean(demoConfig.online_presence_enabled),
        show_in_active_circle: Boolean(demoConfig.show_in_active_circle),
        online_min_count: minC,
        online_max_count: maxC,
        online_rotation_minutes: rotM,
      },
      'save_online',
      t('s4.admin.demoControl.onlineSaved', {
        defaultValue: isAr ? 'تم حفظ إعدادات التواجد أونلاين والدائرة النشطة.' : 'Online presence policy saved.',
      })
    );
  };

  const handleRefreshOnlineWave = async () => {
    setBusyKey('refresh_online');
    try {
      const updated = await triggerDemoOnlineRefresh();
      if (updated && typeof updated === 'object') {
        setDemoConfig((prev) => ({ ...prev, ...updated }));
      }
      toast({
        title: t('s4.admin.demoControl.onlineRefreshed', {
          count: Number(updated?.online_now_count || 0),
          defaultValue: isAr
            ? `تم تحديث موجة الأونلاين (${Number(updated?.online_now_count || 0)} متصل الآن)`
            : `Online wave refreshed (${Number(updated?.online_now_count || 0)} online now)`,
        }),
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveRandomLimits = async () => {
    const minVisitors = Math.max(0, Math.floor(Number(demoConfig.min_visitors_per_surface) || 0));
    const maxVisitors = Math.max(0, Math.floor(Number(demoConfig.max_visitors_per_surface) || 0));
    const minStay = Math.floor(Number(demoConfig.min_stay_seconds) || 0);
    const maxStay = Math.floor(Number(demoConfig.max_stay_seconds) || 0);

    if (maxVisitors < minVisitors) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoVisitors.validationMinMaxVisitors'),
        variant: 'destructive',
      });
      return;
    }
    if (minStay < 10 || maxStay < minStay) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoVisitors.validationMinMaxStay'),
        variant: 'destructive',
      });
      return;
    }

    await patchAndSaveConfig(
      {
        enabled: Boolean(demoConfig.enabled),
        apply_to_voice_rooms: Boolean(demoConfig.apply_to_voice_rooms),
        apply_to_broadcasts: Boolean(demoConfig.apply_to_broadcasts),
        min_visitors_per_surface: minVisitors,
        max_visitors_per_surface: maxVisitors,
        min_stay_seconds: minStay,
        max_stay_seconds: maxStay,
      },
      'save_random',
      t('s4.admin.demoVisitors.savedToast')
    );
  };

  const handleEvacuateAll = async () => {
    setBusyKey('evacuate_all');
    try {
      const res = await evacuateDemoVisitors(null);
      const count = Number(res?.evacuated_count ?? res?.count ?? 0);
      toast({ title: t('s4.admin.demoVisitors.evacuatedToast', { count }) });
      await Promise.all([onReloadConfig?.(), loadTargets()]);
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleStartTargetedVisit = async (e) => {
    e.preventDefault();
    const ctxId = (manualContextId || selectedContextId || '').trim();
    if (!ctxId) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoControl.selectTargetRequired', {
          defaultValue: isAr ? 'اختر غرفة أو بثاً نشطاً أو أدخل المعرّف.' : 'Select an active room or broadcast first.',
        }),
        variant: 'destructive',
      });
      return;
    }
    setBusyKey('start_targeted');
    try {
      const res = await upsertDemoTargetedVisit({
        surface: targetSurface,
        contextId: ctxId,
        targetCount: Math.max(1, Math.min(50, Math.floor(Number(targetVisitorCount) || 5))),
        durationMinutes: Math.max(1, Math.min(240, Math.floor(Number(targetDurationMinutes) || 15))),
      });
      setActiveRooms(Array.isArray(res?.active_rooms) ? res.active_rooms : activeRooms);
      setActiveBroadcasts(Array.isArray(res?.active_broadcasts) ? res.active_broadcasts : activeBroadcasts);
      setTargetedVisits(Array.isArray(res?.targeted_visits) ? res.targeted_visits : []);
      setManualContextId('');
      await onReloadConfig?.();
      toast({
        title: t('s4.admin.demoControl.targetedStarted', {
          defaultValue: isAr ? 'تم تفعيل الزيارات المخصصة وإرسال الزوار فوراً.' : 'Targeted visit started and visitors dispatched.',
        }),
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleStopTargeted = async (visitId) => {
    setBusyKey(`stop_targeted:${visitId}`);
    try {
      const res = await stopDemoTargetedVisit({ visitId });
      if (res?.targets) {
        setActiveRooms(Array.isArray(res.targets.active_rooms) ? res.targets.active_rooms : activeRooms);
        setActiveBroadcasts(Array.isArray(res.targets.active_broadcasts) ? res.targets.active_broadcasts : activeBroadcasts);
        setTargetedVisits(Array.isArray(res.targets.targeted_visits) ? res.targets.targeted_visits : []);
      } else {
        await loadTargets();
      }
      await onReloadConfig?.();
      toast({
        title: t('s4.admin.demoControl.targetedStopped', {
          count: Number(res?.evacuated_count || 0),
          defaultValue: isAr
            ? `تم إيقاف الزيارة المخصصة وإخلاء ${Number(res?.evacuated_count || 0)} زائر فوراً.`
            : `Stopped targeted visit and evacuated ${Number(res?.evacuated_count || 0)} visitors.`,
        }),
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const selectedPostObj = useMemo(
    () => postsList.find((p) => String(p.id) === String(selectedPostId)) || null,
    [postsList, selectedPostId]
  );

  const detectedLang = useMemo(
    () => detectPostLanguage(selectedPostObj?.caption || '', selectedPostObj?.language),
    [selectedPostObj]
  );

  const handleRunPostEngagement = async (e) => {
    e.preventDefault();
    const postIdNum = Number(extractPostIdFromInput(selectedPostId));
    if (!postIdNum) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoControl.selectPostRequired', {
          defaultValue: isAr ? 'اختر منشوراً أو أدخل رقم المنشور.' : 'Select a post or enter a Post ID.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const views = Math.max(0, Math.min(5000, Math.trunc(Number(engViews) || 0)));
    const likes = Math.max(0, Math.min(200, Math.trunc(Number(engLikes) || 0)));
    const comments = Math.max(0, Math.min(50, Math.trunc(Number(engComments) || 0)));
    if (views === 0 && likes === 0 && comments === 0) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoControl.zeroEngagementErr', {
          defaultValue: isAr ? 'حدد عدداً للمشاهدات أو الإعجابات أو التعليقات.' : 'Specify at least one view, like, or comment count.',
        }),
        variant: 'destructive',
      });
      return;
    }

    const customLines = customCommentsRaw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    setBusyKey('run_post_eng');
    try {
      const res = await runDemoPostEngagement({
        postId: postIdNum,
        views,
        likes,
        comments,
        language: engLang,
        customComments: customLines,
      });
      toast({
        title: t('s4.admin.demoControl.engagementDoneTitle', {
          defaultValue: isAr ? 'تم تنفيذ التفاعل على المنشور بنجاح' : 'Post engagement applied',
        }),
        description: isAr
          ? `+${res.views_added} مشاهدة · +${res.likes_added} إعجاب · +${res.comments_added} تعليق (${res.detected_language.toUpperCase()})`
          : `+${res.views_added} views · +${res.likes_added} likes · +${res.comments_added} comments (${res.detected_language.toUpperCase()})`,
      });
      setCustomCommentsRaw('');
      await loadEngagementPosts(postSearch, postKindFilter);
    } catch (err) {
      toast({ title: t('common.error'), description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const tabs = [
    {
      id: 'online',
      Icon: Wifi,
      label: t('s4.admin.demoControl.tabOnline', { defaultValue: isAr ? 'الظهور أونلاين' : 'Online Presence' }),
      badge: Number(demoConfig.online_now_count || 0),
      activeDot: Boolean(demoConfig.online_presence_enabled),
    },
    {
      id: 'random',
      Icon: Users,
      label: t('s4.admin.demoControl.tabRandom', { defaultValue: isAr ? 'زيارات الغرف والبث' : 'Random Visits' }),
      badge: Number(demoConfig.active_sessions_count || 0),
      activeDot: Boolean(demoConfig.enabled),
    },
    {
      id: 'targeted',
      Icon: Target,
      label: t('s4.admin.demoControl.tabTargeted', { defaultValue: isAr ? 'زيارات مخصصة' : 'Targeted Visits' }),
      badge: targetedVisits.length,
      activeDot: targetedVisits.length > 0,
    },
    {
      id: 'posts',
      Icon: Sparkles,
      label: t('s4.admin.demoControl.tabPosts', { defaultValue: isAr ? 'تفاعل المنشورات' : 'Post Engagement' }),
      badge: recentLogs.length,
      activeDot: false,
    },
    {
      id: 'schedule',
      Icon: CalendarClock,
      label: t('s4.admin.demoControl.tabSchedule', { defaultValue: isAr ? 'جدولة المنشورات' : 'Scheduled Posts' }),
      badge: upcomingScheduledCount,
      activeDot: upcomingScheduledCount > 0,
    },
  ];

  const availableSurfaceTargets = targetSurface === 'voice_room' ? activeRooms : activeBroadcasts;

  return (
    <Card
      id="demo-visitors"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="border-slate-200 bg-white text-slate-900 shadow-sm dark:border-white/15 dark:bg-[#10131e] dark:text-white"
    >
      <CardHeader className="pb-3 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base sm:text-lg font-extrabold flex flex-wrap items-center gap-2 text-slate-900 dark:text-white">
              <Power className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {t('s4.admin.demoControl.centerTitle', {
                  defaultValue: isAr ? 'مركز التحكم الكامل في الحسابات التجريبية' : 'Demo Accounts Control Center',
                })}
              </span>
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-white/60 mt-1">
              {t('s4.admin.demoControl.centerSubtitle', {
                defaultValue: isAr
                  ? 'تحكم فوري بالظهور أونلاين في الدائرة النشطة، وزيارات الغرف والبث العشوائية والمخصصة، وتفاعلات المنشورات بلغة المحتوى.'
                  : 'Instant control for Online Presence, Active Circle, Random/Targeted Room & Live Visits, and Post Engagement.',
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-white/10 dark:bg-white/5">
              <span className="text-slate-500 dark:text-white/60">
                {t('s4.admin.demoVisitors.poolCountLabel')}:{' '}
              </span>
              <strong className="text-slate-900 dark:text-white tabular-nums">{demoConfig.pool_count}</strong>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 dark:border-emerald-500/30 dark:bg-emerald-500/15">
              <span className="text-emerald-700 dark:text-emerald-300">
                {isAr ? 'أونلاين الآن:' : 'Online now:'}{' '}
              </span>
              <strong className="text-emerald-950 dark:text-emerald-100 tabular-nums">
                {Number(demoConfig.online_now_count || 0)}
              </strong>
            </div>
            <div className="rounded-xl border border-violet-200 bg-violet-50/80 px-3 py-1.5 dark:border-violet-500/30 dark:bg-violet-500/15">
              <span className="text-violet-700 dark:text-violet-300">
                {t('s4.admin.demoVisitors.activeSessionsLabel')}:{' '}
              </span>
              <strong className="text-violet-950 dark:text-violet-100 tabular-nums">
                {Number(demoConfig.active_sessions_count || 0)}
              </strong>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {tabs.map(({ id, Icon, label, badge, activeDot }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  selected
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/80 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                {activeDot && (
                  <span
                    className={`h-2 w-2 rounded-full ${selected ? 'bg-white dark:bg-slate-950' : 'bg-emerald-500'}`}
                    aria-hidden="true"
                  />
                )}
                {badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold tabular-nums ${
                      selected
                        ? 'bg-black/20 text-white dark:bg-black/20 dark:text-slate-950'
                        : 'bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-white'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {demoLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-white/60">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t('common.loading', { defaultValue: 'Loading...' })}</span>
          </div>
        ) : (
          <>
            {/* 1. ONLINE PRESENCE & ACTIVE CIRCLE */}
            {activeTab === 'online' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="space-y-1.5 min-w-0">
                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {isAr ? 'المفتاح الرئيسي — التطبيق بالكامل' : 'Master Switch — App-Wide'}
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Wifi
                          className={`h-4 w-4 shrink-0 ${
                            demoConfig.online_presence_enabled ? 'text-emerald-500' : 'text-slate-400'
                          }`}
                        />
                        <span>
                          {t('s4.admin.demoControl.onlineToggleTitle', {
                            defaultValue: isAr ? 'تشغيل الظهور أونلاين' : 'Enable Online Presence',
                          })}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-white/65">
                        {isAr
                          ? 'يتحكم في حالة «متصل الآن» (النقطة الخضراء) للحسابات التجريبية في كامل التطبيق (البروفايلات، البحث، المنشورات، والدائرة النشطة). إيقافه يحول جميع الحسابات إلى أوفلاين فوراً.'
                          : 'Controls the "Online now" green status of demo accounts across the entire app (profiles, search, posts, and Active Circle). Turning OFF sets all demo accounts offline immediately.'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void patchAndSaveConfig(
                          { online_presence_enabled: !demoConfig.online_presence_enabled },
                          'toggle_online',
                          !demoConfig.online_presence_enabled
                            ? isAr ? 'تم تفعيل الظهور أونلاين للحسابات التجريبية' : 'Demo online presence enabled'
                            : isAr ? 'تم إيقاف الظهور أونلاين وتحويل الحسابات لأوفلاين' : 'Demo accounts set offline'
                        )
                      }
                      className={`shrink-0 font-bold ${
                        demoConfig.online_presence_enabled
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {busyKey === 'toggle_online' ? (
                        <Loader2 className="h-4 w-4 animate-spin me-1.5" />
                      ) : (
                        <Power className="h-4 w-4 me-1.5" />
                      )}
                      {demoConfig.online_presence_enabled
                        ? isAr ? 'إيقاف الآن' : 'Turn OFF'
                        : isAr ? 'تفعيل الآن' : 'Turn ON'}
                    </Button>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="space-y-1.5 min-w-0">
                      <span className="inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
                        {isAr ? 'خيار فرعي — شريط الرئيسية' : 'Sub-Option — Home Strip'}
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {t('s4.admin.demoControl.circleToggleTitle', {
                          defaultValue: isAr ? 'إظهار المتصلين في شريط «الدائرة النشطة»' : 'Show Online Accounts in Active Circle',
                        })}
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-white/65">
                        {isAr
                          ? 'يتحكم فقط في ظهور الحسابات المتصلة أونلاين داخل شريط «الدائرة النشطة» بالصفحة الرئيسية (بنفس العدد المحدد أدناه). عند إيقافه تبقى الحسابات أونلاين في البروفايلات والبحث لكنها تُخفى من شريط الدائرة النشطة.'
                          : 'Controls only whether online demo accounts appear inside the Home page Active Circle strip (matching the Min–Max wave below). Turning OFF keeps them online on profiles/search while hiding them from the Home strip.'}
                      </p>
                      {demoConfig.online_presence_enabled && demoConfig.show_in_active_circle ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50/80 px-2 py-1 text-[11px] font-semibold text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-200">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          <span>
                            {isAr
                              ? `يظهر الآن في الدائرة النشطة (${Number(demoConfig.online_now_count || 0)} متصل)`
                              : `Visible in Active Circle (${Number(demoConfig.online_now_count || 0)} online)`}
                          </span>
                        </div>
                      ) : !demoConfig.online_presence_enabled ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <span>
                            {isAr
                              ? 'متوقف لأن «الظهور أونلاين» مغلق — الضغط على تفعيل سيُشغّل الاثنين معاً'
                              : 'Paused while Online Presence is OFF — enabling will turn both ON'}
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-white/75">
                          <span>
                            {isAr
                              ? `مخفي من الشريط الرئيسي (${Number(demoConfig.online_now_count || 0)} أونلاين في باقي التطبيق)`
                              : `Hidden from Home strip (${Number(demoConfig.online_now_count || 0)} online elsewhere)`}
                          </span>
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={demoConfig.online_presence_enabled && demoConfig.show_in_active_circle ? 'default' : 'outline'}
                      disabled={Boolean(busyKey)}
                      onClick={() => {
                        const bothActive = Boolean(demoConfig.online_presence_enabled && demoConfig.show_in_active_circle);
                        if (!demoConfig.online_presence_enabled) {
                          void patchAndSaveConfig(
                            { online_presence_enabled: true, show_in_active_circle: true },
                            'toggle_circle',
                            isAr
                              ? 'تم تفعيل الظهور أونلاين والإظهار في الدائرة النشطة معاً'
                              : 'Enabled Online Presence and Active Circle visibility'
                          );
                          return;
                        }
                        const nextCircle = !bothActive;
                        void patchAndSaveConfig(
                          { show_in_active_circle: nextCircle },
                          'toggle_circle',
                          nextCircle
                            ? isAr ? 'تم تفعيل الظهور في الدائرة النشطة' : 'Enabled in Active Circle'
                            : isAr ? 'تم الإخفاء من الدائرة النشطة (مع بقاء الحسابات أونلاين)' : 'Hidden from Active Circle (accounts stay online)'
                        );
                      }}
                      className={
                        demoConfig.online_presence_enabled && demoConfig.show_in_active_circle
                          ? 'shrink-0 bg-cyan-600 hover:bg-cyan-700 text-white font-bold'
                          : 'shrink-0 border-slate-300 text-slate-800 hover:bg-slate-100 dark:border-white/25 dark:text-white dark:hover:bg-white/10 font-bold'
                      }
                    >
                      {busyKey === 'toggle_circle' && <Loader2 className="h-4 w-4 animate-spin me-1.5" />}
                      {demoConfig.online_presence_enabled && demoConfig.show_in_active_circle
                        ? isAr ? 'مفعّل ✓' : 'ON ✓'
                        : demoConfig.online_presence_enabled
                          ? isAr ? 'مخفي — تفعيل' : 'Hidden — Enable'
                          : isAr ? 'تفعيل' : 'Enable'}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {isAr ? 'الحد الأدنى أونلاين (كل موجة)' : 'Min online per wave'}
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      value={demoConfig.online_min_count}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, online_min_count: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {isAr ? 'الحد الأقصى أونلاين (كل موجة)' : 'Max online per wave'}
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      value={demoConfig.online_max_count}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, online_max_count: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {isAr ? 'فترة التدوير (دقائق)' : 'Rotation interval (mins)'}
                    </span>
                    <Input
                      type="number"
                      min={2}
                      max={60}
                      value={demoConfig.online_rotation_minutes}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, online_rotation_minutes: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(busyKey)}
                    onClick={handleRefreshOnlineWave}
                    className="gap-1.5 border-slate-300 dark:border-white/20 dark:bg-white/5 dark:text-white"
                  >
                    {busyKey === 'refresh_online' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    {isAr ? 'تدوير الموجة الآن' : 'Rotate Wave Now'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={Boolean(busyKey)}
                    onClick={handleSaveOnlineLimits}
                    className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {busyKey === 'save_online' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {isAr ? 'حفظ الحدود' : 'Save Limits'}
                  </Button>
                </div>
              </div>
            )}

            {/* 2. RANDOM ROOMS & BROADCASTS VISITS */}
            {activeTab === 'random' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Power className={`h-4 w-4 ${demoConfig.enabled ? 'text-emerald-500' : 'text-slate-400'}`} />
                        <span>{t('s4.admin.demoVisitors.masterSwitchLabel')}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-white/60">
                        {isAr ? 'حفظ وإخلاء فوري للزوار العشوائيين عند الإيقاف.' : 'Instant save & immediate exit when turned OFF.'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void patchAndSaveConfig(
                          { enabled: !demoConfig.enabled },
                          'toggle_random_master',
                          !demoConfig.enabled
                            ? isAr ? 'تم تشغيل الزيارات العشوائية' : 'Random visits enabled'
                            : isAr ? 'تم إيقاف الزيارات العشوائية وإخلاء الزوار' : 'Random visits stopped'
                        )
                      }
                      className={
                        demoConfig.enabled
                          ? 'shrink-0 bg-rose-600 hover:bg-rose-700 text-white font-bold'
                          : 'shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold'
                      }
                    >
                      {demoConfig.enabled ? (isAr ? 'إيقاف' : 'OFF') : (isAr ? 'تشغيل' : 'ON')}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-white">
                      <Mic className="h-4 w-4 text-violet-500 shrink-0" />
                      <span>{t('s4.admin.demoVisitors.voiceRoomsSwitch')}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={demoConfig.apply_to_voice_rooms ? 'default' : 'outline'}
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void patchAndSaveConfig(
                          { apply_to_voice_rooms: !demoConfig.apply_to_voice_rooms },
                          'toggle_rooms_surface',
                          t('s4.admin.demoVisitors.savedToast')
                        )
                      }
                      className={
                        demoConfig.apply_to_voice_rooms
                          ? 'bg-violet-600 hover:bg-violet-700 text-white font-bold'
                          : 'border-slate-300 dark:border-white/20'
                      }
                    >
                      {demoConfig.apply_to_voice_rooms ? 'ON' : 'OFF'}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-white">
                      <Radio className="h-4 w-4 text-rose-500 shrink-0" />
                      <span>{t('s4.admin.demoVisitors.broadcastsSwitch')}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={demoConfig.apply_to_broadcasts ? 'default' : 'outline'}
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void patchAndSaveConfig(
                          { apply_to_broadcasts: !demoConfig.apply_to_broadcasts },
                          'toggle_live_surface',
                          t('s4.admin.demoVisitors.savedToast')
                        )
                      }
                      className={
                        demoConfig.apply_to_broadcasts
                          ? 'bg-rose-600 hover:bg-rose-700 text-white font-bold'
                          : 'border-slate-300 dark:border-white/20'
                      }
                    >
                      {demoConfig.apply_to_broadcasts ? 'ON' : 'OFF'}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {t('s4.admin.demoVisitors.minVisitorsLabel')}
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      value={demoConfig.min_visitors_per_surface}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, min_visitors_per_surface: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {t('s4.admin.demoVisitors.maxVisitorsLabel')}
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      value={demoConfig.max_visitors_per_surface}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, max_visitors_per_surface: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {t('s4.admin.demoVisitors.minStayLabel')}
                    </span>
                    <Input
                      type="number"
                      min={10}
                      max={3600}
                      value={demoConfig.min_stay_seconds}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, min_stay_seconds: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {t('s4.admin.demoVisitors.maxStayLabel')}
                    </span>
                    <Input
                      type="number"
                      min={10}
                      max={7200}
                      value={demoConfig.max_stay_seconds}
                      onChange={(e) =>
                        setDemoConfig((prev) => ({ ...prev, max_stay_seconds: e.target.value }))
                      }
                      className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(busyKey)}
                    onClick={handleEvacuateAll}
                    className="gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-200"
                  >
                    {busyKey === 'evacuate_all' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" />
                    )}
                    {t('s4.admin.demoVisitors.evacuateBtn')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={Boolean(busyKey)}
                    onClick={handleSaveRandomLimits}
                    className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {busyKey === 'save_random' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {t('s4.admin.demoVisitors.saveBtn')}
                  </Button>
                </div>
              </div>
            )}

            {/* 3. TARGETED ROOM OR LIVE BROADCAST VISITS */}
            {activeTab === 'targeted' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleStartTargetedVisit}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {[
                        { id: 'voice_room', Icon: Mic, label: isAr ? 'غرفة صوتية' : 'Voice Room' },
                        { id: 'broadcast', Icon: Radio, label: isAr ? 'بث مباشر' : 'Live Broadcast' },
                      ].map(({ id, Icon, label }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTargetSurface(id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                            targetSurface === id
                              ? 'border-amber-500 bg-amber-500 text-slate-950'
                              : 'border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-white/75'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={targetsLoading}
                      onClick={() => void loadTargets()}
                      className="h-8 text-xs gap-1.5 dark:border-white/20 dark:bg-white/5 dark:text-white"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${targetsLoading ? 'animate-spin' : ''}`} />
                      {isAr ? 'تحديث القائمة' : 'Refresh Active'}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <label className="md:col-span-2 space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 block">
                        {targetSurface === 'voice_room'
                          ? isAr ? 'اختر الغرفة النشطة' : 'Select Active Voice Room'
                          : isAr ? 'اختر البث المباشر النشط' : 'Select Active Broadcast'}
                      </span>
                      <select
                        value={selectedContextId}
                        onChange={(e) => setSelectedContextId(e.target.value)}
                        className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                      >
                        {availableSurfaceTargets.length === 0 ? (
                          <option value="">
                            {targetSurface === 'voice_room'
                              ? isAr ? 'لا توجد غرف نشطة حالياً' : 'No active rooms'
                              : isAr ? 'لا يوجد بث مباشر حالياً' : 'No active live streams'}
                          </option>
                        ) : (
                          availableSurfaceTargets.map((item) => (
                            <option key={item.id} value={item.id}>
                              {`${item.title || item.id} — ${item.host_name || ''} (${item.live_count || 0} حقيقي • ${item.demo_count || 0} تجريبي)`}
                            </option>
                          ))
                        )}
                      </select>
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 block">
                        {isAr ? 'عدد الزوار (1–50)' : 'Visitors Count (1–50)'}
                      </span>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        value={targetVisitorCount}
                        onChange={(e) => setTargetVisitorCount(e.target.value)}
                        className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 block">
                        {isAr ? 'المدة (بالدقائق 1–240)' : 'Duration (mins 1–240)'}
                      </span>
                      <Input
                        type="number"
                        min={1}
                        max={240}
                        value={targetDurationMinutes}
                        onChange={(e) => setTargetDurationMinutes(e.target.value)}
                        className="bg-white border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Input
                      value={manualContextId}
                      onChange={(e) => setManualContextId(e.target.value)}
                      placeholder={
                        isAr
                          ? 'أو الصق معرّف الغرفة/البث يدوياً (اختياري)...'
                          : 'Or paste room/broadcast UUID manually (optional)...'
                      }
                      dir="ltr"
                      className="max-w-xs h-9 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={Boolean(busyKey)}
                      className="gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold"
                    >
                      {busyKey === 'start_targeted' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Target className="h-4 w-4" />
                      )}
                      {isAr ? 'بدء الزيارة المخصصة الآن' : 'Start Targeted Visit'}
                    </Button>
                  </div>
                </form>

                {/* Active Targeted Visits */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-white/80 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-amber-500" />
                    <span>
                      {isAr
                        ? `الحملات المخصصة النشطة الآن (${targetedVisits.length})`
                        : `Active Targeted Visits (${targetedVisits.length})`}
                    </span>
                  </h4>
                  {targetedVisits.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
                      {isAr
                        ? 'لا توجد زيارات مخصصة نشطة حالياً. يمكنك تشغيل زيارة لغرفة أو بث محدد أعلاه حتى أثناء إيقاف الزيارات العشوائية.'
                        : 'No active targeted visits right now. Start one above independently of random visits.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {targetedVisits.map((tv) => {
                        const minsLeft = Math.max(1, Math.ceil(Number(tv.remaining_seconds || 0) / 60));
                        return (
                          <div
                            key={tv.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/50 px-3.5 py-2.5 dark:border-amber-500/30 dark:bg-amber-500/10"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-800 border border-slate-200 dark:bg-white/10 dark:text-white dark:border-white/15">
                                  {tv.surface === 'voice_room' ? (
                                    <>
                                      <Mic className="h-3 w-3 text-violet-500" />
                                      {isAr ? 'غرفة صوتية' : 'Voice Room'}
                                    </>
                                  ) : (
                                    <>
                                      <Radio className="h-3 w-3 text-rose-500" />
                                      {isAr ? 'بث مباشر' : 'Broadcast'}
                                    </>
                                  )}
                                </span>
                                <span className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                  {tv.title || tv.context_id}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-white/70 tabular-nums">
                                {isAr
                                  ? `الزوار: ${tv.active_demo_count} / ${tv.target_count} · المتبقي: ~${minsLeft} دقيقة`
                                  : `Visitors: ${tv.active_demo_count} / ${tv.target_count} · Remaining: ~${minsLeft}m`}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleStopTargeted(tv.id)}
                              className="gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                            >
                              {busyKey === `stop_targeted:${tv.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Square className="h-3.5 w-3.5 fill-current" />
                              )}
                              {isAr ? 'إيقاف وإخلاء فوري' : 'Stop & Evacuate'}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. POST ENGAGEMENT: VIEWS / LIKES / LANGUAGE-MATCHED COMMENTS */}
            {activeTab === 'posts' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Post Selector */}
                <div className="lg:col-span-6 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      {
                        id: 'standard',
                        label: isAr
                          ? `منشورات عادية (${postCounts.standard || 0})`
                          : `Standard Posts (${postCounts.standard || 0})`,
                      },
                      {
                        id: 'moment',
                        label: isAr
                          ? `اللحظات (${postCounts.moment || 0})`
                          : `Moments (${postCounts.moment || 0})`,
                      },
                      {
                        id: 'all',
                        label: isAr ? 'الكل' : 'All',
                      },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setPostKindFilter(pill.id)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                          postKindFilter === pill.id
                            ? 'border-amber-500 bg-amber-500 text-slate-950'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/75'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadEngagementPosts(postSearch, postKindFilter);
                    }}
                    className="flex gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                      <Input
                        value={postSearch}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setPostSearch(nextVal);
                          const parsed = extractPostIdFromInput(nextVal);
                          if (parsed) setSelectedPostId(parsed);
                        }}
                        placeholder={
                          isAr
                            ? 'الصق رابط المنشور أو ابحث باسم الناشر أو النص أو #رقم...'
                            : 'Paste post URL, author name, caption, or #ID...'
                        }
                        className="ps-9 pe-8 h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                      {postSearch && (
                        <button
                          type="button"
                          onClick={() => setPostSearch('')}
                          aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                          className="absolute top-1/2 -translate-y-1/2 end-2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={postsLoading}
                      className="h-9 text-xs dark:border-white/20 dark:bg-white/5 dark:text-white"
                    >
                      {postsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                    </Button>
                  </form>

                  <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 rounded-2xl border border-slate-200 dark:border-white/10">
                    {postsLoading && postsList.length === 0 ? (
                      <div className="py-12 flex justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
                      </div>
                    ) : postsList.length === 0 ? (
                      <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-white/55 space-y-1">
                        <p>{isAr ? 'لا توجد منشورات مطابقة للبحث' : 'No matching posts'}</p>
                        {postSearch && (
                          <p className="text-[11px] opacity-80">
                            {isAr
                              ? 'تأكد من اسم الناشر أو الصق رابط المنشور مثل: https://getfamo.com/post/386'
                              : 'Try another author name or paste the full post URL (e.g. https://getfamo.com/post/386).'}
                          </p>
                        )}
                      </div>
                    ) : (
                      postsList.map((post) => {
                        const isSel = String(post.id) === String(selectedPostId);
                        const postLang = detectPostLanguage(post.caption || '', post.language).toUpperCase();
                        const kindBadge = getPostKindBadge(post, isAr);
                        return (
                          <div
                            key={post.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedPostId(String(post.id))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedPostId(String(post.id));
                              }
                            }}
                            className={`w-full p-3 flex items-center gap-3 text-start transition cursor-pointer ${
                              isSel
                                ? 'bg-amber-50 dark:bg-amber-500/15'
                                : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            {post.thumbnail_url || (post.type === 'photo' && post.media_url) ? (
                              <img
                                src={post.thumbnail_url || post.media_url}
                                alt=""
                                className="h-11 w-11 rounded-xl object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                              />
                            ) : (
                              <div className="h-11 w-11 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 text-[10px] font-extrabold">
                                #{post.id}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                  {post.author_name} · #{post.id}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${kindBadge.cls}`}>
                                    {kindBadge.label}
                                  </span>
                                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-white/80">
                                    {postLang}
                                  </span>
                                  <a
                                    href={`/post/${post.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title={isAr ? 'فتح المنشور' : 'Open post'}
                                    className="rounded p-0.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-300"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-white/65">
                                {post.caption || (isAr ? 'بدون نص' : 'No caption')}
                              </p>
                              <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500 dark:text-white/55 tabular-nums">
                                <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" /> {post.view_count}</span>
                                <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" /> {post.likes_count}</span>
                                <span className="inline-flex items-center gap-1"><MessageCircle className="h-3 w-3" /> {post.comments_count}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Engagement Controls */}
                <form onSubmit={handleRunPostEngagement} className="lg:col-span-6 space-y-3">
                  {selectedPostObj && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-2.5 flex items-center justify-between gap-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <span className="truncate">{selectedPostObj.author_name}</span>
                          <span className="text-slate-400">· #{selectedPostObj.id}</span>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${getPostKindBadge(selectedPostObj, isAr).cls}`}>
                            {getPostKindBadge(selectedPostObj, isAr).label}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-slate-600 dark:text-white/70">
                          {selectedPostObj.caption || (isAr ? 'بدون نص' : 'No caption')}
                        </p>
                      </div>
                      <a
                        href={`/post/${selectedPostObj.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-amber-800 border border-amber-200 hover:bg-amber-100 dark:bg-white/10 dark:text-amber-200 dark:border-amber-400/30"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{isAr ? 'معاينة' : 'Open'}</span>
                      </a>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 block">
                        {isAr ? 'رقم أو رابط المنشور' : 'Post ID or URL'}
                      </span>
                      <Input
                        value={selectedPostId}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const parsed = extractPostIdFromInput(raw);
                          setSelectedPostId(parsed || raw);
                          if (parsed && !postsList.some((p) => String(p.id) === String(parsed))) {
                            void loadEngagementPosts(parsed, 'all');
                          }
                        }}
                        placeholder="https://getfamo.com/post/386"
                        dir="ltr"
                        className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 block">
                        {isAr ? `لغة التعليقات (المكتشفة: ${detectedLang.toUpperCase()})` : `Comment Language (${detectedLang.toUpperCase()})`}
                      </span>
                      <select
                        value={engLang}
                        onChange={(e) => setEngLang(e.target.value)}
                        className="w-full h-10 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                      >
                        {LANG_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isAr ? opt.labelAr : opt.labelEn}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5 text-sky-500" />
                        {isAr ? 'المشاهدات' : 'Views'}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        max={5000}
                        value={engViews}
                        onChange={(e) => setEngViews(e.target.value)}
                        className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[50, 150, 500].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setEngViews(String(v))}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/80"
                          >
                            +{v}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 flex items-center gap-1">
                        <Heart className="h-3.5 w-3.5 text-rose-500" />
                        {isAr ? 'الإعجابات' : 'Likes'}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        max={200}
                        value={engLikes}
                        onChange={(e) => setEngLikes(e.target.value)}
                        className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[5, 15, 30].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setEngLikes(String(v))}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/80"
                          >
                            +{v}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <span className="font-semibold text-slate-700 dark:text-white/80 flex items-center gap-1">
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-500" />
                        {isAr ? 'التعليقات' : 'Comments'}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        max={50}
                        value={engComments}
                        onChange={(e) => setEngComments(e.target.value)}
                        className="bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[3, 5, 10].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setEngComments(String(v))}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-white/80"
                          >
                            +{v}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-slate-700 dark:text-white/80 block">
                      {isAr ? 'تعليقات مخصصة إضافية (اختياري — سطر لكل تعليق)' : 'Optional custom comments (one per line)'}
                    </span>
                    <textarea
                      rows={2}
                      value={customCommentsRaw}
                      onChange={(e) => setCustomCommentsRaw(e.target.value)}
                      placeholder={isAr ? 'اكتب تعليقات مخصصة أو اتركه فارغاً لاستخدام تعليقات تلقائية طبيعية بلغة المنشور...' : 'Leave blank for natural auto comments in post language...'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
                    />
                  </label>

                  <Button
                    type="submit"
                    disabled={Boolean(busyKey)}
                    className="w-full gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-95 text-white font-bold"
                  >
                    {busyKey === 'run_post_eng' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {isAr ? 'تنفيذ التفاعل الآن' : 'Apply Post Engagement'}
                  </Button>

                  {recentLogs.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-500 dark:text-white/60">
                        {isAr ? 'أحدث العمليات المنفذة:' : 'Recent engagement runs:'}
                      </div>
                      <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] text-slate-600 dark:text-white/70">
                        {recentLogs.slice(0, 5).map((log) => (
                          <div key={log.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1 dark:bg-white/5 tabular-nums">
                            <span>#{log.post_id} ({String(log.language || 'ar').toUpperCase()})</span>
                            <span>
                              +{log.views_added} 👁 · +{log.likes_added} ❤ · +{log.comments_added} 💬
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              </div>
            )}

            {activeTab === 'schedule' && (
              <AdminDemoScheduledPostsPanel onCountChange={setUpcomingScheduledCount} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

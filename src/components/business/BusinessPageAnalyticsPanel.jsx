import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  BarChart3,
  Bookmark,
  ExternalLink,
  Eye,
  Film,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  MousePointerClick,
  Share2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getBusinessPageAnalytics } from '@/lib/phase6Service';
import { formatCount } from '@/lib/postsService';
import { toast } from '@/components/ui/use-toast';

const PERIODS = [7, 30, 90];

/**
 * Full real-data analytics dashboard for Business Page performance and post engagement.
 */
export default function BusinessPageAnalyticsPanel({ pageId }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isRtl = i18n.dir() === 'rtl';
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');

  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('views'); // 'views' | 'cta_clicks' | 'new_followers'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    if (!pageId) return;
    setLoading(true);
    try {
      const res = await getBusinessPageAnalytics(pageId, days);
      setData(res);
    } catch (err) {
      toast({
        title: t('phase6.analytics.load_failed', { defaultValue: isAr ? 'تعذر تحميل الإحصائيات' : 'Failed to load analytics' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [pageId, days, t, isAr]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !data) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-12 flex justify-center dark:border-white/10 dark:bg-[#10131e]">
        <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
      </div>
    );
  }

  const summary = data?.summary || {};
  const breakdown = data?.content_breakdown || {};
  const daily = Array.isArray(data?.daily_series) ? data.daily_series : [];
  const topPosts = Array.isArray(data?.top_posts) ? data.top_posts : [];

  const maxDailyVal = Math.max(
    1,
    ...daily.map((d) => Number(d?.[metric] || 0))
  );

  const totalPageViews = Number(summary.page_views_total || 0);
  const totalClicks = Number(summary.cta_clicks_total || 0);
  const ctr = totalPageViews > 0 ? ((totalClicks / totalPageViews) * 100).toFixed(1) : '0.0';

  const kpis = [
    {
      key: 'page_views',
      label: t('phase6.analytics.kpi_page_views', { defaultValue: isAr ? 'مشاهدات الصفحة' : 'Page Views' }),
      value: formatCount(totalPageViews, locale),
      sub: `+${formatCount(summary.period_views || 0, locale)} (${days}${isAr ? 'ي' : 'd'})`,
      Icon: Eye,
      cls: 'text-sky-600 dark:text-sky-400',
    },
    {
      key: 'cta_clicks',
      label: t('phase6.analytics.kpi_cta_clicks', { defaultValue: isAr ? 'نقرات الإجراء' : 'CTA Clicks' }),
      value: formatCount(totalClicks, locale),
      sub: `CTR ${ctr}%`,
      Icon: MousePointerClick,
      cls: 'text-amber-600 dark:text-amber-400',
    },
    {
      key: 'followers',
      label: t('phase6.analytics.kpi_followers', { defaultValue: isAr ? 'المتابعون' : 'Followers' }),
      value: formatCount(summary.followers_total || 0, locale),
      sub: `+${formatCount(summary.period_new_followers || 0, locale)} (${days}${isAr ? 'ي' : 'd'})`,
      Icon: Users,
      cls: 'text-fuchsia-600 dark:text-fuchsia-400',
    },
    {
      key: 'post_views',
      label: t('phase6.analytics.kpi_post_views', { defaultValue: isAr ? 'مشاهدات المحتوى' : 'Content Views' }),
      value: formatCount(summary.total_post_views || 0, locale),
      sub: `${Number(summary.posts_count || 0) + Number(summary.moments_count || 0)} ${isAr ? 'منشور' : 'items'}`,
      Icon: TrendingUp,
      cls: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      key: 'engagement',
      label: t('phase6.analytics.kpi_engagement', { defaultValue: isAr ? 'معدل التفاعل' : 'Engagement Rate' }),
      value: `${Number(summary.engagement_rate || 0)}%`,
      sub: `${formatCount(Number(summary.total_likes || 0) + Number(summary.total_comments || 0) + Number(summary.total_shares || 0), locale)} ${isAr ? 'تفاعل' : 'actions'}`,
      Icon: Activity,
      cls: 'text-rose-600 dark:text-rose-400',
    },
    {
      key: 'messages',
      label: t('phase6.analytics.kpi_threads', { defaultValue: isAr ? 'محادثات العملاء' : 'Customer Chats' }),
      value: formatCount(summary.threads_count || 0, locale),
      sub: `${Number(summary.unread_messages_count || 0)} ${isAr ? 'غير مقروء' : 'unread'}`,
      Icon: MessageCircle,
      cls: 'text-indigo-600 dark:text-indigo-400',
    },
  ];

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-4">
      {/* Header & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('phase6.analytics.title', { defaultValue: isAr ? 'إحصائيات الصفحة والمنشورات' : 'Page & Content Analytics' })}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-white/60">
              {t('phase6.analytics.subtitle', { defaultValue: isAr ? 'بيانات حقيقية محدثة مباشرة من التفاعلات الفعلية' : 'Real-time metrics calculated from verified page & post interactions' })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDays(p)}
              className={`rounded-full px-3 py-1 text-xs font-bold border transition ${
                days === p
                  ? 'border-amber-500 bg-amber-500 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/75'
              }`}
            >
              {p} {isAr ? 'يوم' : 'Days'}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {kpis.map(({ key, label, value, sub, Icon, cls }) => (
          <div
            key={key}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-white/10 dark:bg-[#10131e]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-white/60 truncate">{label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${cls}`} />
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {value}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-white/55">
              {sub}
            </div>
          </div>
        ))}
      </div>

      {/* Daily Activity Chart */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-white/10 dark:bg-[#10131e]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            {t('phase6.analytics.daily_trend', { defaultValue: isAr ? `الأداء اليومي (آخر ${days} يوم)` : `Daily Activity (${days}d)` })}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'views', label: isAr ? 'المشاهدات' : 'Views' },
              { id: 'cta_clicks', label: isAr ? 'النقرات' : 'Clicks' },
              { id: 'new_followers', label: isAr ? 'متابعون جدد' : 'New Followers' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetric(m.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                  metric === m.id
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/65'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-end gap-1 h-36 pt-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {daily.map((d) => {
            const val = Number(d?.[metric] || 0);
            const pct = Math.max(4, Math.round((val / maxDailyVal) * 100));
            return (
              <div
                key={d.day}
                title={`${d.day}: ${val}`}
                className="group relative flex-1 min-w-[6px] h-full flex flex-col justify-end items-center"
              >
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t-md transition ${
                    val > 0
                      ? 'bg-gradient-to-t from-amber-500 to-orange-400 group-hover:from-amber-400 group-hover:to-orange-300'
                      : 'bg-slate-200/80 dark:bg-white/10'
                  }`}
                />
              </div>
            );
          })}
        </div>
        {daily.length > 0 && (
          <div className="flex justify-between text-[10px] text-slate-400 dark:text-white/45 tabular-nums">
            <span>{daily[0]?.day}</span>
            <span>{daily[daily.length - 1]?.day}</span>
          </div>
        )}
      </div>

      {/* Content & Engagement Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { icon: Heart, label: isAr ? 'الإعجابات' : 'Likes', val: summary.total_likes || 0, cls: 'text-rose-500' },
          { icon: MessageCircle, label: isAr ? 'التعليقات' : 'Comments', val: summary.total_comments || 0, cls: 'text-sky-500' },
          { icon: Share2, label: isAr ? 'المشاركات' : 'Shares', val: summary.total_shares || 0, cls: 'text-emerald-500' },
          { icon: Bookmark, label: isAr ? 'الحفظ' : 'Saves', val: summary.total_saves || 0, cls: 'text-indigo-500' },
          { icon: Gift, label: isAr ? 'الهدايا' : 'Gifts', val: summary.total_gifts || 0, cls: 'text-amber-500' },
        ].map(({ icon: Icon, label, val, cls }) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 flex items-center gap-2.5 dark:border-white/10 dark:bg-[#10131e]"
          >
            <Icon className={`h-4 w-4 shrink-0 ${cls}`} />
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCount(val, locale)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-white/55 truncate">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Content Breakdown Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:border-white/10 dark:bg-[#10131e] dark:text-white/75">
        <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Film className="h-4 w-4 text-amber-500" />
          {isAr ? 'توزيع المحتوى:' : 'Content Mix:'}
        </span>
        <span>{isAr ? 'فيديو:' : 'Videos:'} <strong>{breakdown.videos || 0}</strong></span>
        <span>{isAr ? 'صور:' : 'Photos:'} <strong>{breakdown.photos || 0}</strong></span>
        <span>{isAr ? 'نصي:' : 'Text:'} <strong>{breakdown.text_posts || 0}</strong></span>
        <span>{isAr ? 'لحظات:' : 'Moments:'} <strong>{breakdown.moments || 0}</strong></span>
      </div>

      {/* Top Posts Breakdown */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 dark:border-white/10 dark:bg-[#10131e]">
        <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
          {t('phase6.analytics.top_posts', { defaultValue: isAr ? 'أفضل منشورات ولحظات الصفحة أداءً' : 'Top Performing Page Posts & Moments' })}
        </h4>

        {topPosts.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-white/55 py-6 text-center">
            {t('phase6.analytics.no_posts', { defaultValue: isAr ? 'لا توجد منشورات بعد لعرض تحليل أدائها.' : 'No posts yet to analyze.' })}
          </p>
        ) : (
          <div className="space-y-2.5">
            {topPosts.map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => navigate(`/post/${post.id}`)}
                className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center gap-3 text-start hover:border-amber-400 transition dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-amber-400/50"
              >
                {post.thumbnail_url || (post.type === 'photo' && post.media_url) ? (
                  <img
                    src={post.thumbnail_url || post.media_url}
                    alt=""
                    className="h-12 w-12 rounded-xl object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0 text-[10px] font-bold">
                    {post.content_kind === 'moment' ? '9:16' : post.type?.toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {post.caption ||
                        (post.content_kind === 'moment'
                          ? isAr ? 'لحظة فيديو' : 'Video Moment'
                          : isAr ? `منشور #${post.id}` : `Post #${post.id}`)}
                    </span>
                    <span className="shrink-0 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      {post.engagement_rate}% {isAr ? 'تفاعل' : 'ER'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-white/60 tabular-nums">
                    <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" /> {formatCount(post.views, locale)}</span>
                    <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" /> {formatCount(post.likes, locale)}</span>
                    <span className="inline-flex items-center gap-1"><MessageCircle className="h-3 w-3" /> {formatCount(post.comments, locale)}</span>
                    <span className="inline-flex items-center gap-1"><Share2 className="h-3 w-3" /> {formatCount(post.shares, locale)}</span>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

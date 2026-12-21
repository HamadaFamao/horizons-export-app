import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Rocket,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import PostUploader from '@/components/PostUploader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  adminManageScheduledPost,
  fetchAdminDemoAccounts,
  fetchAdminScheduledPosts,
  formatScheduledCountdown,
  isPostScheduledFuture,
  parseScheduleDateTimeInput,
  toLocalDateTimeInputValue,
} from '@/lib/scheduledPostsService';
import { DEFAULT_AVATAR } from '@/lib/constants';

function getKindBadge(post, isAr) {
  if (post?.content_kind === 'moment') {
    return {
      label: isAr ? '🎬 لحظة 9:16' : '🎬 Moment 9:16',
      cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
    };
  }
  if (post?.content_kind === 'story') {
    return {
      label: isAr ? '✨ ستوري 24 س' : '✨ Story 24h',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    };
  }
  if (post?.content_kind === 'long_video') {
    return {
      label: isAr ? '📺 حلقة 16:9' : '📺 Episode 16:9',
      cls: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200',
    };
  }
  if (post?.type === 'video') {
    return {
      label: isAr ? '🎥 فيديو' : '🎥 Video',
      cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
    };
  }
  if (post?.type === 'photo') {
    return {
      label: isAr ? '🖼️ صورة' : '🖼️ Photo',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
    };
  }
  return {
    label: isAr ? '📝 نص' : '📝 Text',
    cls: 'bg-slate-100 text-slate-800 dark:bg-white/15 dark:text-white',
  };
}

export default function AdminDemoScheduledPostsPanel({ onCountChange }) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');

  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountSearch, setAccountSearch] = useState('');
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [selectedDemoId, setSelectedDemoId] = useState('');
  const [studioKind, setStudioKind] = useState('standard'); // 'standard' | 'moment' | 'story'

  const [queueLoading, setQueueLoading] = useState(true);
  const [queueStatus, setQueueStatus] = useState('upcoming'); // 'upcoming' | 'published' | 'all'
  const [filterBySelectedAccount, setFilterBySelectedAccount] = useState(false);
  const [scheduledPosts, setScheduledPosts] = useState([]);
  const [counts, setCounts] = useState({ upcoming: 0, published: 0, all: 0 });
  const [busyPostId, setBusyPostId] = useState(null);
  const [reschedulePostId, setReschedulePostId] = useState(null);
  const [rescheduleInput, setRescheduleInput] = useState('');

  const selectedDemo =
    demoAccounts.find((a) => String(a.id) === String(selectedDemoId)) || demoAccounts[0] || null;

  const loadAccounts = useCallback(async (search = '') => {
    setAccountsLoading(true);
    try {
      const list = await fetchAdminDemoAccounts({ search, limit: 80 });
      setDemoAccounts(list);
      setSelectedDemoId((prev) => {
        if (prev && list.some((a) => String(a.id) === String(prev))) return prev;
        return list[0]?.id ? String(list[0].id) : '';
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل الحسابات التجريبية' : 'Failed to load demo accounts',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setAccountsLoading(false);
    }
  }, [isAr]);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    try {
      const res = await fetchAdminScheduledPosts({
        status: queueStatus,
        userId: filterBySelectedAccount && selectedDemo?.id ? selectedDemo.id : null,
        limit: 80,
      });
      setScheduledPosts(res.posts);
      setCounts(res.counts);
      if (!filterBySelectedAccount) {
        onCountChange?.(Number(res.counts?.upcoming || 0));
      }
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل قائمة الجدولة' : 'Failed to load scheduled queue',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setQueueLoading(false);
    }
  }, [queueStatus, filterBySelectedAccount, selectedDemo?.id, isAr, onCountChange]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAccounts(accountSearch);
    }, accountSearch.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [accountSearch, loadAccounts]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleAction = async (postId, action, scheduledAt = null) => {
    if (action === 'cancel') {
      const ok = window.confirm(
        isAr ? 'هل تريد إلغاء وحذف هذا المنشور المجدول؟' : 'Cancel and remove this scheduled post?'
      );
      if (!ok) return;
    }
    setBusyPostId(postId);
    try {
      await adminManageScheduledPost({ postId, action, scheduledAt });
      toast({
        title:
          action === 'publish_now'
            ? isAr
              ? '🚀 تم نشر المنشور فوراً'
              : '🚀 Post published immediately'
            : action === 'reschedule'
              ? isAr
                ? '🕒 تم تحديث موعد النشر بنجاح'
                : '🕒 Post rescheduled'
              : isAr
                ? 'تم إلغاء المنشور المجدول'
                : 'Scheduled post canceled',
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setReschedulePostId(null);
      await Promise.all([loadQueue(), loadAccounts(accountSearch)]);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyPostId(null);
    }
  };

  const handleRescheduleSave = async (postId) => {
    const check = parseScheduleDateTimeInput(rescheduleInput);
    if (!check.valid) {
      toast({
        title: isAr ? 'يرجى اختيار موعد صالح في المستقبل' : 'Please select a valid future time',
        variant: 'destructive',
      });
      return;
    }
    await handleAction(postId, 'reschedule', check.iso);
  };

  return (
    <div className="space-y-5" data-testid="admin-demo-scheduled-posts-panel">
      {/* Section 1: Demo Account Picker + Studio Uploader with Scheduling */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4 dark:border-white/10 dark:bg-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
              <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span>
                {isAr
                  ? 'تجهيز وجدولة منشور جديد لحساب تجريبي'
                  : 'Create & Schedule a Post for a Demo Account'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-white/60 mt-0.5">
              {isAr
                ? 'المنشور المجدول يبقى مخفياً تماماً عن جميع المستخدمين حتى يحين التاريخ والوقت المحددين.'
                : 'Scheduled posts stay completely hidden from all users until their scheduled date and time.'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void loadAccounts(accountSearch);
              void loadQueue();
            }}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
        </div>

        {/* Account Search */}
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <Input
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
            placeholder={isAr ? 'ابحث باسم الحساب التجريبي أو رقمه (ID)...' : 'Search demo account by name or ID...'}
            className="ps-9 bg-white dark:bg-slate-950"
          />
        </div>

        {accountsLoading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
          </div>
        ) : demoAccounts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-white/60">
            {isAr ? 'لا توجد حسابات تجريبية مطابقة للبحث.' : 'No matching demo accounts found.'}
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {demoAccounts.map((acc) => {
              const selected = selectedDemo?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setSelectedDemoId(String(acc.id))}
                  className={`shrink-0 flex items-center gap-2.5 rounded-xl border px-3 py-2 text-start transition cursor-pointer ${
                    selected
                      ? 'border-amber-500 bg-amber-50 shadow-sm dark:bg-amber-500/20 dark:border-amber-400'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-slate-900'
                  }`}
                >
                  <img
                    src={acc.avatar_url || DEFAULT_AVATAR}
                    alt={acc.name}
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_AVATAR;
                    }}
                    className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[140px]">
                      {acc.name}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-white/60 tabular-nums">
                      #{acc.profile_id || '—'} · {acc.posts_count || 0} {isAr ? 'منشور' : 'posts'}
                      {Number(acc.scheduled_count || 0) > 0 && (
                        <span className="ms-1 font-bold text-amber-700 dark:text-amber-300">
                          · {acc.scheduled_count} 📅
                        </span>
                      )}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {selectedDemo && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-white">
                <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {isAr ? `النشر باسم: ${selectedDemo.name}` : `Posting as: ${selectedDemo.name}`}
                </span>
              </div>
              <div className="inline-flex rounded-full bg-white p-0.5 border border-slate-200 dark:bg-slate-900 dark:border-white/15 text-xs font-semibold">
                {[
                  { id: 'standard', label: isAr ? '📝 منشور عادي / حلقة' : '📝 Post / Episode' },
                  { id: 'moment', label: isAr ? '🎬 لحظة 9:16' : '🎬 Moment 9:16' },
                  { id: 'story', label: isAr ? '✨ ستوري 24 س' : '✨ Story 24h' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setStudioKind(mode.id)}
                    className={`rounded-full px-3 py-1 transition cursor-pointer ${
                      studioKind === mode.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'text-slate-600 hover:text-slate-900 dark:text-white/70'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-slate-950/60">
              <PostUploader
                key={`${selectedDemo.id}-${studioKind}`}
                adminManagement
                userId={selectedDemo.id}
                contentKind={studioKind === 'standard' ? null : studioKind}
                momentLayout={studioKind === 'moment'}
                defaultScheduleEnabled
                onPostCreated={() => {
                  void loadQueue();
                  void loadAccounts(accountSearch);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Scheduled Queue Manager */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'upcoming', label: isAr ? 'قادمة' : 'Upcoming', count: counts.upcoming },
              { id: 'published', label: isAr ? 'تم نشرها' : 'Published', count: counts.published },
              { id: 'all', label: isAr ? 'الكل' : 'All', count: counts.all },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setQueueStatus(st.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                  queueStatus === st.id
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-white/80'
                }`}
              >
                <span>{st.label}</span>
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] tabular-nums">
                  {st.count || 0}
                </span>
              </button>
            ))}
          </div>

          {selectedDemo && (
            <button
              type="button"
              onClick={() => setFilterBySelectedAccount((prev) => !prev)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                filterBySelectedAccount
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-white/70'
              }`}
            >
              {filterBySelectedAccount
                ? isAr
                  ? `عرض: ${selectedDemo.name} فقط`
                  : `Showing: ${selectedDemo.name}`
                : isAr
                  ? 'عرض كل الحسابات'
                  : 'Showing all accounts'}
            </button>
          )}
        </div>

        {queueLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
          </div>
        ) : scheduledPosts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 py-10 text-center text-xs text-slate-500 dark:text-white/60">
            {isAr ? 'لا توجد منشورات مجدولة في هذه القائمة حالياً.' : 'No scheduled posts in this queue yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {scheduledPosts.map((post) => {
              const badge = getKindBadge(post, isAr);
              const isUpcoming = isPostScheduledFuture(post);
              const busy = busyPostId === post.id;
              const editingThis = reschedulePostId === post.id;

              return (
                <div
                  key={post.id}
                  data-testid={`scheduled-post-row-${post.id}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row gap-3 dark:border-white/10 dark:bg-white/5"
                >
                  {(post.thumbnail_url || post.media_url) && (
                    <div className="w-full sm:w-28 h-24 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                      {post.type === 'video' && !post.thumbnail_url ? (
                        <video
                          src={post.media_url}
                          muted
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={post.thumbnail_url || post.media_url}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={post.author_avatar_url || DEFAULT_AVATAR}
                          alt={post.author_name}
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                          className="h-6 w-6 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {post.author_name}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>

                      {isUpcoming ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-200">
                          <Clock className="h-3 w-3" />
                          {formatScheduledCountdown(post.scheduled_at, isAr)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          {isAr ? 'تم النشر' : 'Published'}
                        </span>
                      )}
                    </div>

                    {post.caption && (
                      <p className="text-xs text-slate-700 dark:text-white/80 line-clamp-2">
                        {post.caption}
                      </p>
                    )}

                    <p className="text-[11px] font-semibold text-slate-500 dark:text-white/60">
                      📅{' '}
                      {new Date(post.scheduled_at).toLocaleString(locale)}
                    </p>

                    {editingThis ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="datetime-local"
                          value={rescheduleInput}
                          min={toLocalDateTimeInputValue(Date.now() + 60 * 1000)}
                          onChange={(e) => setRescheduleInput(e.target.value)}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:bg-slate-950 dark:text-white"
                          dir="ltr"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleRescheduleSave(post.id)}
                          className="h-7 px-3 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                        >
                          {isAr ? 'حفظ الموعد' : 'Save'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setReschedulePostId(null)}
                          className="h-7 px-2 text-xs"
                        >
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </Button>
                      </div>
                    ) : (
                      isUpcoming && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleAction(post.id, 'publish_now')}
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          >
                            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Rocket className="h-3 w-3" />}
                            {isAr ? 'نشر الآن' : 'Publish Now'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              setReschedulePostId(post.id);
                              setRescheduleInput(toLocalDateTimeInputValue(post.scheduled_at));
                            }}
                            className="h-7 px-2.5 text-[11px] gap-1"
                          >
                            <Clock className="h-3 w-3" />
                            {isAr ? 'تعديل الموعد' : 'Reschedule'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleAction(post.id, 'cancel')}
                            className="h-7 px-2.5 text-[11px] text-rose-600 hover:bg-rose-50 gap-1"
                          >
                            <Trash2 className="h-3 w-3" />
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </Button>
                        </div>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

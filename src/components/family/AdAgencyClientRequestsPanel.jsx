import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  ExternalLink,
  Inbox,
  Layers,
  Loader2,
  MessageCircle,
  RefreshCw,
  Store,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { getOrCreateThread } from '@/lib/messagingUtils';
import {
  listAdAgencyClientRequests,
  updateAdAgencyClientRequestStatus,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

const STATUS_STYLE = {
  new: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40',
  in_review: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
  accepted: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/40',
  completed: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/40',
  declined: 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export default function AdAgencyClientRequestsPanel({ agencyId, isManager = false, onCountChange = null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'new' | 'package_offer' | 'celebrity_video_ad' | 'completed'
  const [replyDrafts, setReplyDrafts] = useState({});
  const [busyKey, setBusyKey] = useState('');

  const loadRequests = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    try {
      const res = await listAdAgencyClientRequests(agencyId);
      const list = Array.isArray(res?.items) ? res.items : [];
      setItems(list);
      onCountChange?.(list.filter((r) => r.status === 'new').length);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل طلبات العملاء' : 'Could not load client requests',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [agencyId, isAr, onCountChange]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const filtered = useMemo(() => {
    if (filter === 'new') return items.filter((r) => r.status === 'new');
    if (filter === 'package_offer') return items.filter((r) => r.request_type === 'package_offer');
    if (filter === 'celebrity_video_ad') return items.filter((r) => r.request_type === 'celebrity_video_ad');
    if (filter === 'completed') return items.filter((r) => r.status === 'completed');
    return items;
  }, [items, filter]);

  const handleMessageClient = async (client) => {
    if (!client) return;
    if (!user?.id || !client.id) {
      if (client.profile_id) navigate(`/user/${client.profile_id}`);
      return;
    }
    setBusyKey(`msg:${client.id}`);
    try {
      const threadId = await getOrCreateThread(user.id, client.id);
      if (threadId) navigate(`/messages/${threadId}`);
      else if (client.profile_id) navigate(`/user/${client.profile_id}`);
    } catch {
      if (client.profile_id) navigate(`/user/${client.profile_id}`);
    } finally {
      setBusyKey('');
    }
  };

  const handleStatusUpdate = async (req, status) => {
    if (busyKey) return;
    setBusyKey(`${req.id}:${status}`);
    try {
      const note = String(replyDrafts[req.id] || '').trim() || null;
      await updateAdAgencyClientRequestStatus(req.id, status, note);
      toast({
        title: isAr ? 'تم تحديث حالة الطلب وإشعار العميل' : 'Request updated & client notified',
      });
      await loadRequests();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحديث الطلب' : 'Failed to update request',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const statusLabel = (st) => {
    const map = {
      new: { ar: 'جديد', en: 'New' },
      in_review: { ar: 'قيد المراجعة', en: 'In Review' },
      accepted: { ar: 'مقبول', en: 'Accepted' },
      completed: { ar: 'مكتمل', en: 'Completed' },
      declined: { ar: 'مرفوض', en: 'Declined' },
      cancelled: { ar: 'ملغى', en: 'Cancelled' },
    };
    const m = map[st];
    return m ? (isAr ? m.ar : m.en) : st;
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Inbox className="h-4 w-4 text-rose-500" />
            <span>
              {isAr
                ? `طلبات العملاء والاستفسارات (${items.length})`
                : `Client Requests & Inquiries (${items.length})`}
            </span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isAr
              ? 'جميع طلبات الباقات وإعلانات الفيديو للمشاهير مع تفاصيل العميل وإمكانية التواصل المباشر.'
              : 'All package orders and celebrity video-ad inquiries with direct client contact links.'}
          </p>
        </div>

        <Button type="button" size="sm" variant="outline" className="h-8" onClick={loadRequests}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'all', ar: `الكل (${items.length})`, en: `All (${items.length})` },
          {
            id: 'new',
            ar: `جديد (${items.filter((r) => r.status === 'new').length})`,
            en: `New (${items.filter((r) => r.status === 'new').length})`,
          },
          { id: 'package_offer', ar: 'طلبات الباقات', en: 'Packages' },
          { id: 'celebrity_video_ad', ar: 'إعلانات المشاهير', en: 'Celebrity Ads' },
          { id: 'completed', ar: 'مكتمل', en: 'Completed' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
              filter === f.id
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {isAr ? f.ar : f.en}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950">
          {isAr
            ? 'لا توجد طلبات عملاء في هذا القسم حالياً.'
            : 'No client requests in this view yet.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => {
            const client = req.client || {};
            const celeb = req.celebrity || null;
            const pkg = req.package || null;
            const bp = req.business_page || null;
            return (
              <article
                key={req.id}
                data-testid="agency-client-request-card"
                className={`rounded-2xl border p-4 space-y-3 text-xs bg-white dark:bg-slate-950 ${
                  req.status === 'new'
                    ? 'border-rose-300 shadow-sm dark:border-rose-500/50'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Header: Client Avatar + Clickable Name + Status */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Link to={`/user/${client.profile_id}`} className="shrink-0">
                      <img
                        src={client.avatar_url || DEFAULT_AVATAR}
                        alt={client.name || 'Client'}
                        className="h-11 w-11 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                    </Link>
                    <div className="min-w-0">
                      <Link
                        to={`/user/${client.profile_id}`}
                        className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1 hover:underline truncate"
                      >
                        <span className="truncate">{client.name || 'Client'}</span>
                        {client.verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                      </Link>
                      <div className="text-[11px] text-slate-500" dir="ltr">
                        #{client.profile_id || '—'} · {new Date(req.created_at).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${
                      STATUS_STYLE[req.status] || STATUS_STYLE.new
                    }`}
                  >
                    {statusLabel(req.status)}
                  </span>
                </div>

                {/* Badges: Package / Selected Celebrity / Business Space / Budget / Duration */}
                <div className="flex flex-wrap items-center gap-2">
                  {pkg && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-900 px-2.5 py-1 text-[11px] font-bold dark:bg-indigo-500/20 dark:text-indigo-200">
                      <Layers className="h-3.5 w-3.5" />
                      <span>{pkg.title}</span>
                    </span>
                  )}
                  {celeb && (
                    <Link
                      to={`/user/${celeb.profile_id}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-950 px-2.5 py-1 text-[11px] font-bold hover:bg-amber-200 transition dark:bg-amber-500/20 dark:text-amber-200"
                    >
                      <Crown className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      <img
                        src={celeb.avatar_url || DEFAULT_AVATAR}
                        alt={celeb.name}
                        className="h-4 w-4 rounded-full object-cover"
                      />
                      <span>{celeb.name} (#{celeb.profile_id})</span>
                    </Link>
                  )}
                  {bp && (
                    <Link
                      to={`/business/${bp.slug || bp.id}`}
                      className="inline-flex items-center gap-1 rounded-full bg-sky-100 text-sky-900 px-2.5 py-1 text-[11px] font-bold hover:bg-sky-200 transition dark:bg-sky-500/20 dark:text-sky-200"
                    >
                      <Store className="h-3.5 w-3.5" />
                      <span>{bp.name}</span>
                      <ExternalLink className="h-3 w-3 opacity-70" />
                    </Link>
                  )}
                  {req.budget_coins != null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30">
                      <Coins className="h-3.5 w-3.5" />
                      <span>{Number(req.budget_coins).toLocaleString('en-US')} Coins</span>
                    </span>
                  )}
                  {req.desired_duration_seconds != null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-bold dark:bg-slate-800 dark:text-slate-200">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{req.desired_duration_seconds}s</span>
                    </span>
                  )}
                </div>

                {/* Full Client Message */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-800 leading-relaxed whitespace-pre-line dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                  {req.message}
                </div>

                {req.agency_reply_note && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-[11px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/25 dark:text-indigo-200">
                    <strong>{isAr ? 'رد الوكالة:' : 'Agency Reply:'}</strong> {req.agency_reply_note}
                  </div>
                )}

                {/* Contact Buttons + Manager Status Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === `msg:${client.id}`}
                    onClick={() => void handleMessageClient(client)}
                    className="h-8 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px]"
                  >
                    <MessageCircle className="h-3.5 w-3.5 me-1" />
                    <span>{isAr ? 'مراسلة العميل' : 'Message Client'}</span>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8 text-[11px]">
                    <Link to={`/user/${client.profile_id}`}>
                      <User className="h-3.5 w-3.5 me-1" />
                      <span>{isAr ? 'ملف العميل' : 'Client Profile'}</span>
                    </Link>
                  </Button>
                  {bp && (
                    <Button asChild size="sm" variant="outline" className="h-8 text-[11px]">
                      <Link to={`/business/${bp.slug || bp.id}`}>
                        <Store className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'فتح المساحة' : 'Open Space'}</span>
                      </Link>
                    </Button>
                  )}
                </div>

                {isManager && !['completed', 'declined', 'cancelled'].includes(req.status) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-900/60">
                    <Textarea
                      rows={2}
                      value={replyDrafts[req.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [req.id]: e.target.value.slice(0, 600) }))
                      }
                      placeholder={
                        isAr
                          ? 'ملاحظة رد اختيارية تُرسل كإشعار للعميل عند تغيير الحالة...'
                          : 'Optional reply note sent to the client with status update...'
                      }
                      className="text-xs bg-white dark:bg-slate-950"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {req.status === 'new' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busyKey)}
                          onClick={() => void handleStatusUpdate(req, 'in_review')}
                          className="h-7 text-[11px]"
                        >
                          <Clock className="h-3 w-3 me-1" />
                          <span>{isAr ? 'قيد المراجعة' : 'In Review'}</span>
                        </Button>
                      )}
                      {req.status !== 'accepted' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={Boolean(busyKey)}
                          onClick={() => void handleStatusUpdate(req, 'accepted')}
                          className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="h-3 w-3 me-1" />
                          <span>{isAr ? 'قبول' : 'Accept'}</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleStatusUpdate(req, 'completed')}
                        className="h-7 text-[11px] bg-sky-600 hover:bg-sky-700 text-white font-bold"
                      >
                        <CheckCircle2 className="h-3 w-3 me-1" />
                        <span>{isAr ? 'مكتمل' : 'Complete'}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleStatusUpdate(req, 'declined')}
                        className="h-7 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300"
                      >
                        <XCircle className="h-3 w-3 me-1" />
                        <span>{isAr ? 'رفض' : 'Decline'}</span>
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

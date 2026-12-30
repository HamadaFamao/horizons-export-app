import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Film,
  Loader2,
  MessageCircle,
  Radio,
  RefreshCw,
  Search,
  Send,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { getOrCreateThread } from '@/lib/messagingUtils';
import {
  cancelAdAgencyCelebrityInvite,
  listAdAgencyCelebrityCollaborations,
  listDiscoverableCelebrityCreators,
  sendAdAgencyCelebrityInvite,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

export default function AdAgencyCelebritiesPanel({ agencyId }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [discoverable, setDiscoverable] = useState([]);
  const [collabs, setCollabs] = useState([]);
  const [search, setSearch] = useState('');

  // Invite form by Profile ID
  const [targetProfileId, setTargetProfileId] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState('');

  const loadAll = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    try {
      const [discRes, colRes] = await Promise.all([
        listDiscoverableCelebrityCreators(agencyId, search).catch(() => ({ items: [] })),
        listAdAgencyCelebrityCollaborations(agencyId).catch(() => ({ items: [] })),
      ]);
      setDiscoverable(Array.isArray(discRes?.items) ? discRes.items : []);
      setCollabs(Array.isArray(colRes?.items) ? colRes.items : []);
    } finally {
      setLoading(false);
    }
  }, [agencyId, search]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const raw = String(targetProfileId || '').trim();
    const num = parseInt(raw, 10);
    if (!raw || Number.isNaN(num) || num <= 0) {
      setPreview(null);
      setPreviewLoading(false);
      return undefined;
    }
    let active = true;
    setPreviewLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.rpc('get_profile_preview_by_profile_id', {
          p_profile_id: num,
        });
        if (!active) return;
        setPreview(Array.isArray(data) && data.length > 0 ? data[0] : null);
      } catch {
        if (active) setPreview(null);
      } finally {
        if (active) setPreviewLoading(false);
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [targetProfileId]);

  const handleMessageCreator = async (creatorUserId, profileId) => {
    if (!user?.id || !creatorUserId) {
      if (profileId) navigate(`/user/${profileId}`);
      return;
    }
    setBusyId(`msg:${creatorUserId}`);
    try {
      const threadId = await getOrCreateThread(user.id, creatorUserId);
      if (threadId) {
        navigate(`/messages/${threadId}`);
      } else if (profileId) {
        navigate(`/user/${profileId}`);
      }
    } catch {
      if (profileId) navigate(`/user/${profileId}`);
    } finally {
      setBusyId('');
    }
  };

  const handleSendInvite = async (e) => {
    e?.preventDefault?.();
    if (!targetProfileId.trim() || sending) return;
    setSending(true);
    try {
      await sendAdAgencyCelebrityInvite({
        agencyId,
        creatorProfileId: targetProfileId.trim(),
        message: inviteMessage.trim() || null,
      });
      toast({
        title: isAr ? 'تم إرسال دعوة التعاون إلى مركز الدعوات الهامة' : 'VIP invitation sent',
        description: isAr
          ? 'ستصل الدعوة لصانع المحتوى حتى لو أغلق استقبال الرسائل الخاصة.'
          : 'Delivered to the creator’s Important Invitations inbox even if DM privacy is restricted.',
      });
      setTargetProfileId('');
      setInviteMessage('');
      setPreview(null);
      await loadAll();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الدعوة' : 'Failed to send invite',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  const handleQuickInvite = async (creator) => {
    if (busyId) return;
    setBusyId(`inv:${creator.user_id}`);
    try {
      await sendAdAgencyCelebrityInvite({
        agencyId,
        creatorProfileId: creator.profile_id,
        message:
          'We would love to collaborate with you on video-ad campaigns for our brands on FAMO.',
      });
      toast({
        title: isAr ? `تم إرسال دعوة إلى ${creator.name}` : `Invited ${creator.name}`,
      });
      await loadAll();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الدعوة' : 'Invite failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleCancel = async (collab) => {
    const ok = window.confirm(
      collab.status === 'pending'
        ? isAr ? `إلغاء الدعوة المرسلة إلى "${collab.name}"؟` : `Cancel pending invite to "${collab.name}"?`
        : isAr ? `إنهاء التعاون مع "${collab.name}"؟` : `End collaboration with "${collab.name}"?`
    );
    if (!ok || busyId) return;
    setBusyId(`cancel:${collab.id}`);
    try {
      await cancelAdAgencyCelebrityInvite(collab.id);
      toast({
        title: collab.status === 'pending' ? (isAr ? 'تم إلغاء الدعوة' : 'Invite cancelled') : isAr ? 'تم إنهاء التعاون' : 'Ended',
      });
      await loadAll();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const approvedPartners = collabs.filter((c) => c.status === 'active');
  const pendingOrPastInvites = collabs.filter((c) => c.status !== 'active');

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-4">
      {/* SECTION A: Approved Celebrity Partners (separated from pending invites, with photos!) */}
      <div
        data-testid="approved-celebrity-partners-section"
        className="rounded-2xl border border-emerald-300/80 bg-gradient-to-br from-emerald-50/60 via-white to-white p-4 space-y-3 dark:border-emerald-500/35 dark:from-emerald-950/20 dark:via-slate-950 dark:to-slate-950"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                {isAr
                  ? `المذيعون والمشاهير الموافقون (${approvedPartners.length})`
                  : `Approved Celebrity Partners (${approvedPartners.length})`}
              </span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'صناع محتوى وافقوا على التعاون في إعلانات الفيديو مع الوكالة.'
                : 'Creators who accepted video-ad collaboration with your agency.'}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={loadAll}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {approvedPartners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-emerald-200 p-5 text-center text-xs text-slate-500 dark:border-emerald-800/50">
            {isAr
              ? 'لا يوجد مشاهير موافقون بعد. أرسل دعوة أدناه أو اختر من المرشحين تلقائياً.'
              : 'No approved celebrity partners yet. Invite a creator below.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {approvedPartners.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-emerald-200 bg-white p-3.5 space-y-2.5 text-xs shadow-xs dark:border-emerald-500/30 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Link to={`/user/${c.profile_id}`} className="shrink-0">
                      <img
                        src={c.avatar_url || DEFAULT_AVATAR}
                        alt={c.name}
                        className="h-12 w-12 rounded-2xl object-cover border-2 border-emerald-400/70 shadow-sm"
                      />
                    </Link>
                    <div className="min-w-0 space-y-0.5">
                      <Link
                        to={`/user/${c.profile_id}`}
                        className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1 hover:underline truncate"
                      >
                        <span className="truncate">{c.name}</span>
                        {c.verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                      </Link>
                      <div className="text-[11px] text-slate-500" dir="ltr">
                        #{c.profile_id} · {Number(c.followers_count || 0).toLocaleString('en-US')}{' '}
                        {isAr ? 'متابع' : 'followers'}
                      </div>
                    </div>
                  </div>

                  <span className="rounded-full bg-indigo-100 text-indigo-800 px-2.5 py-0.5 text-[10px] font-bold shrink-0 dark:bg-indigo-500/20 dark:text-indigo-200">
                    {c.show_in_agency_roster
                      ? isAr ? 'ظاهر للعملاء' : 'On Roster'
                      : isAr ? 'مخفي' : 'Private'}
                  </span>
                </div>

                {(c.min_ad_price_coins != null ||
                  c.min_ad_duration_seconds != null ||
                  c.max_ad_duration_seconds != null) && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {c.min_ad_price_coins != null && (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded-full">
                        <Coins className="h-3 w-3" />
                        {isAr ? 'أقل سعر:' : 'Min:'} {Number(c.min_ad_price_coins).toLocaleString('en-US')}
                      </span>
                    )}
                    {(c.min_ad_duration_seconds != null || c.max_ad_duration_seconds != null) && (
                      <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded-full">
                        <Clock className="h-3 w-3" />
                        {c.min_ad_duration_seconds || '—'}–{c.max_ad_duration_seconds || '—'}s
                      </span>
                    )}
                  </div>
                )}

                {c.terms_note && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    “{c.terms_note}”
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === `msg:${c.creator_user_id}`}
                    onClick={() => void handleMessageCreator(c.creator_user_id, c.profile_id)}
                    className="h-7 text-[11px] flex-1"
                  >
                    <MessageCircle className="h-3 w-3 me-1" />
                    <span>{isAr ? 'مراسلة' : 'Message'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === `cancel:${c.id}`}
                    onClick={() => handleCancel(c)}
                    className="h-7 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300"
                  >
                    <XCircle className="h-3 w-3 me-1" />
                    <span>{isAr ? 'إنهاء' : 'End'}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Send Direct VIP Video-Ad Invite */}
      <form
        onSubmit={handleSendInvite}
        className="rounded-2xl border border-amber-300/70 bg-gradient-to-br from-amber-50/70 via-white to-indigo-50/40 p-4 space-y-3 text-xs dark:border-amber-500/35 dark:from-amber-950/20 dark:via-slate-950 dark:to-indigo-950/20"
      >
        <div className="space-y-0.5">
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Crown className="h-4 w-4 text-amber-500" />
            <span>
              {isAr
                ? 'إرسال دعوة تعاون إعلانات الفيديو لمشهور / صانع محتوى'
                : 'Invite Celebrity Creator for Video-Ad Collaborations'}
            </span>
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            {isAr
              ? 'هذه الدعوة مخصّصة لتفويض إعلانات الفيديو (وليست انضمام كمصمم)، وتصل مباشرةً إلى "مركز الدعوات الهامة" للمستخدم حتى لو أغلق خصوصية الرسائل الخاصة.'
              : 'Dedicated video-ad collaboration invite (separate from Designer team). Always delivered to the creator’s Important Invitations inbox.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Input
            dir="ltr"
            type="number"
            min={1}
            value={targetProfileId}
            onChange={(e) => setTargetProfileId(e.target.value)}
            placeholder={isAr ? 'رقم معرّف المشهور (Profile ID)' : 'Creator Profile #ID'}
            className="bg-white dark:bg-slate-900"
          />
          <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900">
            {previewLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
            ) : preview ? (
              <>
                <img
                  src={preview.avatar_url || DEFAULT_AVATAR}
                  alt={preview.name}
                  className="h-7 w-7 rounded-full object-cover"
                />
                <span className="font-bold text-slate-900 dark:text-white truncate">{preview.name}</span>
                <span className="text-[11px] text-slate-400 font-mono" dir="ltr">
                  #{preview.profile_id}
                </span>
              </>
            ) : (
              <span className="text-[11px] text-slate-400">
                {isAr ? 'أدخل رقم المعرّف لمعاينة حساب صانع المحتوى...' : 'Enter a Profile ID to preview creator...'}
              </span>
            )}
          </div>
        </div>

        <Textarea
          rows={2}
          value={inviteMessage}
          onChange={(e) => setInviteMessage(e.target.value.slice(0, 600))}
          placeholder={
            isAr
              ? 'رسالة ترحيب قصيرة توضّح فكرة التعاون مع وكالتكم...'
              : 'Short welcome message explaining the collaboration...'
          }
          className="bg-white dark:bg-slate-900"
        />

        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={sending || !targetProfileId.trim()}
            className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> : <Send className="h-3.5 w-3.5 me-1.5" />}
            <span>{isAr ? 'إرسال دعوة إعلانات الفيديو' : 'Send Video-Ad Invite'}</span>
          </Button>
        </div>
      </form>

      {/* Auto-Nominated Eligible Celebrities Discovery */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Star className="h-4 w-4 text-amber-500" />
              <span>
                {isAr
                  ? 'المشاهير المرشحون تلقائياً (10K متابع + 100س بث + 100س فيديو)'
                  : 'Auto-Nominated Celebrities (10K + 100h Live + 100h Video)'}
              </span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'مبدعون حققوا الشروط وفعّلوا الظهور الاختياري أمام وكالات الإعلان.'
                : 'Creators who met the thresholds and opted in to be discovered by agencies.'}
            </p>
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث بالاسم أو ID' : 'Search name/ID'}
              className="h-8 ps-8 w-44 text-xs"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
          </div>
        ) : discoverable.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700">
            {isAr
              ? 'لا يوجد مشاهير مرشحون تلقائياً متاحون حالياً.'
              : 'No opted-in eligible celebrities found right now.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {discoverable.map((cr) => (
              <div
                key={cr.user_id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={cr.avatar_url || DEFAULT_AVATAR}
                      alt={cr.name}
                      className="h-10 w-10 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <Link
                        to={`/user/${cr.profile_id}`}
                        className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1 hover:underline truncate"
                      >
                        <span className="truncate">{cr.name}</span>
                        {cr.verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                      </Link>
                      <div className="text-[10px] text-slate-500 font-mono" dir="ltr">
                        #{cr.profile_id}
                      </div>
                    </div>
                  </div>
                  {cr.collab_status === 'active' ? (
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[10px] font-bold">
                      {isAr ? 'شريك نشط ✓' : 'Active ✓'}
                    </span>
                  ) : cr.collab_status === 'pending' ? (
                    <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                      {isAr ? 'تمت الدعوة' : 'Invited'}
                    </span>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === `inv:${cr.user_id}`}
                      onClick={() => handleQuickInvite(cr)}
                      className="h-7 text-[11px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                    >
                      <Send className="h-3 w-3 me-1" />
                      <span>{isAr ? 'دعوة' : 'Invite'}</span>
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 text-[10px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3 text-sky-500" /> {Number(cr.followers_count || 0).toLocaleString('en-US')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Radio className="h-3 w-3 text-rose-500" /> {cr.live_broadcast_hours || 0}h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Film className="h-3 w-3 text-indigo-500" /> {cr.video_watch_hours || 0}h
                  </span>
                  {cr.min_ad_price_coins != null && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold">
                      <Coins className="h-3 w-3" /> {Number(cr.min_ad_price_coins).toLocaleString('en-US')}+
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION B: Pending & Past Invitations (with avatars!) */}
      <div
        data-testid="pending-celebrity-invites-section"
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950"
      >
        <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-amber-500" />
          <span>
            {isAr
              ? `الدعوات قيد الانتظار والسابقة (${pendingOrPastInvites.length})`
              : `Pending & Past Invitations (${pendingOrPastInvites.length})`}
          </span>
        </h4>

        {pendingOrPastInvites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700">
            {isAr ? 'لا توجد دعوات معلّقة حالياً.' : 'No pending invitations.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingOrPastInvites.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Link to={`/user/${c.profile_id}`} className="shrink-0">
                      <img
                        src={c.avatar_url || DEFAULT_AVATAR}
                        alt={c.name}
                        className="h-10 w-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                    </Link>
                    <div className="min-w-0">
                      <Link
                        to={`/user/${c.profile_id}`}
                        className="font-extrabold text-sm text-slate-900 dark:text-white hover:underline truncate block"
                      >
                        {c.name} (#{c.profile_id})
                      </Link>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold mt-0.5 ${
                          c.status === 'pending'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {c.status === 'pending'
                          ? isAr ? 'قيد الانتظار' : 'Pending'
                          : c.status === 'declined'
                            ? isAr ? 'مرفوض' : 'Declined'
                            : isAr ? 'منتهي' : 'Ended'}
                      </span>
                    </div>
                  </div>
                  {c.status === 'pending' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === `cancel:${c.id}`}
                      onClick={() => handleCancel(c)}
                      className="h-7 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 shrink-0"
                    >
                      <XCircle className="h-3 w-3 me-1" />
                      <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                    </Button>
                  )}
                </div>

                {c.invite_message && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    “{c.invite_message}”
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Camera, Check, Clock, Edit3, ExternalLink, Film, Loader2, MapPin, Plus, Share2, Trash2, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  deleteBusinessPageScheduleEvent,
  listBusinessPageScheduleEvents,
  publishBusinessPageEventToFeed,
  uploadBusinessEventMedia,
  upsertBusinessPageScheduleEvent,
} from '@/lib/phase6Service';

function toLocalDateTimeInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isEventExpired(ev, nowMs = Date.now()) {
  if (ev?.is_expired === true) return true;
  const endMs = ev?.ends_at
    ? Date.parse(ev.ends_at)
    : ev?.starts_at
      ? Date.parse(ev.starts_at) + 3 * 3600 * 1000
      : NaN;
  return Number.isFinite(endMs) && endMs <= nowMs;
}

const EMPTY_EVENT_FORM = {
  id: '',
  title: '',
  starts_at: '',
  ends_at: '',
  location_note: '',
  action_url: '',
  description: '',
  image_url: '',
  video_url: '',
  publish_to_feed: true,
};

export default function SpaceEventsSection({
  pageId,
  canManage = false,
  isAr = false,
  locale = 'en',
  onEventsLoaded,
  onEventPublishedToFeed,
}) {
  const { user } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPast, setShowPast] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_EVENT_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [publishingId, setPublishingId] = useState(null);

  const loadEvents = useCallback(async () => {
    if (!pageId) return;
    setLoading(true);
    try {
      const rows = await listBusinessPageScheduleEvents(pageId, canManage && showPast);
      setEvents(rows);
      onEventsLoaded?.(rows.filter((ev) => !isEventExpired(ev)));
    } catch {
      setEvents([]);
      onEventsLoaded?.([]);
    } finally {
      setLoading(false);
    }
  }, [pageId, canManage, showPast, onEventsLoaded]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const visibleEvents = useMemo(() => {
    const now = Date.now();
    if (canManage && showPast) return events;
    return events.filter((ev) => !isEventExpired(ev, now));
  }, [events, canManage, showPast]);

  const openCreate = () => {
    setForm(EMPTY_EVENT_FORM);
    setFormOpen(true);
  };

  const openEdit = (ev) => {
    setForm({
      id: ev.id || '',
      title: ev.title || '',
      starts_at: toLocalDateTimeInput(ev.starts_at),
      ends_at: toLocalDateTimeInput(ev.ends_at),
      location_note: ev.location_note || '',
      action_url: ev.action_url || '',
      description: ev.description || '',
      image_url: ev.image_url || '',
      video_url: ev.video_url || '',
      publish_to_feed: false,
    });
    setFormOpen(true);
  };

  const handleMediaUpload = async (e, expectedKind) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    setUploadingMedia(true);
    try {
      const uploaded = await uploadBusinessEventMedia(user.id, file);
      if (uploaded.mediaType === 'video' || expectedKind === 'video') {
        setForm((p) => ({ ...p, video_url: uploaded.publicUrl }));
        toast({ title: isAr ? 'تم رفع فيديو الفعالية بنجاح' : 'Event video uploaded' });
      } else {
        setForm((p) => ({ ...p, image_url: uploaded.publicUrl }));
        toast({ title: isAr ? 'تم رفع صورة الفعالية بنجاح' : 'Event photo uploaded' });
      }
    } catch (err) {
      toast({
        title: isAr ? 'تعذر رفع ملف الفعالية' : 'Event media upload failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.starts_at || uploadingMedia) return;
    setSaving(true);
    try {
      const savedEvent = await upsertBusinessPageScheduleEvent(pageId, {
        id: form.id || undefined,
        title: form.title.trim(),
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
        location_note: form.location_note.trim() || null,
        action_url: form.action_url.trim() || null,
        description: form.description.trim() || null,
        image_url: form.image_url || null,
        video_url: form.video_url || null,
      });
      let publishedFeed = false;
      if (!form.id && form.publish_to_feed && savedEvent?.id) {
        try {
          await publishBusinessPageEventToFeed(savedEvent.id);
          publishedFeed = true;
          onEventPublishedToFeed?.();
        } catch (feedErr) {
          toast({
            title: isAr ? 'حُفظت الفعالية لكن تعذر نشرها في الرئيسية' : 'Event saved, feed post failed',
            description: feedErr?.message,
            variant: 'destructive',
          });
        }
      }
      if (publishedFeed) {
        toast({
          title: isAr ? 'تمت إضافة الفعالية ونشرها في المنشورات والرئيسية' : 'Event added & posted to Space & Home feed',
        });
      } else {
        toast({
          title: form.id
            ? isAr ? 'تم تحديث الفعالية' : 'Event updated'
            : isAr ? 'تمت إضافة الفعالية' : 'Event added',
        });
      }
      setFormOpen(false);
      setForm(EMPTY_EVENT_FORM);
      await loadEvents();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ الفعالية' : 'Could not save event',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToFeed = async (ev) => {
    if (!ev?.id || publishingId) return;
    setPublishingId(ev.id);
    try {
      await publishBusinessPageEventToFeed(ev.id);
      toast({
        title: isAr ? 'تم نشر الفعالية في صفحة المنشورات والرئيسية' : 'Event published to Space & Home feed',
      });
      await loadEvents();
      onEventPublishedToFeed?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر نشر الفعالية' : 'Publish to feed failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setPublishingId(null);
    }
  };

  const handleDelete = async (eventId) => {
    if (!eventId || busyId) return;
    setBusyId(eventId);
    try {
      await deleteBusinessPageScheduleEvent(eventId);
      toast({ title: isAr ? 'تم حذف الفعالية' : 'Event removed' });
      await loadEvents();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حذف الفعالية' : 'Delete failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const fmtDate = (iso) => {
    try {
      return new Intl.DateTimeFormat(locale || (isAr ? 'ar' : 'en'), {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-amber-500" />
            <span>{isAr ? 'الفعاليات والعروض القادمة' : 'Upcoming Events & Nights'}</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-white/55">
            {isAr
              ? 'تختفي المواعيد المنتهية تلقائياً عن الزوار للحفاظ على حداثة الصفحة.'
              : 'Past events hide automatically once their date & time expire.'}
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPast((v) => !v)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                showPast
                  ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-white/70'
              }`}
            >
              {showPast ? (isAr ? 'إخفاء المنتهية' : 'Hide Past') : isAr ? 'عرض المنتهية' : 'Show Past'}
            </button>
            <Button
              type="button"
              size="sm"
              onClick={openCreate}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5 me-1" />
              {isAr ? 'إضافة فعالية' : 'Add Event'}
            </Button>
          </div>
        )}
      </div>

      {canManage && formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-amber-300/70 bg-amber-50/40 p-3.5 space-y-2.5 text-xs dark:border-amber-400/30 dark:bg-amber-950/15"
        >
          <div className="font-bold text-slate-900 dark:text-white">
            {form.id ? (isAr ? 'تعديل الفعالية' : 'Edit Event') : isAr ? 'فعالية جديدة' : 'New Event'}
          </div>
          <Input
            required
            maxLength={120}
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder={isAr ? 'عنوان الفعالية (مثال: أمسية موسيقى حية)...' : 'Event title (e.g. Live Acoustic Night)...'}
            className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-white/80">
                {isAr ? 'موعد البداية *' : 'Starts At *'}
              </span>
              <input
                type="datetime-local"
                required
                value={form.starts_at}
                onChange={(e) => setForm((p) => ({ ...p, starts_at: e.target.value }))}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-white/80">
                {isAr ? 'موعد الانتهاء (اختياري)' : 'Ends At (Optional)'}
              </span>
              <input
                type="datetime-local"
                value={form.ends_at}
                onChange={(e) => setForm((p) => ({ ...p, ends_at: e.target.value }))}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              value={form.location_note}
              onChange={(e) => setForm((p) => ({ ...p, location_note: e.target.value }))}
              placeholder={isAr ? 'المكان أو القاعة (اختياري)' : 'Hall / Terrace / Note (optional)'}
              className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
            />
            <Input
              value={form.action_url}
              onChange={(e) => setForm((p) => ({ ...p, action_url: e.target.value }))}
              dir="ltr"
              placeholder={isAr ? 'رابط الحجز أو التذاكر (اختياري)' : 'Booking / RSVP URL (optional)'}
              className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
            />
          </div>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder={isAr ? 'تفاصيل الفعالية...' : 'Event details...'}
            className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
          />

          {/* Event Photo & Video Upload */}
          <div className="rounded-xl border border-slate-200/90 bg-white/85 p-3 space-y-2.5 dark:border-white/10 dark:bg-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800 dark:text-white">
                {isAr ? 'صورة أو فيديو للفعالية (اختياري)' : 'Event Photo or Video (Optional)'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-amber-400/70 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
                  {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'رفع صورة' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingMedia}
                    onChange={(e) => handleMediaUpload(e, 'image')}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-sky-400/70 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200">
                  {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'رفع فيديو' : 'Upload Video'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    disabled={uploadingMedia}
                    onChange={(e) => handleMediaUpload(e, 'video')}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {(form.image_url || form.video_url) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {form.image_url && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/15">
                    <img src={form.image_url} alt="" className="w-full h-32 object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, image_url: '' }))}
                      aria-label={isAr ? 'إزالة الصورة' : 'Remove photo'}
                      className="absolute top-1.5 end-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-rose-600 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {form.video_url && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-black dark:border-white/15">
                    <video
                      src={form.video_url}
                      poster={form.image_url || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-32 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, video_url: '' }))}
                      aria-label={isAr ? 'إزالة الفيديو' : 'Remove video'}
                      className="absolute top-1.5 end-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-rose-600 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {!form.id && (
            <label className="flex items-center gap-2 rounded-xl border border-amber-300/70 bg-white/85 px-3 py-2 cursor-pointer dark:border-amber-500/30 dark:bg-black/25">
              <input
                type="checkbox"
                checked={Boolean(form.publish_to_feed)}
                onChange={(e) => setForm((p) => ({ ...p, publish_to_feed: e.target.checked }))}
                className="h-4 w-4 accent-amber-500 shrink-0"
              />
              <span className="font-semibold text-slate-800 dark:text-white">
                {isAr
                  ? 'نشر الفعالية أيضاً كمنشور في صفحة المنشورات والرئيسية'
                  : 'Also publish event as a post in Space Feed & Home Feed'}
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" size="sm" disabled={saving || uploadingMedia} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
              {form.id ? (isAr ? 'حفظ' : 'Save') : isAr ? 'نشر الفعالية' : 'Publish Event'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        </div>
      ) : visibleEvents.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
          {isAr ? 'لا توجد فعاليات قادمة حالياً.' : 'No upcoming events scheduled right now.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleEvents.map((ev) => {
            const expired = isEventExpired(ev);
            const href = ev.action_url
              ? /^https?:\/\//i.test(ev.action_url)
                ? ev.action_url
                : `https://${ev.action_url}`
              : null;
            return (
              <article
                key={ev.id}
                className={`rounded-2xl border p-3.5 space-y-2.5 transition ${
                  expired
                    ? 'border-slate-200/70 bg-slate-100/70 opacity-75 dark:border-white/10 dark:bg-white/[0.02]'
                    : 'border-amber-200/80 bg-gradient-to-br from-amber-50/50 via-white to-orange-50/40 dark:border-amber-500/25 dark:bg-gradient-to-br dark:from-amber-950/20 dark:via-[#141724] dark:to-slate-900'
                }`}
              >
                {ev.video_url ? (
                  <div className="rounded-xl overflow-hidden bg-black border border-slate-200/70 dark:border-white/10">
                    <video
                      src={ev.video_url}
                      poster={ev.image_url || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-56 object-cover"
                    />
                  </div>
                ) : ev.image_url ? (
                  <div className="rounded-xl overflow-hidden border border-slate-200/70 dark:border-white/10">
                    <img
                      src={ev.image_url}
                      alt={ev.title}
                      loading="lazy"
                      className="w-full h-44 object-cover"
                    />
                  </div>
                ) : null}

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{ev.title}</h4>
                      {expired && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/15 dark:text-white/75">
                          {isAr ? 'منتهية' : 'Expired'}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{fmtDate(ev.starts_at)}</span>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        aria-label={isAr ? 'تعديل الفعالية' : 'Edit event'}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200/70 dark:text-white/70 dark:hover:bg-white/10"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() => handleDelete(ev.id)}
                        aria-label={isAr ? 'حذف الفعالية' : 'Delete event'}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {ev.location_note && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-white/70">
                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span>{ev.location_note}</span>
                  </div>
                )}
                {ev.description && (
                  <p className="text-xs text-slate-600 dark:text-white/75 leading-relaxed">{ev.description}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 transition"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{isAr ? 'التفاصيل والحجز' : 'RSVP / Details'}</span>
                    </a>
                  )}

                  {canManage && !expired && (
                    ev.published_post_id ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/80 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <Check className="w-3 h-3" />
                          <span>{isAr ? 'منشورة في الرئيسية والمنشورات' : 'Posted to Feed'}</span>
                        </span>
                        <button
                          type="button"
                          disabled={publishingId === ev.id}
                          onClick={() => handlePublishToFeed(ev)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/75"
                        >
                          {publishingId === ev.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Share2 className="w-3 h-3" />
                          )}
                          <span>{isAr ? 'إعادة نشر' : 'Repost'}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={publishingId === ev.id}
                        onClick={() => handlePublishToFeed(ev)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 transition dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                      >
                        {publishingId === ev.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Share2 className="w-3 h-3" />
                        )}
                        <span>{isAr ? 'نشر في المنشورات والرئيسية' : 'Post to Space & Home'}</span>
                      </button>
                    )
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

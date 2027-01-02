import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Film,
  Gift,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Plus,
  Radio,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { getAllCountries } from '@/lib/countries';
import {
  EVENT_CATEGORIES,
  EVENT_DURATION_OPTIONS,
  EVENT_FORMATS,
  EVENT_LANGUAGES,
  EVENT_TEMPLATES,
  computeEventTotalCoins,
} from '@/lib/creatorEventsTemplates';
import {
  adminCreateOfficialEvent,
  submitCreatorEvent,
  uploadCreatorEventArtwork,
} from '@/lib/creatorEventsService';
import EventArtworkSurface from './EventArtworkSurface';

function defaultStartLocal(hoursAhead = 2) {
  const d = new Date(Date.now() + hoursAhead * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function emptyStripCard(idx = 1) {
  return {
    id: crypto.randomUUID(),
    title: '',
    subtitle: '',
    badge: idx === 1 ? 'Night 1' : `Night ${idx}`,
    image_url: '',
    show_text_overlay: true,
  };
}

export default function CreateCreatorEventModal({
  open,
  onOpenChange,
  isAr = false,
  settings = null,
  coinBalance = 0,
  availablePasses = [],
  myRooms = [],
  myPosts = [],
  officialMode = false,
  initialPassId = '',
  onSuccess,
}) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef(null);
  const guestInputRef = useRef(null);
  const [countries, setCountries] = useState([]);

  useEffect(() => {
    let alive = true;
    getAllCountries()
      .then((list) => {
        if (alive && Array.isArray(list)) setCountries(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const safePasses = Array.isArray(availablePasses) ? availablePasses : [];
  const safeRooms = Array.isArray(myRooms) ? myRooms : [];
  const safePosts = Array.isArray(myPosts) ? myPosts : [];

  const [selectedPassId, setSelectedPassId] = useState(initialPassId || '');
  const [displayFormat, setDisplayFormat] = useState('card');
  const [durationDays, setDurationDays] = useState(3);
  const [eventCategory, setEventCategory] = useState('voice_room');
  const [designMode, setDesignMode] = useState('template');
  const [templateId, setTemplateId] = useState('neon_stage');
  const [showTextOverlay, setShowTextOverlay] = useState(true);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestAvatarUrl, setGuestAvatarUrl] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAtLocal, setStartsAtLocal] = useState(() => defaultStartLocal(3));
  const [eventLanguage, setEventLanguage] = useState(isAr ? 'ar' : 'en');
  const [regionCountry, setRegionCountry] = useState('');
  const [targetType, setTargetType] = useState('voice_room');
  const [targetRoomId, setTargetRoomId] = useState('');
  const [targetPostId, setTargetPostId] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [stripCards, setStripCards] = useState(() => [emptyStripCard(1), emptyStripCard(2)]);

  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingGuest, setUploadingGuest] = useState(false);
  const [uploadingCardIdx, setUploadingCardIdx] = useState(-1);
  const [submitting, setSubmitting] = useState(false);

  const activePass = useMemo(
    () => (!officialMode ? availablePasses.find((p) => p.id === selectedPassId) || null : null),
    [officialMode, availablePasses, selectedPassId]
  );

  useEffect(() => {
    if (!open) return;
    if (initialPassId && !officialMode) {
      setSelectedPassId(initialPassId);
    }
    if (officialMode) {
      setDisplayFormat('hero_banner');
      setDurationDays(7);
      setTargetType('live_stream');
    }
  }, [open, initialPassId, officialMode]);

  useEffect(() => {
    if (activePass) {
      setDisplayFormat(activePass.display_format);
      setDurationDays(Number(activePass.duration_days || 3));
    }
  }, [activePass]);

  useEffect(() => {
    if (eventCategory === 'voice_room') {
      setTargetType(myRooms.length > 0 ? 'voice_room' : 'profile');
    } else if (eventCategory === 'live_stream') {
      setTargetType('live_stream');
    } else if (eventCategory === 'video_episode') {
      setTargetType(myPosts.length > 0 ? 'post' : 'external_url');
    }
  }, [eventCategory, myRooms.length, myPosts.length]);

  const effectiveFormat = activePass ? activePass.display_format : displayFormat;
  const effectiveDuration = activePass ? Number(activePass.duration_days || 3) : durationDays;
  const totalCoins = officialMode || activePass
    ? 0
    : computeEventTotalCoins(effectiveFormat, effectiveDuration, settings);
  const insufficientCoins = !officialMode && !activePass && totalCoins > Number(coinBalance || 0);

  const previewEvent = useMemo(
    () => ({
      title: title.trim() || (isAr ? 'ليلة السهر مع النجوم' : 'Late Night Live Spotlight'),
      subtitle: subtitle.trim() || (isAr ? 'دردشة، مسابقات وهدايا مباشرة' : 'Music, live talks & interactive gifts'),
      event_category: eventCategory,
      display_format: effectiveFormat,
      design_mode: designMode,
      template_id: templateId,
      show_text_overlay: showTextOverlay,
      cover_image_url: coverImageUrl,
      guest_name: guestName.trim(),
      guest_avatar_url: guestAvatarUrl,
      starts_at: startsAtLocal ? new Date(startsAtLocal).toISOString() : new Date(Date.now() + 3600000).toISOString(),
      status: 'approved',
      creator: {
        name: profile?.name || user?.user_metadata?.name || (isAr ? 'أنت' : 'You'),
        avatar_url: profile?.avatar_url || '/default-avatar.svg',
      },
    }),
    [title, subtitle, eventCategory, effectiveFormat, designMode, templateId, showTextOverlay, coverImageUrl, guestName, guestAvatarUrl, startsAtLocal, isAr, profile, user]
  );

  const handleUploadCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    setUploadingCover(true);
    try {
      const res = await uploadCreatorEventArtwork(user.id, file);
      setCoverImageUrl(res.publicUrl);
      toast({ title: isAr ? 'تم رفع التصميم بنجاح' : 'Artwork uploaded' });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذّر رفع الصورة' : 'Upload failed',
        description: err.message,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadGuest = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    setUploadingGuest(true);
    try {
      const res = await uploadCreatorEventArtwork(user.id, file);
      setGuestAvatarUrl(res.publicUrl);
    } catch (err) {
      toast({ variant: 'destructive', title: isAr ? 'تعذّر رفع صورة الضيف' : 'Guest photo upload failed', description: err.message });
    } finally {
      setUploadingGuest(false);
    }
  };

  const handleUploadStripCardImage = async (idx, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    setUploadingCardIdx(idx);
    try {
      const res = await uploadCreatorEventArtwork(user.id, file);
      setStripCards((prev) => prev.map((c, i) => (i === idx ? { ...c, image_url: res.publicUrl } : c)));
    } catch (err) {
      toast({ variant: 'destructive', title: isAr ? 'تعذّر رفع صورة الكارت' : 'Card upload failed', description: err.message });
    } finally {
      setUploadingCardIdx(-1);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (title.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل عنواناً للفعالية' : 'Enter an event title',
      });
      return;
    }
    if (designMode === 'custom_upload' && !coverImageUrl) {
      toast({
        variant: 'destructive',
        title: isAr ? 'ارفع صورة التصميم أولاً' : 'Please upload your artwork first',
      });
      return;
    }
    const parsedStart = new Date(startsAtLocal);
    if (Number.isNaN(parsedStart.getTime())) {
      toast({
        variant: 'destructive',
        title: isAr ? 'اختر موعداً صحيحاً' : 'Choose a valid date and time',
      });
      return;
    }
    if (effectiveFormat === 'card_strip') {
      const cleaned = stripCards.filter((c) => c.title.trim() || c.image_url);
      if (cleaned.length < 2) {
        toast({
          variant: 'destructive',
          title: isAr ? 'أضف كارتين على الأقل لشريط الكروت' : 'Add at least 2 cards for a Card Strip',
        });
        return;
      }
    }
    if (insufficientCoins) {
      toast({
        variant: 'destructive',
        title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient Coins balance',
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        display_format: effectiveFormat,
        event_category: eventCategory,
        design_mode: designMode,
        template_id: templateId,
        show_text_overlay: designMode === 'custom_upload' ? showTextOverlay : true,
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        description: description.trim() || null,
        cover_image_url: coverImageUrl || null,
        guest_name: guestName.trim() || null,
        guest_avatar_url: guestAvatarUrl || null,
        strip_cards:
          effectiveFormat === 'card_strip'
            ? stripCards
                .filter((c) => c.title.trim() || c.image_url)
                .slice(0, 6)
                .map((c) => ({
                  id: c.id,
                  title: c.title.trim() || title.trim(),
                  subtitle: c.subtitle.trim(),
                  badge: c.badge.trim(),
                  image_url: c.image_url || '',
                  show_text_overlay: c.show_text_overlay !== false,
                }))
            : [],
        starts_at: parsedStart.toISOString(),
        duration_days: effectiveDuration,
        target_type: targetType,
        target_room_id: targetType === 'voice_room' ? targetRoomId || null : null,
        target_post_id: targetType === 'post' && targetPostId ? Number(targetPostId) : null,
        target_url: targetType === 'external_url' ? targetUrl.trim() || null : null,
        event_language: eventLanguage,
        region_country: regionCountry || null,
        gift_pass_id: activePass ? activePass.id : null,
      };

      if (officialMode) {
        await adminCreateOfficialEvent(payload);
        toast({
          title: isAr ? 'تم نشر الفعالية الرسمية فوراً' : 'Official event published',
        });
      } else {
        await submitCreatorEvent(payload);
        toast({
          title: isAr ? 'تم إرسال الفعالية للمراجعة!' : 'Event submitted for review!',
          description: isAr
            ? 'سيتم نشرها على صفحة الفعاليات فور اعتمادها من الإدارة أو الإدارة الإقليمية.'
            : 'It will appear on the Events Hub once approved by HQ or your Regional Division.',
        });
      }

      setTitle('');
      setSubtitle('');
      setDescription('');
      setCoverImageUrl('');
      setGuestName('');
      setGuestAvatarUrl('');
      setSelectedPassId('');
      setStripCards([emptyStripCard(1), emptyStripCard(2)]);
      onOpenChange(false);
      onSuccess?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذّر إرسال الفعالية' : 'Could not submit event',
        description: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!submitting) onOpenChange(o); }}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-4xl max-h-[92dvh] overflow-y-auto p-4 sm:p-6 dark:bg-slate-900 dark:border-slate-800"
      >
        <DialogHeader className="text-start">
          <DialogTitle className="flex items-center gap-2 text-lg font-extrabold">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <span>
              {officialMode
                ? isAr
                  ? 'نشر فعالية رسمية من الإدارة'
                  : 'Publish Official FAMO Event'
                : isAr
                  ? 'استوديو إنشاء الفعالية'
                  : 'Creator Event Studio'}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            {officialMode
              ? isAr
                ? 'تُنشر الفعالية الرسمية مباشرةً في صفحة الفعاليات بدون رسوم.'
                : 'Official events publish immediately onto the Events Hub with no Coin charge.'
              : isAr
                ? 'صمّم عرضك بقوالب فامو الجاهزة أو ارفع تصميمك الخاص مع معاينة فورية.'
                : 'Design with studio templates or upload custom artwork with live preview.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-2 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left / Top: Live Preview */}
          <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-0 lg:self-start">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/70">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>{isAr ? 'المعاينة الحيّة' : 'Live Preview'}</span>
                <span className="uppercase">{effectiveFormat.replace('_', ' ')}</span>
              </div>
              <EventArtworkSurface
                event={previewEvent}
                variant={effectiveFormat === 'hero_banner' ? 'hero' : 'card'}
                isAr={isAr}
                className={effectiveFormat === 'hero_banner' ? '!aspect-[16/9]' : ''}
              />
            </div>

            {!officialMode && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    {isAr ? 'إجمالي التكلفة' : 'Total Cost'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-extrabold text-amber-700 dark:text-amber-300" dir="ltr">
                    {activePass ? (
                      <>
                        <Gift className="w-3.5 h-3.5" />
                        <span>{isAr ? '0 عملة (مكافأة)' : '0 Coins (Pass)'}</span>
                      </>
                    ) : (
                      <>
                        <Coins className="w-3.5 h-3.5" />
                        <span>{totalCoins.toLocaleString()} Coins</span>
                      </>
                    )}
                  </span>
                </div>
                {!activePass && (
                  <div className="mt-1 flex items-center justify-between text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    <span>{isAr ? 'رصيد محفظتك' : 'Your wallet balance'}</span>
                    <span className={insufficientCoins ? 'font-bold text-rose-600' : 'font-semibold'} dir="ltr">
                      {Number(coinBalance || 0).toLocaleString()} Coins
                    </span>
                  </div>
                )}
              </div>
            )}

            {!officialMode && (
              <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] leading-relaxed text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                <span>
                  {isAr
                    ? 'تتم مراجعة جميع الفعاليات بواسطة الإدارة أو الإدارة الإقليمية قبل النشر. تُرد العملات تلقائياً في حال عدم الموافقة.'
                    : 'All events are reviewed by HQ Admin or your Regional Division before publishing. Held Coins are automatically refunded if rejected.'}
                </span>
              </div>
            )}
          </div>

          {/* Right: Builder Form */}
          <div className="lg:col-span-7 space-y-4">
            {/* Private Gift Pass Selector (Recipient studio only!) */}
            {!officialMode && availablePasses.length > 0 && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                  <Gift className="w-4 h-4" />
                  <span>
                    {isAr
                      ? `لديك ${availablePasses.length} قسيمة فعالية مهداة!`
                      : `You have ${availablePasses.length} complimentary event pass(es)!`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPassId('')}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                      !selectedPassId
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isAr ? 'الدفع بالعملات' : 'Pay with Coins'}
                  </button>
                  {safePasses.map((pass) => (
                    <button
                      key={pass.id}
                      type="button"
                      onClick={() => setSelectedPassId(pass.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        selectedPassId === pass.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-emerald-800 border-emerald-300 dark:bg-slate-900 dark:text-emerald-200 dark:border-emerald-700'
                      }`}
                    >
                      <Check className={`w-3 h-3 ${selectedPassId === pass.id ? 'opacity-100' : 'opacity-30'}`} />
                      <span>
                        {pass.display_format.replace('_', ' ')} · {pass.duration_days}d
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Placement Format */}
            <div className="space-y-2">
              <Label className="text-xs font-bold">
                {isAr ? '1. صيغة العرض' : '1. Placement Format'}
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {EVENT_FORMATS.map((fmt) => {
                  const rate =
                    fmt.id === 'hero_banner'
                      ? Number(settings?.hero_banner_daily_coins ?? fmt.defaultDailyCoins)
                      : fmt.id === 'card_strip'
                        ? Number(settings?.card_strip_daily_coins ?? fmt.defaultDailyCoins)
                        : Number(settings?.card_daily_coins ?? fmt.defaultDailyCoins);
                  const active = effectiveFormat === fmt.id;
                  const lockedByPass = Boolean(activePass && activePass.display_format !== fmt.id);
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={lockedByPass}
                      onClick={() => setDisplayFormat(fmt.id)}
                      className={`rounded-xl border p-2.5 text-start transition-all ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300 dark:bg-indigo-950/40 dark:ring-indigo-700'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                      } ${lockedByPass ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <div className="text-xs font-extrabold">{isAr ? fmt.labelAr : fmt.labelEn}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">{fmt.ratio}</div>
                      {!officialMode && !activePass && (
                        <div className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400" dir="ltr">
                          {rate.toLocaleString()} / day
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Duration */}
            {!activePass && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">{isAr ? 'مدة العرض' : 'Display Duration'}</Label>
                <div className="flex flex-wrap gap-2">
                  {EVENT_DURATION_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDurationDays(d)}
                      className={`rounded-full border px-3.5 py-1 text-xs font-bold ${
                        durationDays === d
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {d} {d === 1 ? (isAr ? 'يوم' : 'day') : isAr ? 'أيام' : 'days'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Category */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">{isAr ? '2. نوع الفعالية' : '2. Event Type'}</Label>
              <div className="flex flex-wrap gap-2">
                {EVENT_CATEGORIES.map((c) => {
                  const Icon = c.id === 'live_stream' ? Radio : c.id === 'video_episode' ? Film : Mic;
                  const active = eventCategory === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setEventCategory(c.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all ${
                        active ? c.chipActive : c.chipIdle
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{isAr ? c.labelAr : c.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Design Mode: Built-in Templates vs Custom Artwork Upload */}
            <div className="space-y-2.5">
              <Label className="text-xs font-bold">{isAr ? '3. التصميم' : '3. Design Style'}</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDesignMode('template')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                    designMode === 'template'
                      ? 'border-fuchsia-600 bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950/40 dark:text-fuchsia-200'
                      : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isAr ? 'قوالب فامو الجاهزة' : 'Ready Templates'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesignMode('custom_upload')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                    designMode === 'custom_upload'
                      ? 'border-fuchsia-600 bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950/40 dark:text-fuchsia-200'
                      : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isAr ? 'رفع تصميم جاهز' : 'Upload Artwork'}</span>
                </button>
              </div>

              {designMode === 'template' ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {EVENT_TEMPLATES.map((tpl) => {
                    const active = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setTemplateId(tpl.id)}
                        className={`rounded-xl border p-2 text-start transition-all ${
                          active
                            ? 'border-slate-900 ring-2 ring-amber-400 dark:border-white'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div
                          className="mb-1.5 h-9 w-full rounded-lg shadow-inner"
                          style={{ background: tpl.previewSwatch }}
                        />
                        <div className="text-[11px] font-bold truncate">
                          {isAr ? tpl.labelAr : tpl.labelEn}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 space-y-2.5 dark:border-slate-700 dark:bg-slate-950/50">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    hidden
                    onChange={handleUploadCover}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {effectiveFormat === 'hero_banner'
                        ? isAr
                          ? 'المقاس المقترح: 16:9 (JPG/PNG/WebP حتى 8MB)'
                          : 'Recommended ratio: 16:9 (JPG/PNG/WebP up to 8 MB)'
                        : isAr
                          ? 'المقاس المقترح: 4:5 أو 1:1 (JPG/PNG/WebP حتى 8MB)'
                          : 'Recommended ratio: 4:5 or 1:1 (JPG/PNG/WebP up to 8 MB)'}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingCover}
                      onClick={() => fileInputRef.current?.click()}
                      className="gap-1.5 text-xs"
                    >
                      {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      <span>{coverImageUrl ? (isAr ? 'تغيير الصورة' : 'Change Artwork') : isAr ? 'اختيار صورة' : 'Choose Image'}</span>
                    </Button>
                  </div>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showTextOverlay}
                      onChange={(e) => setShowTextOverlay(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      {isAr
                        ? 'إظهار عنوان الفعالية فوق الصورة (أوقفه إذا كان تصميمك يحتوي على نص)'
                        : 'Show title text overlay over artwork (turn off if your image already has text)'}
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Title, Subtitle, Description */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'عنوان الفعالية *' : 'Event Title *'}</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder={isAr ? 'مثال: سهرة الطرب مع الأصدقاء' : 'e.g., Acoustic Live Night'}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'سطر تشويقي مختصر' : 'Short Tagline'}</Label>
                <Input
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  maxLength={140}
                  placeholder={isAr ? 'جوائز، ضيوف وأسئلة مباشرة' : 'Special guests, Q&A & gifts'}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">{isAr ? 'وصف الفعالية (اختياري)' : 'Description (optional)'}</Label>
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                placeholder={isAr ? 'اكتب تفاصيل ما ينتظر الحضور...' : 'Share what attendees can expect...'}
              />
            </div>

            {/* Optional Guest */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'اسم الضيف (اختياري)' : 'Featured Guest (optional)'}</Label>
                <Input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  maxLength={60}
                  placeholder={isAr ? 'اسم الضيف أو المذيع المشارك' : 'Co-host or guest name'}
                />
              </div>
              <div>
                <input
                  ref={guestInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleUploadGuest}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingGuest}
                  onClick={() => guestInputRef.current?.click()}
                  className="w-full gap-1.5 text-xs"
                >
                  {uploadingGuest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>
                    {guestAvatarUrl
                      ? isAr ? 'تم رفع صورة الضيف' : 'Guest photo attached'
                      : isAr ? 'صورة الضيف (اختياري)' : 'Guest Photo (optional)'}
                  </span>
                </Button>
              </div>
            </div>

            {/* Card Strip Multi-card Editor */}
            {effectiveFormat === 'card_strip' && (
              <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/25">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    <Layers className="w-4 h-4" />
                    <span>{isAr ? 'كروت الشريط التفاعلي (2–6 كروت)' : 'Card Strip Items (2–6 cards)'}</span>
                  </Label>
                  {stripCards.length < 6 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setStripCards((p) => [...p, emptyStripCard(p.length + 1)])}
                      className="h-7 text-[11px] gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isAr ? 'إضافة كارت' : 'Add Card'}</span>
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  {stripCards.map((card, idx) => (
                    <div
                      key={card.id}
                      className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2 sm:grid-cols-12 items-center dark:border-slate-800 dark:bg-slate-900"
                    >
                      <Input
                        className="sm:col-span-4 h-8 text-xs"
                        placeholder={isAr ? `عنوان الكارت ${idx + 1}` : `Card ${idx + 1} title`}
                        value={card.title}
                        onChange={(e) =>
                          setStripCards((p) =>
                            p.map((c, i) => (i === idx ? { ...c, title: e.target.value } : c))
                          )
                        }
                      />
                      <Input
                        className="sm:col-span-3 h-8 text-xs"
                        placeholder={isAr ? 'شارة قصيرة' : 'Short badge'}
                        value={card.badge}
                        onChange={(e) =>
                          setStripCards((p) =>
                            p.map((c, i) => (i === idx ? { ...c, badge: e.target.value } : c))
                          )
                        }
                      />
                      <label className="sm:col-span-4 flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          hidden
                          onChange={(e) => handleUploadStripCardImage(idx, e)}
                        />
                        {uploadingCardIdx === idx ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3 h-3" />
                        )}
                        <span className="truncate">
                          {card.image_url ? (isAr ? 'صورة مرفقة' : 'Image ready') : isAr ? 'صورة (اختياري)' : 'Image (opt)'}
                        </span>
                      </label>
                      <div className="sm:col-span-1 flex justify-end">
                        {stripCards.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setStripCards((p) => p.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            aria-label="Remove card"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Schedule, Language & Country (Routing!) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="flex items-center gap-1 text-xs font-bold">
                  <Clock className="w-3 h-3" />
                  <span>{isAr ? 'موعد البدء *' : 'Start Date & Time *'}</span>
                </Label>
                <Input
                  type="datetime-local"
                  value={startsAtLocal}
                  onChange={(e) => setStartsAtLocal(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-1 text-xs font-bold">
                  <Globe className="w-3 h-3" />
                  <span>{isAr ? 'لغة الفعالية' : 'Event Language'}</span>
                </Label>
                <select
                  value={eventLanguage}
                  onChange={(e) => setEventLanguage(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {EVENT_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'الدولة / المنطقة' : 'Country / Region'}</Label>
                <select
                  value={regionCountry}
                  onChange={(e) => setRegionCountry(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">{isAr ? 'عالمي / تلقائي' : 'Global / Auto'}</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {isAr && c.nameAr ? c.nameAr : c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Destination */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs font-bold">{isAr ? 'وجهة الضغط على الفعالية' : 'Click Destination'}</Label>
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="voice_room">{isAr ? 'غرفة صوتية' : 'Voice Room'}</option>
                  <option value="live_stream">{isAr ? 'صفحة البث المباشر' : 'Live Broadcast'}</option>
                  <option value="post">{isAr ? 'منشور / فيديو من حسابي' : 'My Post / Video'}</option>
                  <option value="external_url">{isAr ? 'رابط مباشر' : 'Direct URL'}</option>
                  <option value="profile">{isAr ? 'ملفي الشخصي' : 'My Profile'}</option>
                </select>
              </div>

              {targetType === 'voice_room' && myRooms.length > 0 && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold">{isAr ? 'اختر غرفتك' : 'Select Your Room'}</Label>
                  <select
                    value={targetRoomId}
                    onChange={(e) => setTargetRoomId(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">{isAr ? '-- اختر غرفة --' : '-- Choose room --'}</option>
                    {safeRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} {r.public_room_id ? `(#${r.public_room_id})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetType === 'post' && myPosts.length > 0 && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold">{isAr ? 'اختر الحلقة / المنشور' : 'Select Post / Episode'}</Label>
                  <select
                    value={targetPostId}
                    onChange={(e) => setTargetPostId(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">{isAr ? '-- اختر منشوراً --' : '-- Choose post --'}</option>
                    {safePosts.map((po) => (
                      <option key={po.id} value={po.id}>
                        #{po.id} {po.caption ? `- ${po.caption}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetType === 'external_url' && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold">{isAr ? 'الرابط' : 'Target URL'}</Label>
                  <Input
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://..."
                    dir="ltr"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={submitting || uploadingCover || insufficientCoins}
                className="rounded-full bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-amber-500 text-white font-extrabold px-5 gap-1.5"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {officialMode
                    ? isAr
                      ? 'نشر الفعالية الرسمية'
                      : 'Publish Official Event'
                    : activePass
                      ? isAr
                        ? 'إرسال للمراجعة (قسيمة مجانية)'
                        : 'Submit for Review (Free Pass)'
                      : isAr
                        ? `إرسال للمراجعة (${totalCoins.toLocaleString()} عملة)`
                        : `Submit for Review (${totalCoins.toLocaleString()} Coins)`}
                </span>
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

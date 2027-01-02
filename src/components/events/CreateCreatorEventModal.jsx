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
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useModalBackClose from '@/hooks/useModalBackClose';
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
  EVENT_ACCENT_COLORS,
  EVENT_CATEGORIES,
  EVENT_DURATION_OPTIONS,
  EVENT_FONT_OPTIONS,
  EVENT_FORMATS,
  EVENT_LANGUAGES,
  EVENT_LAYOUT_PRESETS,
  EVENT_TEMPLATES,
  EVENT_TEXT_COLORS,
  EVENT_TEXT_POSITIONS,
  EVENT_TITLE_SIZES,
  computeEventTotalCoins,
} from '@/lib/creatorEventsTemplates';
import {
  adminCreateOfficialEvent,
  generateAiEventBackground,
  generateAiEventDesign,
  submitCreatorEvent,
  uploadCreatorEventArtwork,
} from '@/lib/creatorEventsService';
import EventArtworkSurface from './EventArtworkSurface';

function toLocalInput(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultStartLocal(hoursAhead = 2) {
  return toLocalInput(Date.now() + hoursAhead * 3600 * 1000);
}

function defaultEndLocal(hoursAhead = 4) {
  return toLocalInput(Date.now() + hoursAhead * 3600 * 1000);
}

function emptyStripCard(idx = 1) {
  return {
    id: crypto.randomUUID(),
    title: '',
    subtitle: '',
    badge: idx === 1 ? 'Night 1' : `Night ${idx}`,
    image_url: '',
    ends_at: '',
    show_text_overlay: true,
  };
}

export default function CreateCreatorEventModal({
  open,
  onOpenChange,
  isAr = false,
  settings = null,
  creatorProfile = null,
  coinBalance = 0,
  availablePasses = [],
  myRooms = [],
  myPosts = [],
  officialMode = false,
  initialPassId = '',
  onSuccess,
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef(null);
  const guestInputRef = useRef(null);
  const variantSeedRef = useRef(0);
  const [countries, setCountries] = useState([]);

  useModalBackClose(open, () => { if (!submitting) onOpenChange(false); }, 'event-studio');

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
  const [durationDays, setDurationDays] = useState(1);
  const [eventCategory, setEventCategory] = useState('voice_room');
  const [designMode, setDesignMode] = useState('template');
  const [templateId, setTemplateId] = useState('neon_stage');
  const [aiDesignConfig, setAiDesignConfig] = useState({
    layout_preset: 'spotlight_split',
    font_family: 'Cairo',
    title_size: 'lg',
    text_color: '#ffffff',
    accent_color: '#38bdf8',
    headline_align: 'start',
    text_position: 'center',
    visual_style: 'glow_waves',
  });
  const [showTextOverlay, setShowTextOverlay] = useState(true);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestAvatarUrl, setGuestAvatarUrl] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAtLocal, setStartsAtLocal] = useState(() => defaultStartLocal(2));
  const [endsAtLocal, setEndsAtLocal] = useState(() => defaultEndLocal(4));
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
  const [generatingAi, setGeneratingAi] = useState(false);
  const [generatingBg, setGeneratingBg] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activePass = useMemo(
    () => (!officialMode ? safePasses.find((p) => p.id === selectedPassId) || null : null),
    [officialMode, safePasses, selectedPassId]
  );

  useEffect(() => {
    if (!open) return;
    if (initialPassId && !officialMode) {
      setSelectedPassId(initialPassId);
    }
    if (officialMode) {
      setDisplayFormat('hero_banner');
      setDurationDays(1);
      setTargetType('live_stream');
    }
  }, [open, initialPassId, officialMode]);

  useEffect(() => {
    if (activePass) {
      setDisplayFormat(activePass.display_format);
      setDurationDays(Number(activePass.duration_days || 1));
    }
  }, [activePass]);

  // Enforce Voice Room destination & auto-select first available room
  useEffect(() => {
    if (eventCategory === 'voice_room') {
      setTargetType('voice_room');
      if (!targetRoomId && safeRooms.length > 0) {
        setTargetRoomId(safeRooms[0].id);
      }
    } else if (eventCategory === 'live_stream') {
      setTargetType('live_stream');
    } else if (eventCategory === 'video_episode') {
      setTargetType(safePosts.length > 0 ? 'post' : 'external_url');
    }
  }, [eventCategory, safeRooms, safePosts.length, targetRoomId]);

  // Keep end time strictly after start time
  useEffect(() => {
    const startMs = Date.parse(startsAtLocal);
    const endMs = Date.parse(endsAtLocal);
    if (Number.isFinite(startMs) && (!Number.isFinite(endMs) || endMs <= startMs)) {
      setEndsAtLocal(toLocalInput(startMs + 2 * 3600 * 1000));
    }
  }, [startsAtLocal, endsAtLocal]);

  const effectiveFormat = activePass ? activePass.display_format : displayFormat;

  // Compute latest end time across main event + strip cards so users never overpay past end time
  const effectiveEndMs = useMemo(() => {
    let maxMs = Date.parse(endsAtLocal);
    if (!Number.isFinite(maxMs)) {
      const startMs = Date.parse(startsAtLocal);
      maxMs = Number.isFinite(startMs) ? startMs + 2 * 3600 * 1000 : Date.now() + 2 * 3600 * 1000;
    }
    if (effectiveFormat === 'card_strip') {
      for (const c of stripCards) {
        if (c.ends_at) {
          const cm = Date.parse(c.ends_at);
          if (Number.isFinite(cm) && cm > maxMs) maxMs = cm;
        }
      }
    }
    return maxMs;
  }, [endsAtLocal, startsAtLocal, effectiveFormat, stripCards]);

  const maxAllowedDays = useMemo(() => {
    const diffHours = (effectiveEndMs - Date.now()) / 3600000;
    return Math.max(1, Math.min(30, Math.ceil(Math.max(diffHours, 0.5) / 24)));
  }, [effectiveEndMs]);

  useEffect(() => {
    if (!activePass && durationDays > maxAllowedDays) {
      setDurationDays(maxAllowedDays);
    }
  }, [activePass, durationDays, maxAllowedDays]);

  const effectiveDuration = activePass
    ? Number(activePass.duration_days || 1)
    : Math.min(durationDays, maxAllowedDays);

  const totalCoins = officialMode || activePass
    ? 0
    : computeEventTotalCoins(effectiveFormat, effectiveDuration, settings);
  const insufficientCoins = !officialMode && !activePass && totalCoins > Number(coinBalance || 0);

  // TRUE account identity (never fall back to stale user_metadata.name!)
  const realCreatorName =
    creatorProfile?.name ||
    user?.name ||
    (isAr ? 'مبدع فامو' : 'FAMO Creator');
  const realCreatorAvatar =
    creatorProfile?.avatar_url ||
    user?.avatar_url ||
    '/default-avatar.svg';

  const previewEvent = useMemo(
    () => ({
      title: title.trim() || (isAr ? 'ليلة السهر مع النجوم' : 'Late Night Live Spotlight'),
      subtitle: subtitle.trim() || (isAr ? 'دردشة، مسابقات وهدايا مباشرة' : 'Music, live talks & interactive gifts'),
      event_category: eventCategory,
      display_format: effectiveFormat,
      design_mode: designMode,
      template_id: templateId,
      ai_design_config: aiDesignConfig,
      show_text_overlay: showTextOverlay,
      cover_image_url: coverImageUrl,
      guest_name: guestName.trim(),
      guest_avatar_url: guestAvatarUrl,
      starts_at: startsAtLocal ? new Date(startsAtLocal).toISOString() : new Date(Date.now() + 3600000).toISOString(),
      ends_at: new Date(effectiveEndMs).toISOString(),
      status: 'approved',
      creator: {
        name: realCreatorName,
        avatar_url: realCreatorAvatar,
      },
    }),
    [title, subtitle, eventCategory, effectiveFormat, designMode, templateId, aiDesignConfig, showTextOverlay, coverImageUrl, guestName, guestAvatarUrl, startsAtLocal, effectiveEndMs, isAr, realCreatorName, realCreatorAvatar]
  );

  const handleAiAutoDesign = async () => {
    if (generatingAi) return;
    setGeneratingAi(true);
    const seed = variantSeedRef.current;
    variantSeedRef.current += 1;
    try {
      const design = await generateAiEventDesign({
        title: title.trim(),
        subtitle: subtitle.trim(),
        event_category: eventCategory,
        display_format: effectiveFormat,
        event_language: eventLanguage,
        design_mode: designMode,
        current_template_id: templateId,
        variant_seed: seed,
        has_guest: Boolean(guestName.trim() || guestAvatarUrl),
      });
      if (designMode === 'custom_upload') {
        setShowTextOverlay(true);
      } else if (design.template_id) {
        setTemplateId(design.template_id);
      }
      setAiDesignConfig((prev) => ({
        ...prev,
        layout_preset: design.layout_preset || prev.layout_preset,
        font_family: design.font_family || prev.font_family,
        title_size: design.title_size || prev.title_size,
        text_color: design.text_color || prev.text_color,
        accent_color: design.accent_color || prev.accent_color,
        headline_align: design.headline_align || prev.headline_align,
        text_position: design.text_position || prev.text_position,
        visual_style: design.visual_style || prev.visual_style,
      }));
      if (!subtitle.trim() && design.suggested_subtitle) {
        setSubtitle(design.suggested_subtitle);
      }
      toast({
        title: isAr ? `تم تطبيق تنسيق جديد (#${seed + 1})` : `New AI style applied (#${seed + 1})`,
        description: isAr
          ? 'اضغط مرة أخرى لتجربة نمط وألوان وخطوط مختلفة.'
          : 'Tap again to cycle through fresh fonts, colors & layouts.',
      });
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleGenerateAiBackground = async () => {
    if (generatingBg || !settings?.ai_artwork_enabled) return;
    setGeneratingBg(true);
    try {
      const res = await generateAiEventBackground({
        title: title.trim(),
        subtitle: subtitle.trim(),
        event_category: eventCategory,
        display_format: effectiveFormat,
        mood: aiDesignConfig?.visual_style || '',
      });
      if (res?.success && res?.image_url) {
        setCoverImageUrl(res.image_url);
        setDesignMode('custom_upload');
        setShowTextOverlay(true);
        toast({
          title: isAr ? 'تم توليد الخلفية الفنية بنجاح!' : 'AI background generated!',
        });
      } else {
        toast({
          variant: 'destructive',
          title: isAr ? 'خدمة توليد الخلفيات غير متاحة حالياً' : 'AI background service is currently unavailable',
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذّر توليد الخلفية حالياً' : 'Could not generate background right now',
      });
    } finally {
      setGeneratingBg(false);
    }
  };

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
    if (eventCategory === 'voice_room' && !officialMode && !targetRoomId) {
      toast({
        variant: 'destructive',
        title: isAr ? 'يجب اختيار الغرفة الصوتية أولاً' : 'Please select your Voice Room first',
        description:
          safeRooms.length === 0
            ? isAr
              ? 'ليس لديك غرفة صوتية نشطة حالياً. أنشئ غرفة صوتية أولاً ثم أعد المحاولة.'
              : 'You do not have an active Voice Room yet. Create one first to link this event.'
            : undefined,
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
    const parsedEnd = new Date(endsAtLocal);
    if (Number.isNaN(parsedStart.getTime())) {
      toast({
        variant: 'destructive',
        title: isAr ? 'اختر موعد بداية صحيحاً' : 'Choose a valid start date and time',
      });
      return;
    }
    if (Number.isNaN(parsedEnd.getTime()) || parsedEnd.getTime() <= parsedStart.getTime()) {
      toast({
        variant: 'destructive',
        title: isAr ? 'موعد النهاية يجب أن يكون بعد البداية' : 'End time must be after start time',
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
        ai_design_config: aiDesignConfig,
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
                  ends_at: c.ends_at ? new Date(c.ends_at).toISOString() : null,
                  show_text_overlay: c.show_text_overlay !== false,
                }))
            : [],
        starts_at: parsedStart.toISOString(),
        ends_at: parsedEnd.toISOString(),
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
            ? 'سيتم نشرها فور اعتمادها وستختفي تلقائياً بعد انتهاء موعدها.'
            : 'It will go live once approved and automatically hide after it ends.',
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
        className="w-[96vw] max-w-4xl max-h-[92dvh] overflow-y-auto rounded-2xl p-0 dark:bg-slate-900 dark:border-slate-800 [&>button:last-child]:hidden"
      >
        {/* Sticky Header with Prominent Close Button */}
        <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <DialogHeader className="text-start space-y-0.5">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-extrabold">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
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
            <DialogDescription className="text-[11px] hidden sm:block">
              {officialMode
                ? isAr
                  ? 'تُنشر الفعالية الرسمية مباشرةً في صفحة الفعاليات بدون رسوم.'
                  : 'Official events publish immediately onto the Events Hub with no Coin charge.'
                : isAr
                  ? 'صمّم عرضك بقوالب فامو + تنسيق الذكاء الاصطناعي أو ارفع تصميمك الخاص.'
                  : 'Design with AI-arranged templates or upload your custom artwork with live preview.'}
            </DialogDescription>
          </DialogHeader>

          <button
            type="button"
            onClick={() => { if (!submitting) onOpenChange(false); }}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-12">
          {/* Live Preview Column */}
          <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-[72px] lg:self-start">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/70">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>{isAr ? 'المعاينة الحيّة' : 'Live Preview'}</span>
                <span className="uppercase">{effectiveFormat === 'hero_banner' ? '702×220' : effectiveFormat.replace('_', ' ')}</span>
              </div>
              <EventArtworkSurface
                event={previewEvent}
                variant={effectiveFormat === 'hero_banner' ? 'hero' : 'card'}
                isAr={isAr}
              />

              {/* AI Auto-Design Trigger */}
              <Button
                type="button"
                size="sm"
                disabled={generatingAi}
                onClick={() => void handleAiAutoDesign()}
                className="mt-2.5 w-full rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-amber-500 text-white hover:opacity-95 text-xs font-extrabold gap-1.5 shadow-sm"
              >
                {generatingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span>{isAr ? 'توزيع وتنسيق العناصر بالذكاء الاصطناعي (AI)' : 'AI Auto-Design & Layout'}</span>
              </Button>

              {/* Vendor-Agnostic AI Background Artwork Trigger */}
              {settings?.ai_artwork_enabled ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={generatingBg}
                  onClick={() => void handleGenerateAiBackground()}
                  className="mt-1.5 w-full rounded-full border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-200 dark:hover:bg-indigo-950/50 text-xs font-bold gap-1.5"
                >
                  {generatingBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'توليد خلفية فنية بالذكاء الاصطناعي' : 'Generate AI Background Artwork'}</span>
                </Button>
              ) : (
                <div className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-slate-100/80 py-1.5 px-3 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                  <ImagePlus className="w-3.5 h-3.5 opacity-70" />
                  <span>{isAr ? 'توليد خلفيات بالذكاء الاصطناعي · قريباً' : 'AI Background Generator · Coming Soon'}</span>
                </div>
              )}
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
                    ? 'تُراجع جميع الفعاليات قبل النشر، وتُرد العملات تلقائياً في حال عدم الموافقة، وتختفي الفعالية تلقائياً بعد انتهاء موعدها.'
                    : 'All events are reviewed before publishing. Held Coins refund automatically if rejected, and events auto-hide after ending.'}
                </span>
              </div>
            )}
          </div>

          {/* Builder Form Column */}
          <div className="lg:col-span-7 space-y-4">
            {/* Private Gift Pass Selector (Recipient studio only) */}
            {!officialMode && safePasses.length > 0 && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                  <Gift className="w-4 h-4" />
                  <span>
                    {isAr
                      ? `لديك ${safePasses.length} قسيمة فعالية مهداة!`
                      : `You have ${safePasses.length} complimentary event pass(es)!`}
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
                      <div className="mt-0.5 text-[10px] text-slate-500" dir="ltr">{fmt.ratio}</div>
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

            {/* Required Destination Selector */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs font-bold">
                  {eventCategory === 'voice_room'
                    ? isAr ? 'الغرفة الصوتية *' : 'Target Voice Room *'
                    : isAr ? 'وجهة الضغط على الفعالية' : 'Click Destination'}
                </Label>
                {eventCategory === 'voice_room' ? (
                  safeRooms.length > 0 ? (
                    <select
                      value={targetRoomId}
                      onChange={(e) => setTargetRoomId(e.target.value)}
                      required
                      className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">{isAr ? '-- اختر غرفتك (مطلوب) --' : '-- Select your room (required) --'}</option>
                      {safeRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} {r.public_room_id ? `(#${r.public_room_id})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      {isAr
                        ? 'يجب إنشاء غرفة صوتية نشطة أولاً لربطها بهذه الفعالية.'
                        : 'Create an active Voice Room first to link this event.'}
                    </div>
                  )
                ) : (
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="live_stream">{isAr ? 'صفحة البث المباشر' : 'Live Broadcast'}</option>
                    <option value="post">{isAr ? 'منشور / فيديو من حسابي' : 'My Post / Video'}</option>
                    <option value="external_url">{isAr ? 'رابط مباشر' : 'Direct URL'}</option>
                    <option value="profile">{isAr ? 'ملفي الشخصي' : 'My Profile'}</option>
                  </select>
                )}
              </div>

              {eventCategory !== 'voice_room' && targetType === 'post' && safePosts.length > 0 && (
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

              {eventCategory !== 'voice_room' && targetType === 'external_url' && (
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

            {/* Schedule: Start Time, End Time & Smart Duration */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  <Clock className="w-3 h-3 text-rose-500" />
                  <span>{isAr ? 'موعد الانتهاء (تختفي بعده) *' : 'End Time (Auto-hides) *'}</span>
                </Label>
                <Input
                  type="datetime-local"
                  value={endsAtLocal}
                  min={startsAtLocal}
                  onChange={(e) => setEndsAtLocal(e.target.value)}
                  required
                />
              </div>
            </div>

            {!activePass && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold">{isAr ? 'مدة العرض المدفوعة' : 'Display Duration'}</Label>
                  <span className="text-[10px] text-slate-500">
                    {isAr
                      ? `الحد الأقصى حسب موعد الانتهاء: ${maxAllowedDays} يوم`
                      : `Max based on end time: ${maxAllowedDays}d`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {EVENT_DURATION_OPTIONS.map((d) => {
                    const disabled = d > maxAllowedDays;
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={disabled}
                        onClick={() => setDurationDays(d)}
                        className={`rounded-full border px-3.5 py-1 text-xs font-bold transition-all ${
                          effectiveDuration === d
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                        } ${disabled ? 'opacity-35 cursor-not-allowed' : ''}`}
                      >
                        {d} {d === 1 ? (isAr ? 'يوم' : 'day') : isAr ? 'أيام' : 'days'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Design Mode: Built-in Templates vs Custom Artwork Upload */}
            <div className="space-y-2.5">
              <Label className="text-xs font-bold">{isAr ? '3. التصميم وتوزيع العناصر' : '3. Design & Layout'}</Label>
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
                <div className="space-y-2.5">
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
                            className="mb-1.5 h-8 w-full rounded-lg shadow-inner"
                            style={{ background: tpl.previewSwatch }}
                          />
                          <div className="text-[11px] font-bold truncate">
                            {isAr ? tpl.labelAr : tpl.labelEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Layout Preset Switcher */}
                  <div className="flex flex-wrap gap-1.5">
                    {EVENT_LAYOUT_PRESETS.map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        onClick={() =>
                          setAiDesignConfig((prev) => ({
                            ...prev,
                            layout_preset: lp.id,
                            headline_align: lp.id === 'center_premiere' ? 'center' : 'start',
                          }))
                        }
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition-all ${
                          aiDesignConfig.layout_preset === lp.id
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950'
                            : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isAr ? lp.labelAr : lp.labelEn}
                      </button>
                    ))}
                  </div>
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
                          ? 'المقاس المقترح للبانر العريض: 702×220 px (حتى 8MB)'
                          : 'Recommended wide banner size: 702×220 px (up to 8 MB)'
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

              {/* Hands-on Typography & Color Customizer */}
              {(designMode === 'template' || showTextOverlay) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500">{isAr ? 'نوع الخط' : 'Font'}</span>
                      <select
                        value={aiDesignConfig.font_family || 'Cairo'}
                        onChange={(e) => setAiDesignConfig((p) => ({ ...p, font_family: e.target.value }))}
                        className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                      >
                        {EVENT_FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>{isAr ? f.labelAr : f.labelEn}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500">{isAr ? 'حجم العنوان' : 'Title Size'}</span>
                      <div className="flex gap-1">
                        {EVENT_TITLE_SIZES.map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            onClick={() => setAiDesignConfig((p) => ({ ...p, title_size: sz.id }))}
                            className={`flex-1 h-8 rounded-lg border text-[11px] font-bold ${
                              (aiDesignConfig.title_size || 'lg') === sz.id
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950'
                                : 'bg-white border-slate-300 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isAr ? sz.labelAr : sz.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500">{isAr ? 'لون النص' : 'Text Color'}</span>
                      <div className="flex items-center gap-1.5">
                        {EVENT_TEXT_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.label}
                            onClick={() => setAiDesignConfig((p) => ({ ...p, text_color: c.hex }))}
                            className={`h-6 w-6 rounded-full border-2 transition-transform ${
                              (aiDesignConfig.text_color || '#ffffff') === c.hex ? 'scale-110 border-indigo-500 ring-2 ring-indigo-300' : 'border-slate-300'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500">{isAr ? 'لون الإضاءة والتمييز' : 'Accent Glow'}</span>
                      <div className="flex items-center gap-1.5">
                        {EVENT_ACCENT_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.label}
                            onClick={() => setAiDesignConfig((p) => ({ ...p, accent_color: c.hex }))}
                            className={`h-6 w-6 rounded-full border-2 transition-transform ${
                              (aiDesignConfig.accent_color || '#38bdf8') === c.hex ? 'scale-110 border-slate-900 dark:border-white ring-2 ring-slate-300' : 'border-white/60'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {['start', 'center', 'end'].map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => setAiDesignConfig((p) => ({ ...p, headline_align: al }))}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                            (aiDesignConfig.headline_align || 'start') === al
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white border-slate-300 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {al === 'start' ? (isAr ? 'بداية' : 'Start') : al === 'center' ? (isAr ? 'وسط' : 'Center') : isAr ? 'نهاية' : 'End'}
                        </button>
                      ))}
                    </div>
                    {effectiveFormat !== 'hero_banner' && (
                      <div className="flex items-center gap-1">
                        {EVENT_TEXT_POSITIONS.map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => setAiDesignConfig((p) => ({ ...p, text_position: pos.id }))}
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              (aiDesignConfig.text_position || 'bottom') === pos.id
                                ? 'bg-fuchsia-600 text-white border-fuchsia-600'
                                : 'bg-white border-slate-300 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isAr ? pos.labelAr : pos.labelEn}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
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
                <div className="flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>{isAr ? 'كروت الشريط (تختفي بعد آخر حلقة)' : 'Card Strip Items (auto-hides after last)'}</span>
                  </Label>
                  {stripCards.length < 6 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setStripCards((p) => [...p, emptyStripCard(p.length + 1)])}
                      className="h-7 text-[11px] gap-1 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isAr ? 'إضافة' : 'Add'}</span>
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  {stripCards.map((card, idx) => (
                    <div
                      key={card.id}
                      className="space-y-2 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                        <Input
                          className="sm:col-span-5 h-8 text-xs"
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
                          placeholder={isAr ? 'شارة قصيرة' : 'Badge'}
                          value={card.badge}
                          onChange={(e) =>
                            setStripCards((p) =>
                              p.map((c, i) => (i === idx ? { ...c, badge: e.target.value } : c))
                            )
                          }
                        />
                        <label className="sm:col-span-3 flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-1.5 text-[11px] hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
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
                            {card.image_url ? (isAr ? 'صورة مرفقة' : 'Ready') : isAr ? 'صورة' : 'Image'}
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
                      <Input
                        type="datetime-local"
                        className="h-8 text-[11px]"
                        value={card.ends_at || ''}
                        aria-label={isAr ? 'موعد انتهاء الحلقة' : 'Episode end time'}
                        onChange={(e) =>
                          setStripCards((p) =>
                            p.map((c, i) => (i === idx ? { ...c, ends_at: e.target.value } : c))
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Language & Country (Routing!) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                {isAr ? 'إغلاق' : 'Close'}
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

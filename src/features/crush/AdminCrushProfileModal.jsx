import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bot,
  ExternalLink,
  ImagePlus,
  Loader2,
  Mail,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import CountrySelect from '@/components/CountrySelect';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { adminManageCrushGame, uploadGamePhoto } from '@/lib/crushApi';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';
import {
  GOAL_OPTIONS,
  INTEREST_PRESETS,
  MARITAL_OPTIONS,
  SAFE_FALLBACK_PHOTO,
} from './crushConstants';

const PRESET_PORTRAITS = {
  female: [
    '/crush-demos/f1.webp',
    '/crush-demos/f2.webp',
    '/crush-demos/f3.webp',
    '/crush-demos/f4.webp',
    '/creator-photos/travel.webp',
    '/creator-photos/story.webp',
  ],
  male: [
    '/crush-demos/m1.webp',
    '/crush-demos/m2.webp',
    '/crush-demos/m3.webp',
    '/crush-demos/m4.webp',
    '/creator-photos/travel.webp',
    '/creator-photos/music.webp',
  ],
};

const RANDOM_PERSONAS = {
  female: [
    { name: 'لينا السالم', city: 'Riyadh', cc: 'SA', bio: 'أحب السفر الهادئ والقهوة المختصة والأحاديث الصادقة.' },
    { name: 'نورا الشمري', city: 'Dubai', cc: 'AE', bio: 'مصممة داخلية أستمتع بالكتب، البحر، وتعلم أشياء جديدة.' },
    { name: 'سلمى المنصور', city: 'Cairo', cc: 'EG', bio: 'شغوفة بالتصوير والطبيعة وأبحث عن تواصل محترم وجاد.' },
    { name: 'Astrid Lind', city: 'Oslo', cc: 'NO', bio: 'Product designer who loves fjord walks and cozy weekend cafés.' },
  ],
  male: [
    { name: 'كريم الفارس', city: 'Cairo', cc: 'EG', bio: 'مهندس برمجيات أحب السفر والموسيقى الهادئة والرياضة الصباحية.' },
    { name: 'طارق العتيبي', city: 'Jeddah', cc: 'SA', bio: 'أقدر الصدق والهدوء وأستمتع باكتشاف مدن ومقاهي جديدة.' },
    { name: 'عمر الدوسري', city: 'Dubai', cc: 'AE', bio: 'رائد أعمال مهتم بالتقنية والرياضة والتواصل الحقيقي.' },
    { name: 'Henrik Holm', city: 'Oslo', cc: 'NO', bio: 'Architect enjoying morning runs, coffee, and weekend cabin trips.' },
  ],
};

export default function AdminCrushProfileModal({ target, onClose, onSaved }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const fileRef = useRef(null);
  const formScrollRef = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [initializing, setInitializing] = useState(true);
  const [playerId, setPlayerId] = useState(target?.playerId || null);
  const [enrolled, setEnrolled] = useState(Boolean(target?.isEnrolled));
  const [accountInfo, setAccountInfo] = useState({
    name: target?.accountName || '',
    profileId: target?.profileId || null,
    avatarUrl: target?.accountAvatarUrl || null,
    email: target?.accountEmail || null,
    isDemo: Boolean(target?.isDemo),
  });

  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(formScrollRef, { enabled: !initializing });

  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState('male');
  const [age, setAge] = useState('26');
  const [countryCode, setCountryCode] = useState('NO');
  const [city, setCity] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('single');
  const [lookingFor, setLookingFor] = useState('serious');
  const [bio, setBio] = useState('');
  const [icebreakerQuestion, setIcebreakerQuestion] = useState('');
  const [icebreakerAnswer, setIcebreakerAnswer] = useState('');
  const [interests, setInterests] = useState(['Coffee', 'Travel']);
  const [lockExtraDefault, setLockExtraDefault] = useState(true);
  const [aiReplyEnabled, setAiReplyEnabled] = useState(Boolean(target?.isDemo));
  const [adminForceOnline, setAdminForceOnline] = useState(
    Boolean(target?.isDemo ?? target?.createStandaloneDemo)
  );
  const [photos, setPhotos] = useState([]);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setInitializing(true);
      try {
        const res = await adminManageCrushGame('prepare_card', {
          user_id: target?.userId || null,
          player_id: target?.playerId || null,
          create_standalone_demo: Boolean(target?.createStandaloneDemo),
        });
        if (!active) return;
        if (res?.success === false) {
          throw new Error(res.error || 'prepare_failed');
        }
        setPlayerId(res.player_id);
        setEnrolled(Boolean(res.enrolled));
        setAccountInfo({
          name: res.account_name || target?.accountName || '',
          profileId: res.account_profile_id ?? target?.profileId ?? null,
          avatarUrl: res.account_avatar_url || target?.accountAvatarUrl || null,
          email: res.account_email ?? target?.accountEmail ?? null,
          isDemo: Boolean(res.card?.is_demo ?? target?.isDemo),
        });

        if (res.enrolled && res.card) {
          const c = res.card;
          setDisplayName(c.display_name || '');
          setGender(c.gender || 'male');
          setAge(String(c.age || 26));
          setCountryCode(c.country_code || 'NO');
          setCity(c.city || '');
          setMaritalStatus(c.marital_status || 'single');
          setLookingFor(c.looking_for || 'serious');
          setBio(c.bio || '');
          setIcebreakerQuestion(c.icebreaker_question || '');
          setIcebreakerAnswer(c.icebreaker_answer || '');
          setInterests(Array.isArray(c.interests) ? c.interests : []);
          setLockExtraDefault(c.lock_extra_photos_by_default ?? true);
          setAiReplyEnabled(Boolean(c.ai_reply_enabled));
          setAdminForceOnline(Boolean(c.admin_force_online));
          setPhotos(
            Array.isArray(c.photos)
              ? c.photos.map((ph) => ({
                  photo_url: ph.photo_url,
                  storage_path: ph.storage_path || null,
                }))
              : []
          );
        } else {
          // NEVER copy real Famo name or avatar_url: admin builds an isolated game persona
          setDisplayName('');
          setPhotos([]);
          setGender(res.suggested_gender || 'male');
          setAge(String(res.suggested_age || 26));
          setCountryCode(res.suggested_country || 'NO');
          setAiReplyEnabled(Boolean(target?.isDemo ?? target?.createStandaloneDemo));
          setAdminForceOnline(Boolean(target?.isDemo ?? target?.createStandaloneDemo));
        }
      } catch (err) {
        const desc =
          err.message === 'real_account_profile_protected'
            ? tRef.current('crush.admin.real_account_protected_err')
            : err.message;
        toast({ title: tRef.current('common.error'), description: desc, variant: 'destructive' });
        onCloseRef.current?.();
      } finally {
        if (active) setInitializing(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [target?.userId, target?.playerId, target?.createStandaloneDemo]);

  const handleGenerateIndependentPersona = () => {
    const g = gender === 'female' ? 'female' : 'male';
    const pool = RANDOM_PERSONAS[g];
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const demoSet = g === 'female' ? PRESET_PORTRAITS.female : PRESET_PORTRAITS.male;
    const p1 = demoSet[Math.floor(Math.random() * 4)];
    const p2 = demoSet[4];

    setDisplayName(picked.name);
    setAge(String(23 + Math.floor(Math.random() * 10)));
    setCountryCode(picked.cc);
    setCity(picked.city);
    setBio(picked.bio);
    setMaritalStatus('single');
    setLookingFor(Math.random() > 0.4 ? 'serious' : 'marriage');
    setIcebreakerQuestion(t('crush.fields.icebreaker_q_placeholder'));
    setIcebreakerAnswer(t('crush.fields.icebreaker_a_placeholder'));
    setInterests(['Coffee', 'Travel', 'Music']);
    setPhotos([
      { photo_url: p1, storage_path: null },
      { photo_url: p2, storage_path: null },
    ]);
  };

  const handleUploadPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !playerId) return;

    const slotsLeft = Math.max(0, 6 - photos.length);
    const batch = files.slice(0, slotsLeft);
    if (!batch.length) {
      toast({ title: t('crush.errors.max_photos_reached'), variant: 'destructive' });
      return;
    }

    setUploading(true);
    try {
      const uploaded = [];
      for (const file of batch) {
        const res = await uploadGamePhoto(playerId, file);
        uploaded.push(res);
      }
      setPhotos((prev) => [...prev, ...uploaded].slice(0, 6));
      toast({ title: t('crush.toasts.photo_uploaded') });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const handleAddPresetPhoto = (url) => {
    if (photos.length >= 6) {
      toast({ title: t('crush.errors.max_photos_reached'), variant: 'destructive' });
      return;
    }
    if (photos.some((p) => p.photo_url === url)) return;
    setPhotos((prev) => [...prev, { photo_url: url, storage_path: null }].slice(0, 6));
  };

  const handleMakePrimary = (idx) => {
    if (idx <= 0 || idx >= photos.length) return;
    setPhotos((prev) => [prev[idx], ...prev.filter((_, i) => i !== idx)]);
  };

  const handleRemovePhoto = (idx) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleInterest = (tag) => {
    setInterests((prev) => {
      if (prev.includes(tag)) return prev.filter((x) => x !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (photos.length < 1) {
      toast({
        title: t('crush.errors.min_one_photo_title'),
        description: t('crush.errors.min_one_photo_register'),
        variant: 'destructive',
      });
      return;
    }
    const cleanName = displayName.trim();
    const numericAge = Number(age);
    if (cleanName.length < 2) {
      toast({ title: t('crush.errors.invalid_name'), variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(numericAge) || numericAge < 18 || numericAge > 80) {
      toast({ title: t('crush.errors.invalid_age'), variant: 'destructive' });
      return;
    }
    if (!countryCode || countryCode.length !== 2) {
      toast({ title: t('crush.errors.invalid_country'), variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const res = await adminManageCrushGame('save_game_profile', {
        user_id: target?.userId || null,
        player_id: playerId,
        display_name: cleanName,
        gender,
        age: Math.trunc(numericAge),
        country_code: countryCode,
        city: city.trim(),
        marital_status: maritalStatus,
        looking_for: lookingFor,
        bio: bio.trim(),
        icebreaker_question: icebreakerQuestion.trim(),
        icebreaker_answer: icebreakerAnswer.trim(),
        interests,
        lock_extra_photos_by_default: lockExtraDefault,
        ai_reply_enabled: aiReplyEnabled,
        admin_force_online: Boolean(adminForceOnline),
        photos,
      });
      if (res?.success === false) {
        throw new Error(res.error || 'save_failed');
      }
      toast({ title: t('crush.admin.profile_saved_toast') });
      onSaved?.();
      onClose?.();
    } catch (err) {
      const desc =
        err.message === 'real_account_profile_protected'
          ? t('crush.admin.real_account_protected_err')
          : err.message;
      toast({ title: t('common.error'), description: desc, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const portraitStrip = gender === 'female' ? PRESET_PORTRAITS.female : PRESET_PORTRAITS.male;
  const userSearchQuery = encodeURIComponent(
    accountInfo.profileId || accountInfo.email || accountInfo.name || ''
  );

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
      />
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        style={
          isMobileViewport
            ? {
                top: `${offsetTop}px`,
                height: `${viewportHeight}px`,
                maxHeight: 'calc(100dvh - env(keyboard-inset-height, 0px))',
              }
            : undefined
        }
        className={`fixed inset-x-0 z-50 md:inset-0 flex ${
          isMobileViewport && (isKeyboardOpen || isTextInputFocused)
            ? 'items-start'
            : 'items-center'
        } justify-center p-2 sm:p-4 pointer-events-none`}
      >
        <div className="pointer-events-auto w-full max-w-2xl max-h-full sm:max-h-[92dvh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
          {/* Header + Linked Original Famo Account */}
          <div className="shrink-0 flex items-start justify-between gap-3 border-b border-rose-100 bg-rose-50/50 px-4 sm:px-5 py-3">
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                {enrolled ? t('crush.admin.modal_edit_title') : t('crush.admin.modal_create_title')}
              </h3>

              {(accountInfo.name || accountInfo.profileId || target?.userId) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200/70 bg-white px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={accountInfo.avatarUrl || '/creator-photos/story.webp'}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover bg-gray-100 border border-gray-200 shrink-0"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                          <UserCheck className="h-3 w-3 text-slate-600" />
                          {t('crush.admin.original_account_badge')}
                        </span>
                        <span className="font-bold text-gray-900 truncate">
                          {accountInfo.name || '—'}
                        </span>
                        {accountInfo.profileId && (
                          <span className="text-gray-400 font-mono text-[11px]">
                            #{accountInfo.profileId}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {accountInfo.email ? (
                          <span
                            dir="ltr"
                            className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700 border border-sky-200"
                          >
                            <Mail className="h-3 w-3 shrink-0" />
                            {accountInfo.email}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-200">
                            {t('crush.admin.no_email_badge')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {accountInfo.profileId && (
                      <Link
                        to={`/user/${accountInfo.profileId}`}
                        className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {t('crush.admin.open_famo_profile')}
                      </Link>
                    )}
                    {userSearchQuery && (
                      <Link
                        to={`/admin/users?search=${userSearchQuery}`}
                        className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                      >
                        {t('crush.admin.open_in_users_admin')}
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-gray-400 hover:bg-white hover:text-gray-700 shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {initializing ? (
            <div className="flex flex-1 items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
            </div>
          ) : (
            <form
              ref={formScrollRef}
              onSubmit={handleSubmit}
              className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 ${
                isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-32' : 'pb-6'
              }`}
            >
            {/* Privacy Notice + 1-Click Random Persona Helper */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{t('crush.admin.modal_isolated_hint')}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleGenerateIndependentPersona}
                className="h-7 rounded-full border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 gap-1 text-xs"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {t('crush.admin.generate_random_btn')}
              </Button>
            </div>

            {/* Mandatory Game Photos (Isolated Upload + Preset Picker) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-gray-900">
                    {t('crush.onboarding.photos_title')}
                  </h4>
                  <p className="text-[11px] text-gray-500">{t('crush.errors.min_one_photo_desc')}</p>
                </div>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                  {photos.length} / 6
                </span>
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={handleUploadPhotos}
              />

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {photos.map((ph, idx) => (
                  <div
                    key={`${ph.photo_url}-${idx}`}
                    className="relative aspect-[3/4] overflow-hidden rounded-xl border border-gray-200 bg-gray-100"
                  >
                    <img
                      src={ph.photo_url}
                      alt=""
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                      }}
                    />
                    {idx === 0 ? (
                      <span className="absolute start-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        <Star className="h-2.5 w-2.5 fill-white" />
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleMakePrimary(idx)}
                        className="absolute start-1 top-1 rounded-full bg-gray-900/75 px-1.5 py-0.5 text-[9px] text-white"
                      >
                        ★
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      className="absolute bottom-1 end-1 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-700"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}

                {photos.length < 6 && (
                  <button
                    type="button"
                    disabled={uploading || !playerId}
                    onClick={() => fileRef.current?.click()}
                    className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-rose-300 bg-rose-50/50 p-2 text-center text-rose-700 hover:bg-rose-100/60"
                  >
                    {uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-5 w-5" />
                    )}
                    <span className="text-[10px] font-bold">
                      {t('crush.onboarding.add_photo_btn')}
                    </span>
                  </button>
                )}
              </div>

              {/* Preset Portrait Quick Picker */}
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-gray-500">
                  {t('crush.admin.preset_photos_label')}
                </p>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {portraitStrip.map((url) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => handleAddPresetPhoto(url)}
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-gray-200 hover:border-rose-400 transition"
                    >
                      <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Game Identity Fields (Isolated) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.nickname')} *
                </label>
                <input
                  type="text"
                  maxLength={40}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t('crush.fields.nickname_placeholder')}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.gender')} *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {['male', 'female'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setGender(opt)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        gender === opt
                          ? 'border-rose-500 bg-rose-600 text-white'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {t(`crush.gender.${opt}`)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">{t('crush.fields.age')}</label>
                <input
                  type="number"
                  min={18}
                  max={80}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.country')}
                </label>
                <CountrySelect value={countryCode} onChange={setCountryCode} />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">{t('crush.fields.city')}</label>
                <input
                  type="text"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t('crush.fields.city_placeholder')}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.marital_status')}
                </label>
                <select
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                >
                  {MARITAL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {t(`crush.marital.${opt}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.looking_for')}
                </label>
                <select
                  value={lookingFor}
                  onChange={(e) => setLookingFor(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                >
                  {GOAL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {t(`crush.goals.${opt}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-700">{t('crush.fields.bio')}</label>
              <textarea
                rows={2}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t('crush.fields.bio_placeholder')}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">
                  {t('crush.fields.icebreaker_label')}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={icebreakerQuestion}
                  onChange={(e) => setIcebreakerQuestion(e.target.value)}
                  placeholder={t('crush.fields.icebreaker_q_placeholder')}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700">&nbsp;</label>
                <input
                  type="text"
                  maxLength={220}
                  value={icebreakerAnswer}
                  onChange={(e) => setIcebreakerAnswer(e.target.value)}
                  placeholder={t('crush.fields.icebreaker_a_placeholder')}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">
                {t('crush.fields.interests')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {INTEREST_PRESETS.map((tag) => {
                  const selected = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`rounded-full px-2.5 py-1 text-xs border transition ${
                        selected
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-rose-50'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={lockExtraDefault}
                  onChange={(e) => setLockExtraDefault(e.target.checked)}
                  className="h-4 w-4 accent-rose-600 shrink-0"
                />
                <span>{t('crush.privacy.lock_extra_photos_label')}</span>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs text-purple-950">
                <span className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-purple-600 shrink-0" />
                  <span>
                    <span className="block font-bold">{t('crush.admin.ai_reply_toggle_label')}</span>
                    <span className="block text-[11px] text-purple-800/80">
                      {t('crush.admin.ai_reply_toggle_hint')}
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={aiReplyEnabled}
                  onChange={(e) => setAiReplyEnabled(e.target.checked)}
                  className="h-4 w-4 accent-purple-600 shrink-0"
                />
              </label>

              <label className="sm:col-span-2 flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                <span className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      adminForceOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  <span>
                    <span className="block font-bold">
                      {isAr ? 'إظهار نشط الآن (أونلاين)' : 'Show Active Now (Online)'}
                    </span>
                    <span className="block text-[11px] text-emerald-800/80">
                      {isAr
                        ? 'تظهر هذه البطاقة التجريبية نشطة الآن للاعبين في نبض فامو'
                        : 'Shows this demo card as Active Now in Famo Pulse'}
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  data-testid="admin-crush-modal-force-online"
                  checked={adminForceOnline}
                  onChange={(e) => setAdminForceOnline(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 shrink-0"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <Button type="button" variant="ghost" onClick={onClose} className="rounded-full">
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={saving || uploading}
                className="rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white px-6 gap-1.5"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('crush.admin.save_profile_btn')}
              </Button>
            </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import CountrySelect from '@/components/CountrySelect';
import ConfirmDialog from '@/components/ConfirmDialog';
import { toast } from '@/components/ui/use-toast';
import {
  manageCrushPhoto,
  pauseOrDeleteCrushCard,
  resetCrushPassedCards,
  uploadGamePhoto,
  upsertCrushProfile,
} from '@/lib/crushApi';
import {
  GOAL_OPTIONS,
  INTEREST_PRESETS,
  MARITAL_OPTIONS,
  SAFE_FALLBACK_PHOTO,
} from './crushConstants';

export default function CrushMyCardSettings({
  card,
  onStateUpdated,
  onWiped,
  notificationsEnabled = true,
  onToggleNotifications,
  togglingNotifications = false,
  onShareMyCard = null,
}) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';
  const fileRef = useRef(null);

  const photos = Array.isArray(card?.photos) ? card.photos : [];
  const [displayName, setDisplayName] = useState(card?.display_name || '');
  const [gender, setGender] = useState(card?.gender || 'male');
  const [age, setAge] = useState(String(card?.age || 25));
  const [countryCode, setCountryCode] = useState(card?.country_code || 'NO');
  const [city, setCity] = useState(card?.city || '');
  const [maritalStatus, setMaritalStatus] = useState(card?.marital_status || 'single');
  const [lookingFor, setLookingFor] = useState(card?.looking_for || 'serious');
  const [bio, setBio] = useState(card?.bio || '');
  const [icebreakerQuestion, setIcebreakerQuestion] = useState(card?.icebreaker_question || '');
  const [icebreakerAnswer, setIcebreakerAnswer] = useState(card?.icebreaker_answer || '');
  const [interests, setInterests] = useState(Array.isArray(card?.interests) ? card.interests : []);
  const [lockExtraDefault, setLockExtraDefault] = useState(
    card?.lock_extra_photos_by_default ?? true
  );

  const [busyPhoto, setBusyPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);
  const [wiping, setWiping] = useState(false);

  const handleAddPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !card?.player_id) return;
    if (photos.length >= 6) {
      toast({ title: t('crush.errors.max_photos_reached'), variant: 'destructive' });
      return;
    }

    setBusyPhoto(true);
    try {
      const { photo_url, storage_path } = await uploadGamePhoto(card.player_id, file);
      const next = await manageCrushPhoto('add', {
        photoUrl: photo_url,
        storagePath: storage_path,
      });
      onStateUpdated?.(next);
      toast({ title: t('crush.toasts.photo_uploaded') });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyPhoto(false);
    }
  };

  const handleSetPrimary = async (photoId) => {
    setBusyPhoto(true);
    try {
      const next = await manageCrushPhoto('set_primary', { photoId });
      onStateUpdated?.(next);
      toast({ title: t('crush.toasts.primary_updated') });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyPhoto(false);
    }
  };

  const handleDeletePhoto = async (photoId) => {
    if (photos.length <= 1) {
      toast({
        title: t('crush.errors.min_one_photo_title'),
        description: t('crush.errors.min_one_photo_desc'),
        variant: 'destructive',
      });
      return;
    }
    setBusyPhoto(true);
    try {
      const next = await manageCrushPhoto('delete', { photoId });
      onStateUpdated?.(next);
      toast({ title: t('crush.toasts.photo_deleted') });
    } catch (err) {
      toast({
        title: t('crush.errors.min_one_photo_title'),
        description:
          err.message === 'min_one_photo_required'
            ? t('crush.errors.min_one_photo_desc')
            : err.message,
        variant: 'destructive',
      });
    } finally {
      setBusyPhoto(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const next = await upsertCrushProfile({
        display_name: displayName.trim(),
        gender,
        age: Math.trunc(Number(age)),
        country_code: countryCode,
        city: city.trim(),
        bio: bio.trim(),
        marital_status: maritalStatus,
        looking_for: lookingFor,
        interests,
        icebreaker_question: icebreakerQuestion.trim(),
        icebreaker_answer: icebreakerAnswer.trim(),
        lock_extra_photos_by_default: lockExtraDefault,
      });
      onStateUpdated?.(next);
      toast({ title: t('crush.toasts.card_saved') });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async () => {
    setTogglingPause(true);
    try {
      const action = card?.is_paused ? 'resume' : 'pause';
      const res = await pauseOrDeleteCrushCard(action);
      if (res?.success) {
        onStateUpdated?.((prev) =>
          prev
            ? { ...prev, card: { ...prev.card, is_paused: res.is_paused } }
            : prev
        );
        toast({
          title: res.is_paused
            ? t('crush.toasts.card_paused')
            : t('crush.toasts.card_resumed'),
        });
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setTogglingPause(false);
    }
  };

  const handleResetPasses = async () => {
    try {
      await resetCrushPassedCards();
      toast({ title: t('crush.toasts.passes_reset') });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    }
  };

  const handleWipePermanent = async () => {
    setWiping(true);
    try {
      const res = await pauseOrDeleteCrushCard('delete_permanently');
      if (res?.deleted) {
        setWipeConfirmOpen(false);
        toast({ title: t('crush.toasts.card_deleted') });
        onWiped?.();
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setWiping(false);
    }
  };

  const toggleInterest = (tag) => {
    setInterests((prev) => {
      if (prev.includes(tag)) return prev.filter((item) => item !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="mx-auto max-w-2xl space-y-5 pb-12">
      {/* Appearance & Privacy Status Explained */}
      <section className="rounded-3xl border border-rose-200/80 bg-gradient-to-br from-rose-50/70 via-white to-emerald-50/40 p-5 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {t('phase21.crush.settings.privacy_status_title', {
                defaultValue: 'Appearance & Privacy Status Explained',
              })}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {typeof onShareMyCard === 'function' && card?.player_id && (
              <button
                type="button"
                data-testid="crush-share-my-card-btn"
                onClick={onShareMyCard}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 px-3 py-1 text-xs font-bold text-white shadow-xs hover:opacity-95"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{isAr ? 'مشاركة بطاقتي' : 'Share My Card'}</span>
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
              card?.is_paused
                ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                : 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
            }`}
          >
            {card?.is_paused ? (
              <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {card?.is_paused
              ? t('phase21.crush.settings.status_paused', { defaultValue: 'Paused from Discovery' })
              : t('phase21.crush.settings.status_active', { defaultValue: 'Active in Discovery' })}
          </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/50 space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
              {t('phase21.crush.settings.isolated_deck_title', {
                defaultValue: '100% Isolated Alias & Photo Deck',
              })}
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('phase21.crush.settings.isolated_deck_desc', {
                defaultValue:
                  'Your Crush Card uses a separate nickname and photo set. Your main FAMO profile, posts, and ID remain hidden unless you explicitly confirm sharing inside a match chat.',
              })}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/50 space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {lockExtraDefault ? (
                <Lock className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              )}
              {lockExtraDefault
                ? t('phase21.crush.settings.extra_locked_label', {
                    defaultValue: 'Extra Photos Locked Until Per-Match Approval',
                  })
                : t('phase21.crush.settings.extra_visible_label', {
                    defaultValue: 'Visible to Matches/Discover',
                  })}
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {lockExtraDefault
                ? t('phase21.crush.settings.extra_locked_desc', {
                    defaultValue:
                      'Only your primary photo shows in Discovery & Browse. Extra photos remain locked until you toggle Allow All per match.',
                  })
                : t('phase21.crush.settings.extra_visible_desc', {
                    defaultValue:
                      'Your full Crush album is visible in Discovery and Matches unless you choose Hide All for a specific person.',
                  })}
            </p>
          </div>
        </div>

        {typeof onToggleNotifications === 'function' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/95 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2.5">
              {notificationsEnabled ? (
                <Bell className="h-4 w-4 text-rose-500 shrink-0" />
              ) : (
                <BellOff className="h-4 w-4 text-slate-400 shrink-0" />
              )}
              <div className="text-xs">
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'إشعارات رسائل نبض فامو' : 'Famo Crush Message Notifications'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {notificationsEnabled
                    ? isAr
                      ? 'مفعّلة — تظهر شارة الرسائل الجديدة على أيقونة نبض فامو.'
                      : 'Enabled — unread badge appears on the Famo Crush navigation icon.'
                    : isAr
                      ? 'متوقفة — تم كتم إشعارات الرسائل في شريط التطبيق.'
                      : 'Muted — nav notification badges for Crush are hidden.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingNotifications}
              onClick={() => onToggleNotifications(!notificationsEnabled)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition shrink-0 ${
                notificationsEnabled
                  ? 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {togglingNotifications
                ? '...'
                : notificationsEnabled
                  ? isAr ? 'إيقاف الإشعارات' : 'Mute'
                  : isAr ? 'تفعيل الإشعارات' : 'Enable'}
            </button>
          </div>
        )}
      </section>

      {/* Photos Manager */}
      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('crush.settings.photos_title')}
            </h3>
            <p className="text-xs text-slate-500">{t('crush.errors.min_one_photo_desc')}</p>
          </div>
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            {photos.length} / 6
          </span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleAddPhoto}
        />

        <div className="grid grid-cols-3 gap-3">
          {photos.map((ph, idx) => (
            <div
              key={ph.id || idx}
              className="group relative aspect-[3/4] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
            >
              <img
                src={ph.url || SAFE_FALLBACK_PHOTO}
                alt=""
                onError={(e) => {
                  e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                }}
                className="h-full w-full object-cover"
              />
              {ph.is_primary ? (
                <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                  <Star className="h-3 w-3 fill-white" />
                  {t('crush.common.primary')}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busyPhoto}
                  onClick={() => handleSetPrimary(ph.id)}
                  className="absolute start-2 top-2 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-900"
                >
                  {t('crush.common.make_primary')}
                </button>
              )}

              <button
                type="button"
                disabled={busyPhoto}
                title={
                  photos.length <= 1
                    ? t('crush.errors.min_one_photo_desc')
                    : t('common.delete')
                }
                onClick={() => handleDeletePhoto(ph.id)}
                className={`absolute bottom-2 end-2 flex h-7 w-7 items-center justify-center rounded-full shadow transition ${
                  photos.length <= 1
                    ? 'cursor-not-allowed bg-slate-700/60 text-white/60'
                    : 'bg-rose-600 text-white hover:bg-rose-700'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {photos.length < 6 && (
            <button
              type="button"
              disabled={busyPhoto}
              onClick={() => fileRef.current?.click()}
              className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/50 p-3 text-center text-rose-700 transition hover:bg-rose-100/60 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-300"
            >
              {busyPhoto ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ImagePlus className="h-6 w-6" />
              )}
              <span className="text-xs font-bold">{t('crush.onboarding.add_photo_btn')}</span>
            </button>
          )}
        </div>
      </section>

      {/* Edit Card Info */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t('crush.settings.edit_card_title')}
        </h3>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-rose-100 bg-rose-50/60 p-3.5 text-xs dark:border-rose-900/40 dark:bg-rose-950/20">
          <div className="flex items-center gap-2.5">
            {lockExtraDefault ? (
              <EyeOff className="h-4 w-4 text-rose-600" />
            ) : (
              <Eye className="h-4 w-4 text-emerald-600" />
            )}
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {t('crush.privacy.lock_extra_photos_label')}
            </span>
          </div>
          <input
            type="checkbox"
            checked={lockExtraDefault}
            onChange={(e) => setLockExtraDefault(e.target.checked)}
            className="h-4 w-4 accent-rose-600"
          />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.nickname')}</label>
            <input
              type="text"
              maxLength={40}
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.gender')}</label>
            <div className="grid grid-cols-2 gap-2">
              {['male', 'female'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setGender(opt)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    gender === opt
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800'
                  }`}
                >
                  {t(`crush.gender.${opt}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.age')}</label>
            <input
              type="number"
              min={18}
              max={80}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.country')}</label>
            <CountrySelect value={countryCode} onChange={setCountryCode} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.city')}</label>
            <input
              type="text"
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.marital_status')}</label>
            <select
              value={maritalStatus}
              onChange={(e) => setMaritalStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              {MARITAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`crush.marital.${opt}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold">{t('crush.fields.looking_for')}</label>
            <select
              value={lookingFor}
              onChange={(e) => setLookingFor(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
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
          <label className="text-xs font-bold">{t('crush.fields.bio')}</label>
          <textarea
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {INTEREST_PRESETS.map((tag) => {
            const active = interests.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleInterest(tag)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  active
                    ? 'bg-rose-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="text"
            maxLength={160}
            value={icebreakerQuestion}
            onChange={(e) => setIcebreakerQuestion(e.target.value)}
            placeholder={t('crush.fields.icebreaker_q_placeholder')}
            className="rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="text"
            maxLength={240}
            value={icebreakerAnswer}
            onChange={(e) => setIcebreakerAnswer(e.target.value)}
            placeholder={t('crush.fields.icebreaker_a_placeholder')}
            className="rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          <span>{t('save_changes')}</span>
        </button>
      </form>

      {/* Account Controls */}
      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t('crush.settings.controls_title')}
        </h3>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={togglingPause}
            onClick={handleTogglePause}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold transition ${
              card?.is_paused
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
          >
            {card?.is_paused ? (
              <PlayCircle className="h-4 w-4" />
            ) : (
              <PauseCircle className="h-4 w-4" />
            )}
            <span>
              {card?.is_paused
                ? t('crush.settings.resume_card')
                : t('crush.settings.pause_card')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetPasses}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{t('crush.discover.reset_passes')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setWipeConfirmOpen(true)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
        >
          <ShieldAlert className="h-4 w-4" />
          <span>{t('crush.settings.delete_game_card')}</span>
        </button>
      </section>

      <ConfirmDialog
        open={wipeConfirmOpen}
        onOpenChange={setWipeConfirmOpen}
        title={t('crush.settings.delete_confirm_title')}
        description={t('crush.settings.delete_confirm_desc')}
        confirmLabel={t('crush.settings.delete_game_card')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={wiping}
        onConfirm={handleWipePermanent}
      />
    </div>
  );
}

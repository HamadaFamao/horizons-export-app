import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Flame,
  Lock,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Loader2,
  ImagePlus,
} from 'lucide-react';
import CountrySelect from '@/components/CountrySelect';
import { uploadGamePhoto, upsertCrushProfile } from '@/lib/crushApi';
import { toast } from '@/components/ui/use-toast';
import {
  GOAL_OPTIONS,
  INTEREST_PRESETS,
  MARITAL_OPTIONS,
  SAFE_FALLBACK_PHOTO,
} from './crushConstants';

export default function CrushOnboarding({ initialOnboarding, onCompleted }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const fileRef = useRef(null);

  const playerId = initialOnboarding?.player_id;
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState(initialOnboarding?.suggested_gender || 'male');
  const [age, setAge] = useState(String(initialOnboarding?.suggested_age || 26));
  const [countryCode, setCountryCode] = useState(initialOnboarding?.suggested_country || 'NO');
  const [city, setCity] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('single');
  const [lookingFor, setLookingFor] = useState('serious');
  const [bio, setBio] = useState('');
  const [icebreakerQuestion, setIcebreakerQuestion] = useState('');
  const [icebreakerAnswer, setIcebreakerAnswer] = useState('');
  const [interests, setInterests] = useState(['Coffee', 'Travel']);
  const [lockExtraDefault, setLockExtraDefault] = useState(true);
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const toggleInterest = (tag) => {
    setInterests((prev) => {
      if (prev.includes(tag)) return prev.filter((item) => item !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  const handleFileChange = async (e) => {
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
      toast({
        title: t('common.error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveDraftPhoto = (idx) => {
    if (photos.length <= 1) {
      toast({
        title: t('crush.errors.min_one_photo_title'),
        description: t('crush.errors.min_one_photo_desc'),
        variant: 'destructive',
      });
      return;
    }
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMakePrimary = (idx) => {
    if (idx <= 0 || idx >= photos.length) return;
    setPhotos((prev) => {
      const target = prev[idx];
      return [target, ...prev.filter((_, i) => i !== idx)];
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

    setSubmitting(true);
    try {
      const nextState = await upsertCrushProfile({
        display_name: cleanName,
        gender,
        age: Math.trunc(numericAge),
        country_code: countryCode,
        city: city.trim(),
        bio: bio.trim(),
        marital_status: maritalStatus,
        looking_for: lookingFor,
        interests,
        icebreaker_question: icebreakerQuestion.trim(),
        icebreaker_answer: icebreakerAnswer.trim(),
        lock_extra_photos_by_default: lockExtraDefault,
        photos,
      });
      toast({
        title: t('crush.toasts.card_created'),
        description: t('crush.toasts.card_created_desc'),
      });
      onCompleted?.(nextState);
    } catch (err) {
      const errCode = err?.message || '';
      toast({
        title: t('common.error'),
        description:
          errCode === 'min_one_photo_required'
            ? t('crush.errors.min_one_photo_register')
            : errCode,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="mx-auto max-w-2xl space-y-5 pb-12">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-rose-600 via-pink-600 to-amber-500 p-6 text-white shadow-xl">
        <div className="absolute -end-10 -top-10 h-40 w-40 rounded-full bg-white/15 blur-2xl" />
        <div className="relative flex flex-col gap-3">
          <div className="inline-flex w-fit items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur-md">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('crush.privacy_badge')}</span>
          </div>
          <h1 className="flex items-center gap-2 text-2xl font-black sm:text-3xl">
            <Flame className="h-7 w-7 fill-amber-200 text-amber-200" />
            <span>{t('crush.brand_name')}</span>
          </h1>
          <p className="text-sm leading-relaxed text-rose-50">{t('crush.onboarding.hero_copy')}</p>
          <div className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-3">
            <div className="flex items-center gap-2 rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <Lock className="h-4 w-4 shrink-0" />
              <span>{t('crush.onboarding.pillar_isolated')}</span>
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{t('crush.onboarding.pillar_free')}</span>
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <Camera className="h-4 w-4 shrink-0" />
              <span>{t('crush.onboarding.pillar_photo_control')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Onboarding Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-3xl border border-rose-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6"
      >
        {/* Mandatory Photos Section */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('crush.onboarding.photos_title')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('crush.onboarding.photos_hint')}
              </p>
            </div>
            <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {photos.length} / 6
            </span>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />

          <div className="grid grid-cols-3 gap-3">
            {photos.map((ph, idx) => (
              <div
                key={`${ph.photo_url}-${idx}`}
                className="group relative aspect-[3/4] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
              >
                <img
                  src={ph.photo_url}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                  }}
                  className="h-full w-full object-cover"
                />
                {idx === 0 ? (
                  <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                    <Star className="h-3 w-3 fill-white" />
                    {t('crush.common.primary')}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleMakePrimary(idx)}
                    className="absolute start-2 top-2 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-900"
                  >
                    {t('crush.common.make_primary')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveDraftPhoto(idx)}
                  aria-label={t('common.delete')}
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
                disabled={uploading || !playerId}
                onClick={() => fileRef.current?.click()}
                className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/60 p-3 text-center text-rose-700 transition hover:bg-rose-100/70 disabled:opacity-60 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-300"
              >
                {uploading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <ImagePlus className="h-6 w-6" />
                )}
                <span className="text-xs font-bold">
                  {uploading ? t('crush.common.uploading') : t('crush.onboarding.add_photo_btn')}
                </span>
              </button>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            <input
              type="checkbox"
              checked={lockExtraDefault}
              onChange={(e) => setLockExtraDefault(e.target.checked)}
              className="h-4 w-4 rounded accent-rose-600"
            />
            <span>{t('crush.privacy.lock_extra_photos_label')}</span>
          </label>
        </div>

        {/* Nickname & Gender */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.nickname')}
            </label>
            <input
              type="text"
              maxLength={40}
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('crush.fields.nickname_placeholder')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.gender')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {['male', 'female'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setGender(opt)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                    gender === opt
                      ? 'border-rose-500 bg-rose-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {t(`crush.gender.${opt}`)}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">{t('crush.fields.opposite_gender_note')}</p>
          </div>
        </div>

        {/* Age, Country, City */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.age')}
            </label>
            <input
              type="number"
              min={18}
              max={80}
              required
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.country')}
            </label>
            <CountrySelect value={countryCode} onChange={setCountryCode} />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.city')}
            </label>
            <input
              type="text"
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t('crush.fields.city_placeholder')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        {/* Marital Status & Goal */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.marital_status')}
            </label>
            <select
              value={maritalStatus}
              onChange={(e) => setMaritalStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            >
              {MARITAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`crush.marital.${opt}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {t('crush.fields.looking_for')}
            </label>
            <select
              value={lookingFor}
              onChange={(e) => setLookingFor(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            >
              {GOAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`crush.goals.${opt}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bio */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {t('crush.fields.bio')}
          </label>
          <textarea
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder={t('crush.fields.bio_placeholder')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        {/* Interests */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {t('crush.fields.interests')}
          </label>
          <div className="flex flex-wrap gap-2">
            {INTEREST_PRESETS.map((tag) => {
              const active = interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Icebreaker */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl bg-amber-50/70 p-4 dark:bg-amber-950/20 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-bold text-amber-900 dark:text-amber-200">
              {t('crush.fields.icebreaker_q')}
            </label>
            <input
              type="text"
              maxLength={160}
              value={icebreakerQuestion}
              onChange={(e) => setIcebreakerQuestion(e.target.value)}
              placeholder={t('crush.fields.icebreaker_q_placeholder')}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-base sm:text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-amber-900 dark:text-amber-200">
              {t('crush.fields.icebreaker_a')}
            </label>
            <input
              type="text"
              maxLength={240}
              value={icebreakerAnswer}
              onChange={(e) => setIcebreakerAnswer(e.target.value)}
              placeholder={t('crush.fields.icebreaker_a_placeholder')}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-base sm:text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || uploading}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 px-5 py-3.5 text-sm font-black text-white shadow-lg transition hover:opacity-95 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <UserPlus className="h-5 w-5" />
          )}
          <span>{t('crush.onboarding.submit_btn')}</span>
        </button>
      </form>
    </div>
  );
}

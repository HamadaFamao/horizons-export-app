import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Check, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { compressImage } from '@/utils/imageUtils';

export default function QualityWizard({ status, userId, onComplete, onLater }) {
  const { t, i18n } = useTranslation();
  const { signOut, refreshUserProfile } = useAuth();
  const [name, setName] = useState(status.name || '');
  const [photo, setPhoto] = useState(status.avatar_url || '');
  const [preview, setPreview] = useState(photo);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview(photo);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, photo]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim() || (!file && !photo)) {
      setErrorKey('missingFields');
      return;
    }
    setBusy(true);
    setErrorKey('');
    try {
      let avatar = photo;
      if (file) {
        const optimized = await compressImage(file);
        const path = `${userId}/quality-${crypto.randomUUID()}.jpg`;
        const { error: failure } = await supabase.storage
          .from('profile-photos')
          .upload(path, optimized, {
            upsert: false,
            contentType: 'image/jpeg',
            cacheControl: '3600',
          });
        if (failure) throw failure;
        avatar = supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
        setPhoto(avatar);
        setFile(null);
      }
      const values = { name: name.trim(), avatar_url: avatar };
      const query = status.profile_exists
        ? supabase.from('profiles').update(values).eq('id', userId)
        : supabase.from('profiles').insert({ id: userId, ...values });
      const { data, error: failure } = await query.select('id').single();
      if (failure || !data) throw failure || new Error('save_failed');
      await refreshUserProfile(userId);
      await onComplete();
    } catch {
      setErrorKey('saveFailed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      dir={i18n.dir()}
      className="min-h-[100dvh] bg-gradient-to-br from-rose-50 via-white to-sky-50 px-5 py-8 sm:py-14 grid place-items-center"
    >
      <section
        className="w-full max-w-md rounded-3xl border border-white bg-white/90 p-6 sm:p-9 shadow-xl shadow-rose-100/40"
        aria-labelledby="quality-title"
      >
        <img
          src="/branding/famo-mark-approved-transparent.png"
          alt={t('s4.system.qualityWizard.brandAlt')}
          className="h-20 w-20 object-contain mx-auto"
        />
        <h1 id="quality-title" className="mt-5 text-3xl font-bold text-slate-900">
          {t('s4.system.qualityWizard.title')}
        </h1>
        <p className="mt-3 text-slate-600 leading-relaxed">
          {t('s4.system.qualityWizard.subtitle')}
        </p>
        <form onSubmit={save} className="mt-7 space-y-5">
          <label className="flex min-h-28 cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-sky-200 bg-sky-50/50 p-4 focus-within:ring-2 focus-within:ring-sky-500 dark:border-sky-500/40 dark:bg-sky-950/30">
            {preview ? (
              <img
                src={preview}
                alt={t('s4.system.qualityWizard.yourPhotoAlt')}
                className="h-20 w-20 rounded-2xl object-cover"
              />
            ) : (
              <Camera className="h-12 w-12 text-sky-600 dark:text-cyan-400" aria-hidden="true" />
            )}
            <span className="font-medium text-sky-700 dark:text-cyan-300">
              {preview
                ? t('s4.system.qualityWizard.changePhoto')
                : t('s4.system.qualityWizard.uploadPhoto')}
            </span>
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (
                  !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) ||
                  f.size > 10 * 1024 * 1024
                ) {
                  setErrorKey('invalidPhoto');
                  return;
                }
                setFile(f);
                setErrorKey('');
              }}
            />
          </label>
          <label className="block font-medium text-slate-700">
            {t('s4.system.qualityWizard.displayNameLabel')}
            <input
              autoComplete="nickname"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
              className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-base focus:ring-2 focus:ring-rose-400"
            />
          </label>
          {errorKey && (
            <p role="alert" className="text-sm text-rose-700">
              {t(`s4.system.qualityWizard.errors.${errorKey}`)}
            </p>
          )}
          <button
            disabled={busy}
            className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-semibold text-white disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" size={18} />
            ) : (
              <Check size={18} />
            )}
            {t('s4.system.qualityWizard.saveAndContinue')}
          </button>
          {onLater && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onLater}
                className="w-full min-h-12 rounded-xl border px-4 py-3 text-slate-700"
              >
                {t('s4.system.qualityWizard.laterKeepBrowsing')}
              </button>
              <p className="text-xs leading-relaxed text-slate-500">
                {t('s4.system.qualityWizard.browseOnlyHint')}
              </p>
            </>
          )}
        </form>
        <button
          disabled={busy}
          onClick={signOut}
          className="mt-4 min-h-11 w-full text-sm text-slate-500 underline"
        >
          {t('s4.system.qualityWizard.signOut')}
        </button>
      </section>
    </main>
  );
}

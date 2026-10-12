import PrivateQualityWizard from '@/features/profile/PrivateQualityWizard';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Check, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { compressImage } from '@/utils/imageUtils';

export default function QualityWizard(props) {
  return props.profileAdapter ? <PrivateQualityWizard {...props}/> : <LegacyQualityWizard {...props}/>;
}
function LegacyQualityWizard({ status, userId, onComplete, onLater }) {
  const { i18n } = useTranslation();
  const ar = i18n.language.startsWith('ar');
  const { signOut, refreshUserProfile } = useAuth();
  const [name, setName] = useState(status.name || '');
  const [photo, setPhoto] = useState(status.avatar_url || '');
  const [preview, setPreview] = useState(photo);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!file) { setPreview(photo); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, photo]);
  async function save(event) {
    event.preventDefault(); if (busy) return;
    if (!name.trim() || (!file && !photo)) { setError(ar ? 'ضيف صورتك واسمك علشان نكمّل.' : 'Add your photo and display name to continue.'); return; }
    setBusy(true); setError('');
    try {
      let avatar = photo;
      if (file) {
        const optimized = await compressImage(file);
        const path = `${userId}/quality-${crypto.randomUUID()}.jpg`;
        const { error: failure } = await supabase.storage.from('profile-photos').upload(path, optimized, { upsert: false, contentType: 'image/jpeg', cacheControl: '3600' });
        if (failure) throw failure;
        avatar = supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
        setPhoto(avatar); setFile(null); // Reuse a successful upload on save retry.
      }
      const values = { name: name.trim(), avatar_url: avatar };
      const query = status.profile_exists ? supabase.from('profiles').update(values).eq('id', userId) : supabase.from('profiles').insert({ id: userId, ...values });
      const { data, error: failure } = await query.select('id').single();
      if (failure || !data) throw failure || new Error('save_failed');
      await refreshUserProfile(userId); await onComplete();
    } catch { setError(ar ? 'الصورة أو الاسم ما اتحفظوش لسه. اتأكد من الاتصال وحاول تاني، بياناتك القديمة محفوظة.' : 'We could not save your photo and name yet. Check your connection and try again. Your existing details are safe.'); }
    finally { setBusy(false); }
  }
  return <main dir={ar ? 'rtl' : 'ltr'} className="min-h-[100dvh] bg-gradient-to-br from-rose-50 via-white to-sky-50 px-5 py-8 sm:py-14 grid place-items-center">
    <section className="w-full max-w-md rounded-3xl border border-white bg-white/90 p-6 sm:p-9 shadow-xl shadow-rose-100/40" aria-labelledby="quality-title">
      <img src="/branding/logo-primary.png" alt="Famo" className="h-20 w-20 object-contain mx-auto" />
      <h1 id="quality-title" className="mt-5 text-3xl font-bold text-slate-900">{ar ? 'أهلًا بيك في Famo' : 'Welcome to Famo'}</h1>
      <p className="mt-3 text-slate-600 leading-relaxed">{ar ? 'خلّينا نكمّل بروفايلك. صورتك واسمك بيساعدوا أصحابك يعرفوك ويحسّوا إنهم قريبين منك.' : 'Let’s finish your profile. A photo and display name help your friends recognize you and feel connected.'}</p>
      <form onSubmit={save} className="mt-7 space-y-5">
        <label className="flex min-h-28 cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-rose-200 bg-rose-50/50 p-4 focus-within:ring-2 focus-within:ring-rose-500">
          {preview ? <img src={preview} alt={ar ? 'صورتك' : 'Your photo'} className="h-20 w-20 rounded-2xl object-cover" /> : <Camera className="h-12 w-12 text-rose-500" aria-hidden="true" />}
          <span className="font-medium text-rose-700">{preview ? (ar ? 'غيّر الصورة' : 'Change photo') : (ar ? 'اختار صورتك' : 'Upload photo')}</span>
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (!f) return; if (!['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024) { setError(ar ? 'اختار صورة JPG أو PNG أو WebP أصغر من 10 MB.' : 'Choose a JPG, PNG or WebP photo under 10 MB.'); return; } setFile(f); setError(''); }} />
        </label>
        <label className="block font-medium text-slate-700">{ar ? 'الاسم اللي أصحابك هيشوفوه' : 'Display name'}<input autoComplete="nickname" required maxLength={120} value={name} onChange={e => setName(e.target.value)} disabled={busy} className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-base focus:ring-2 focus:ring-rose-400" /></label>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button disabled={busy} className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-semibold text-white disabled:opacity-60">{busy ? <Loader2 className="animate-spin motion-reduce:animate-none" size={18} /> : <Check size={18} />}{ar ? 'احفظ وكمّل' : 'Save and continue'}</button>
        {onLater && <><button type="button" disabled={busy} onClick={onLater} className="w-full min-h-12 rounded-xl border px-4 py-3 text-slate-700">{ar ? 'لاحقًا، هتصفح دلوقتي' : 'Later — keep browsing'}</button><p className="text-xs leading-relaxed text-slate-500">{ar ? 'تقدر تتصفح. النشر وإنشاء الغرف والمشاركة في العيلة هيفتحوا بعد إضافة الصورة والاسم.' : 'You can browse now. Complete your profile to publish, create rooms and participate in your Family.'}</p></>}
      </form>
      <button disabled={busy} onClick={signOut} className="mt-4 min-h-11 w-full text-sm text-slate-500 underline">{ar ? 'تسجيل الخروج' : 'Sign out'}</button>
    </section>
  </main>;
}

import React, { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Loader2, LogOut, ShieldCheck, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { TEMP_PROFILE_CARTOON_URL, profileNeedsRealAvatar } from '@/lib/avatarPolicy';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

const EXEMPT_PATH_PREFIXES = [
  '/auth',
  '/login',
  '/signup',
  '/privacy',
  '/terms',
  '/data-deletion',
  '/contact',
  '/deck',
  '/decks',
  '/presentations',
];

const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

export default function MandatoryAvatarGate() {
  const { session, user, loading, isHydrating, refreshUserProfile, signOut } = useAuth();
  const location = useLocation();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const inputRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const authUserId = session?.user?.id || null;
  const pathname = location.pathname || '/';
  const isExempt = EXEMPT_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // Only enforce once profile has finished loading for the authenticated user
  const profileLoadedForSession = Boolean(authUserId && user?.id === authUserId);
  const mustUpload =
    !loading &&
    !isHydrating &&
    !isExempt &&
    profileLoadedForSession &&
    profileNeedsRealAvatar(user);

  if (!mustUpload) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      toast({
        title: isAr ? 'نوع ملف غير صالح' : 'Invalid file type',
        description: isAr ? 'يرجى اختيار صورة (JPG, PNG, WebP).' : 'Please select an image file (JPG, PNG, WebP).',
        variant: 'destructive',
      });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast({
        title: isAr ? 'حجم الصورة كبير' : 'Image too large',
        description: isAr ? 'الحد الأقصى لحجم الصورة هو 10 ميجابايت.' : 'Maximum image size is 10 MB.',
        variant: 'destructive',
      });
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSaveAvatar = async () => {
    if (!selectedFile || !authUserId || uploading) return;
    setUploading(true);
    try {
      const extMatch = (selectedFile.name || '').match(/\.([a-zA-Z0-9]+)$/);
      const rawExt = extMatch ? extMatch[1].toLowerCase() : 'jpg';
      const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
      const filePath = `${authUserId}/avatar-${Date.now()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(filePath, selectedFile, {
          cacheControl: '3600',
          contentType: selectedFile.type || 'image/jpeg',
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: pubData } = supabase.storage.from('profile-photos').getPublicUrl(filePath);
      const avatarUrl = pubData?.publicUrl;
      if (!avatarUrl) throw new Error('public_url_missing');

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl, avatar_is_placeholder: false })
        .eq('id', authUserId);
      if (updateError) throw updateError;

      // Also save in user's photos table if not already present so gallery stays consistent
      await supabase
        .from('photos')
        .insert({ user_id: authUserId, profile_id: authUserId, url: avatarUrl, is_primary: true })
        .then(() => {})
        .catch(() => {});

      await refreshUserProfile(authUserId);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      setSelectedFile(null);

      toast({
        title: isAr ? 'تم تحديث صورتك الشخصية بنجاح' : 'Profile photo updated',
        description: isAr ? 'أهلاً بك في فامو!' : 'Welcome to Famo!',
      });
    } catch (err) {
      console.error('[MandatoryAvatarGate] upload failed:', err);
      toast({
        title: isAr ? 'تعذر رفع الصورة' : 'Could not upload photo',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-avatar-title"
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-white/15 dark:bg-[#111522] dark:text-white space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isAr ? 'خطوة إلزامية للمتابعة' : 'Required to continue'}</span>
          </div>
          <h2 id="mandatory-avatar-title" className="text-xl font-black">
            {isAr ? 'أضف صورة لحسابك للمتابعة' : 'Add your profile photo to continue'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-white/70 leading-relaxed">
            {isAr
              ? 'تم وضع صورة كارتونية مؤقتة لحسابك. لبدء استخدام فامو أو إكمال تسجيل الدخول، يرجى رفع صورة شخصية حقيقية لحسابك.'
              : 'A temporary cartoon avatar is currently shown on your account. Please upload a profile photo to enter Famo.'}
          </p>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="relative h-32 w-32 rounded-full border-4 border-sky-200 bg-slate-100 overflow-hidden shadow-md hover:border-sky-400 transition dark:border-sky-400/40 dark:bg-white/5 group"
          >
            <img
              src={previewUrl || TEMP_PROFILE_CARTOON_URL}
              alt={isAr ? 'صورة الحساب' : 'Profile preview'}
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-slate-900/65 py-1.5 text-[11px] font-bold text-white flex items-center justify-center gap-1">
              <Camera className="w-3.5 h-3.5" />
              {previewUrl ? (isAr ? 'تغيير' : 'Change') : isAr ? 'اختر صورة' : 'Choose'}
            </span>
          </button>

          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />

          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="w-full border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
          >
            <Upload className="w-4 h-4 me-2" />
            {selectedFile
              ? isAr
                ? 'اختيار صورة أخرى'
                : 'Choose a different photo'
              : isAr
                ? 'رفع صورة من جهازك'
                : 'Upload photo from device'}
          </Button>
        </div>

        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={handleSaveAvatar}
            className="w-full h-11 bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin me-2" />
                {isAr ? 'جارٍ الرفع والحفظ...' : 'Uploading...'}
              </>
            ) : isAr ? (
              'حفظ الصورة والدخول للتطبيق'
            ) : (
              'Save Photo & Enter Famo'
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            disabled={uploading || signingOut}
            onClick={handleSignOut}
            className="w-full text-xs text-slate-500 hover:text-slate-800 dark:text-white/60 dark:hover:text-white"
          >
            {signingOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
            ) : (
              <LogOut className="w-3.5 h-3.5 me-1.5" />
            )}
            {isAr ? 'تسجيل الخروج' : 'Sign out'}
          </Button>
        </div>
      </div>
    </div>
  );
}

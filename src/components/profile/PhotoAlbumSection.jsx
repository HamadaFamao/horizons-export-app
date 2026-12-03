import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  MoreVertical,
  Send,
  Share2,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import FamoEmptyState from '@/components/FamoEmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const ContentShareDialog = lazy(() => import('@/components/ContentShareDialog'));

const VISIBILITY_OPTIONS = [
  {
    key: 'public',
    Icon: Globe,
    labelAr: 'عام',
    labelEn: 'Public',
    descAr: 'يظهر للجميع في ملفك والصفحة الرئيسية',
    descEn: 'Visible to everyone on your profile and feed',
  },
  {
    key: 'friends',
    Icon: Users,
    labelAr: 'الأصدقاء فقط',
    labelEn: 'Friends only',
    descAr: 'يظهر للمتابعين المتبادلين (الأصدقاء) فقط',
    descEn: 'Visible only to mutual connections (friends)',
  },
  {
    key: 'private',
    Icon: Lock,
    labelAr: 'خاص (أنا فقط)',
    labelEn: 'Private (Only me)',
    descAr: 'يظهر لك وحدك داخل ألبومك ولا يُنشر للعامة',
    descEn: 'Only visible to you in your album',
  },
];

function resolvePhotoVisibility(photo) {
  if (photo?.visibility === 'friends' || photo?.visibility === 'private' || photo?.visibility === 'public') {
    return photo.visibility;
  }
  return photo?.is_public === false ? 'private' : 'public';
}

export default function PhotoAlbumSection({
  userId,
  photos = [],
  onPhotosChange,
  avatarUrl = null,
  onAvatarUpdated,
  canManagePhotos = false,
  onOpenLightbox,
}) {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const fileInputRef = useRef(null);
  const [uploadDraft, setUploadDraft] = useState(null); // { files: File[], previews: string[], caption, visibility, publishToFeed }
  const [uploading, setUploading] = useState(false);

  const [avatarConfirmPhoto, setAvatarConfirmPhoto] = useState(null);
  const [publishAvatarPost, setPublishAvatarPost] = useState(true);
  const [settingAvatarId, setSettingAvatarId] = useState(null);

  const [publishDraftPhoto, setPublishDraftPhoto] = useState(null);
  const [publishCaption, setPublishCaption] = useState('');
  const [publishVisibility, setPublishVisibility] = useState('public');
  const [publishingPost, setPublishingPost] = useState(false);

  const [privacyPhoto, setPrivacyPhoto] = useState(null);
  const [privacySelection, setPrivacySelection] = useState('public');
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const [deleteConfirmPhoto, setDeleteConfirmPhoto] = useState(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);

  const [sharePostId, setSharePostId] = useState(null);

  useEffect(() => {
    return () => {
      uploadDraft?.previews?.forEach((src) => {
        try {
          URL.revokeObjectURL(src);
        } catch {
          /* ignore */
        }
      });
    };
  }, [uploadDraft]);

  const closeUploadDraft = () => {
    if (uploading) return;
    setUploadDraft((prev) => {
      prev?.previews?.forEach((src) => {
        try {
          URL.revokeObjectURL(src);
        } catch {
          /* ignore */
        }
      });
      return null;
    });
  };

  const handleFileChange = (event) => {
    const picked = Array.from(event.target.files || []).filter((f) => f.type?.startsWith('image/'));
    event.target.value = '';
    if (!picked.length) return;
    const previews = picked.map((f) => URL.createObjectURL(f));
    setUploadDraft({
      files: picked,
      previews,
      caption: '',
      visibility: 'public',
      publishToFeed: true,
    });
  };

  const handleConfirmUpload = async () => {
    if (!uploadDraft?.files?.length || !userId || uploading) return;
    setUploading(true);
    try {
      const uploadedRows = [];
      for (let i = 0; i < uploadDraft.files.length; i += 1) {
        const file = uploadDraft.files[i];
        const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
        const filePath = `photos/${userId}/${userId}-${Date.now()}-${i}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('profile-photos')
          .upload(filePath, file, { contentType: file.type, upsert: false });
        if (uploadErr) continue;

        const { data: pubData } = supabase.storage.from('profile-photos').getPublicUrl(filePath);
        if (pubData?.publicUrl) {
          uploadedRows.push({
            user_id: userId,
            url: pubData.publicUrl,
            caption: uploadDraft.caption.trim() || null,
            visibility: uploadDraft.visibility,
            is_public: uploadDraft.visibility === 'public',
            is_primary: false,
          });
        }
      }

      if (!uploadedRows.length) {
        throw new Error(isAr ? 'تعذر رفع الصور، حاول مرة أخرى.' : 'Could not upload photos. Please try again.');
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('photos')
        .insert(uploadedRows)
        .select('*');
      if (insertErr) throw insertErr;

      let finalPhotos = inserted || [];
      let publishedFeedCount = 0;

      if (uploadDraft.publishToFeed && uploadDraft.visibility !== 'private') {
        const synced = [];
        for (const row of finalPhotos) {
          const { data: pubRes, error: rpcErr } = await supabase.rpc('publish_album_photo_post', {
            p_photo_id: row.id,
            p_activity_type: 'new_photo',
            p_caption: uploadDraft.caption.trim() || null,
            p_visibility: uploadDraft.visibility,
          });
          if (!rpcErr && pubRes?.success && pubRes?.post_id) {
            publishedFeedCount += 1;
            synced.push({ ...row, linked_post_id: pubRes.post_id });
          } else {
            synced.push(row);
          }
        }
        finalPhotos = synced;
      }

      onPhotosChange?.((prev) => [...finalPhotos, ...prev]);
      if (publishedFeedCount > 0) {
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      }

      toast({
        title: isAr ? 'تم رفع الصور بنجاح' : 'Photos uploaded',
        description:
          publishedFeedCount > 0
            ? isAr
              ? `تم إضافة ${finalPhotos.length} صورة ونشرها في صفحتك والصفحة الرئيسية.`
              : `Added ${finalPhotos.length} photo(s) and shared to your profile and home feed.`
            : isAr
              ? `تم حفظ ${finalPhotos.length} صورة في ألبومك.`
              : `Saved ${finalPhotos.length} photo(s) to your album.`,
      });

      setUploading(false);
      setUploadDraft((prev) => {
        prev?.previews?.forEach((src) => {
          try {
            URL.revokeObjectURL(src);
          } catch {
            /* ignore */
          }
        });
        return null;
      });
    } catch (err) {
      setUploading(false);
      toast({
        title: isAr ? 'فشل رفع الصور' : 'Upload failed',
        description: err?.message || (isAr ? 'حدث خطأ أثناء رفع الصور.' : 'An error occurred while uploading.'),
        variant: 'destructive',
      });
    }
  };

  const handleConfirmSetAvatar = async () => {
    const target = avatarConfirmPhoto;
    if (!target || !userId || settingAvatarId) return;
    setSettingAvatarId(target.id);
    try {
      const { error: profErr } = await supabase
        .from('profiles')
        .update({ avatar_url: target.url })
        .eq('id', userId);
      if (profErr) throw profErr;

      let updatedLinkedPostId = target.linked_post_id || null;
      if (publishAvatarPost) {
        const { data: pubRes } = await supabase.rpc('publish_avatar_update_post', {
          p_avatar_url: target.url,
          p_caption: target.caption || null,
          p_photo_id: target.id,
        });
        if (pubRes?.post_id && !updatedLinkedPostId) {
          updatedLinkedPostId = pubRes.post_id;
        }
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      }

      onPhotosChange?.((prev) =>
        prev.map((p) =>
          p.id === target.id
            ? {
                ...p,
                is_primary: true,
                linked_post_id: updatedLinkedPostId || p.linked_post_id,
              }
            : { ...p, is_primary: false }
        )
      );
      onAvatarUpdated?.(target.url);
      setAvatarConfirmPhoto(null);

      toast({
        title: isAr ? 'تم تحديث صورة البروفايل' : 'Profile photo updated',
        description: publishAvatarPost
          ? isAr
            ? 'تم نشر تحديث صورتك الشخصية على ملفك والصفحة الرئيسية.'
            : 'Published your profile photo update to your feed.'
          : undefined,
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحديث الصورة' : 'Update failed',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setSettingAvatarId(null);
    }
  };

  const handleConfirmPublishPost = async () => {
    const target = publishDraftPhoto;
    if (!target || publishingPost) return;
    setPublishingPost(true);
    try {
      const { data: pubRes, error } = await supabase.rpc('publish_album_photo_post', {
        p_photo_id: target.id,
        p_activity_type: 'new_photo',
        p_caption: publishCaption.trim(),
        p_visibility: publishVisibility,
      });
      if (error || pubRes?.success === false) {
        throw new Error(error?.message || pubRes?.error || 'publish_failed');
      }

      onPhotosChange?.((prev) =>
        prev.map((p) =>
          p.id === target.id
            ? {
                ...p,
                visibility: publishVisibility,
                is_public: publishVisibility === 'public',
                caption: publishCaption.trim() || p.caption,
                linked_post_id: pubRes.post_id,
              }
            : p
        )
      );
      window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      setPublishDraftPhoto(null);
      toast({
        title: isAr ? 'تم نشر الصورة كمنشور' : 'Published to feed',
        description: isAr
          ? 'ظهرت الصورة الآن كمنشور في ملفك والصفحة الرئيسية.'
          : 'Your photo is now live on your profile and home feed.',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر النشر' : 'Could not publish',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setPublishingPost(false);
    }
  };

  const handleSavePrivacy = async () => {
    const target = privacyPhoto;
    if (!target || savingPrivacy) return;
    setSavingPrivacy(true);
    try {
      const { data, error } = await supabase.rpc('update_album_photo_visibility', {
        p_photo_id: target.id,
        p_visibility: privacySelection,
      });
      if (error || data?.success === false) {
        throw new Error(error?.message || data?.error || 'update_failed');
      }

      onPhotosChange?.((prev) =>
        prev.map((p) =>
          p.id === target.id
            ? { ...p, visibility: privacySelection, is_public: privacySelection === 'public' }
            : p
        )
      );
      if (target.linked_post_id) {
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      }
      setPrivacyPhoto(null);
      toast({
        title: isAr ? 'تم تحديث الخصوصية' : 'Privacy updated',
        description: target.linked_post_id
          ? isAr
            ? 'تمت مزامنة خصوصية المنشور المرتبط تلقائياً.'
            : 'Linked feed post privacy was synced automatically.'
          : undefined,
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تغيير الخصوصية' : 'Update failed',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSharePhoto = async (photo) => {
    if (photo?.linked_post_id) {
      setSharePostId(photo.linked_post_id);
      return;
    }
    const shareUrl = photo?.url || window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: isAr ? 'صورة على فامو' : 'Photo on Famo',
          url: shareUrl,
        });
        return;
      } catch {
        /* fallback to clipboard */
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({
        title: isAr ? 'تم نسخ رابط الصورة' : 'Photo link copied',
      });
    } catch {
      toast({
        title: isAr ? 'تعذر نسخ الرابط' : 'Could not copy link',
        variant: 'destructive',
      });
    }
  };

  const handleConfirmDelete = async () => {
    const target = deleteConfirmPhoto;
    if (!target || deletingPhoto) return;
    setDeletingPhoto(true);
    try {
      const { data, error } = await supabase.rpc('delete_album_photo', {
        p_photo_id: target.id,
      });
      if (error || data?.success === false) {
        throw new Error(error?.message || data?.error || 'delete_failed');
      }

      onPhotosChange?.((prev) => prev.filter((p) => p.id !== target.id));
      if (data?.cleared_avatar || avatarUrl === target.url) {
        onAvatarUpdated?.(null);
      }
      if (target.linked_post_id) {
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      }
      setDeleteConfirmPhoto(null);
      toast({
        title: isAr ? 'تم حذف الصورة' : 'Photo deleted',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حذف الصورة' : 'Delete failed',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setDeletingPhoto(false);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {photos.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {isAr ? 'ألبوم الصور' : 'Photo Album'}
              </h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
                {photos.length}
              </span>
            </div>

            {canManagePhotos && (
              <Button
                type="button"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold shadow-sm hover:opacity-95"
              >
                <ImagePlus className="me-1.5 h-4 w-4" />
                {isAr ? 'إضافة صور' : 'Add Photos'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo, photoIndex) => {
              const vis = resolvePhotoVisibility(photo);
              const isCurrentAvatar = Boolean(avatarUrl && photo.url === avatarUrl);
              return (
                <div
                  key={photo.id}
                  className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 shadow-xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => onOpenLightbox?.(photoIndex)}
                    className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    aria-label={isAr ? `عرض الصورة ${photoIndex + 1}` : `View photo ${photoIndex + 1}`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption || (isAr ? 'صورة الألبوم' : 'Album photo')}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  </button>

                  {/* Subtle top-start badge only for current avatar or restricted visibility */}
                  <div className="pointer-events-none absolute start-2 top-2 z-10 flex flex-wrap gap-1">
                    {isCurrentAvatar && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm">
                        <UserCheck className="h-3 w-3" />
                        {isAr ? 'البروفايل' : 'Profile'}
                      </span>
                    )}
                    {vis === 'private' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                        <Lock className="h-3 w-3" />
                        {isAr ? 'خاص' : 'Private'}
                      </span>
                    )}
                    {vis === 'friends' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                        <Users className="h-3 w-3" />
                        {isAr ? 'أصدقاء' : 'Friends'}
                      </span>
                    )}
                  </div>

                  {/* Corner Professional Actions Menu */}
                  {canManagePhotos && (
                    <div className="absolute end-2 top-2 z-20">
                      <DropdownMenu modal={false} dir={isRtl ? 'rtl' : 'ltr'}>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            onClick={(e) => e.stopPropagation()}
                            aria-label={isAr ? 'خيارات الصورة' : 'Photo actions'}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white shadow-md backdrop-blur-md transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          onClick={(e) => e.stopPropagation()}
                          className="z-[95] w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <DropdownMenuItem
                            disabled={isCurrentAvatar || settingAvatarId === photo.id}
                            onSelect={() => {
                              setPublishAvatarPost(true);
                              setAvatarConfirmPhoto(photo);
                            }}
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-rose-50 focus:text-rose-700 dark:focus:bg-rose-950/40 dark:focus:text-rose-200"
                          >
                            <UserCheck className="h-4 w-4 text-rose-500" />
                            <span>
                              {isCurrentAvatar
                                ? isAr
                                  ? 'صورة البروفايل الحالية'
                                  : 'Current Profile Photo'
                                : isAr
                                  ? 'تعيين كصورة للبروفايل'
                                  : 'Set as Profile Photo'}
                            </span>
                          </DropdownMenuItem>

                          {photo.linked_post_id ? (
                            <DropdownMenuItem
                              onSelect={() => navigate(`/post/${photo.linked_post_id}`)}
                              className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-slate-100 dark:focus:bg-slate-800"
                            >
                              <ExternalLink className="h-4 w-4 text-indigo-500" />
                              <span>{isAr ? 'عرض المنشور المرتبط' : 'View Linked Post'}</span>
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onSelect={() => {
                                setPublishCaption(photo.caption || '');
                                setPublishVisibility(vis === 'private' ? 'public' : vis);
                                setPublishDraftPhoto(photo);
                              }}
                              className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-slate-100 dark:focus:bg-slate-800"
                            >
                              <Send className="h-4 w-4 text-emerald-500" />
                              <span>{isAr ? 'نشر كمنشور' : 'Publish as Post'}</span>
                            </DropdownMenuItem>
                          )}

                          <DropdownMenuItem
                            onSelect={() => {
                              setPrivacySelection(vis);
                              setPrivacyPhoto(photo);
                            }}
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-slate-100 dark:focus:bg-slate-800"
                          >
                            {vis === 'private' ? (
                              <Lock className="h-4 w-4 text-amber-500" />
                            ) : vis === 'friends' ? (
                              <Users className="h-4 w-4 text-sky-500" />
                            ) : (
                              <Globe className="h-4 w-4 text-sky-500" />
                            )}
                            <span>{isAr ? 'تغيير الخصوصية' : 'Privacy Settings'}</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onSelect={() => handleSharePhoto(photo)}
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-slate-100 dark:focus:bg-slate-800"
                          >
                            <Share2 className="h-4 w-4 text-cyan-500" />
                            <span>{isAr ? 'مشاركة الصورة' : 'Share Photo'}</span>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator className="my-1" />

                          <DropdownMenuItem
                            onSelect={() => setDeleteConfirmPhoto(photo)}
                            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 focus:bg-red-50 focus:text-red-700 dark:text-red-400 dark:focus:bg-red-950/40 dark:focus:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>{isAr ? 'حذف الصورة' : 'Delete Photo'}</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <FamoEmptyState
            title={isAr ? 'لا توجد صور في ألبومك بعد' : 'No photos in your album yet'}
          >
            {isAr
              ? 'أضف صورك المفضلة ليتم عرضها بشكل منظم ويمكنك مشاركتها في الصفحة الرئيسية أو تعيينها كصورة للبروفايل.'
              : 'Add photos to organize your album, share to your home feed, or set your profile picture.'}
          </FamoEmptyState>

          {canManagePhotos && (
            <div className="flex justify-center">
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 px-6 py-2.5 text-white font-bold shadow-md hover:opacity-95"
              >
                <ImagePlus className="me-2 h-4 w-4" />
                {isAr ? 'رفع صور جديدة' : 'Upload New Photos'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Upload Draft Modal (Preview + Caption + Privacy + Auto-Publish Toggle) */}
      <Dialog open={Boolean(uploadDraft)} onOpenChange={(next) => !next && closeUploadDraft()}>
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-md rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'رفع صور إلى الألبوم' : 'Upload Album Photos'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'اختر الخصوصية وأضف وصفاً اختيارياً قبل النشر.'
                : 'Choose privacy and add an optional caption before uploading.'}
            </DialogDescription>
          </DialogHeader>

          {uploadDraft && (
            <div className="space-y-4">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {uploadDraft.previews.map((src, idx) => (
                  <img
                    key={idx}
                    src={src}
                    alt=""
                    className="h-24 w-24 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                  />
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'وصف الصورة (اختياري)' : 'Caption (optional)'}
                </label>
                <Input
                  value={uploadDraft.caption}
                  onChange={(e) =>
                    setUploadDraft((prev) => (prev ? { ...prev, caption: e.target.value } : prev))
                  }
                  placeholder={isAr ? 'اكتب تعليقاً يظهر مع الصورة...' : 'Write a caption...'}
                  dir="auto"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'الخصوصية' : 'Privacy'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {VISIBILITY_OPTIONS.map(({ key, Icon, labelAr, labelEn }) => {
                    const active = uploadDraft.visibility === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setUploadDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  visibility: key,
                                  publishToFeed: key === 'private' ? false : key === 'public' ? true : prev.publishToFeed,
                                }
                              : prev
                          )
                        }
                        className={cn(
                          'flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition',
                          active
                            ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-200'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{isAr ? labelAr : labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {uploadDraft.visibility !== 'private' && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={uploadDraft.publishToFeed}
                    onChange={(e) =>
                      setUploadDraft((prev) =>
                        prev ? { ...prev, publishToFeed: e.target.checked } : prev
                      )
                    }
                    className="h-4 w-4 rounded accent-rose-500"
                  />
                  <span>
                    {isAr
                      ? 'نشر كمنشور في صفحتي والصفحة الرئيسية (مع الإعجاب والتعليقات)'
                      : 'Publish as a post on my profile and home feed'}
                  </span>
                </label>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={closeUploadDraft} disabled={uploading}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              onClick={handleConfirmUpload}
              disabled={uploading}
              className="bg-rose-500 hover:bg-rose-600 text-white font-bold"
            >
              {uploading ? (
                <>
                  <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                  {isAr ? 'جاري الرفع...' : 'Uploading...'}
                </>
              ) : isAr ? (
                'رفع وحفظ'
              ) : (
                'Upload & Save'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set as Profile Photo Confirmation Dialog */}
      <Dialog
        open={Boolean(avatarConfirmPhoto)}
        onOpenChange={(next) => !next && !settingAvatarId && setAvatarConfirmPhoto(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-sm rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'تعيين كصورة للبروفايل' : 'Set as Profile Photo'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'سيتم تحديث صورتك الشخصية الحالية في التطبيق فوراً.'
                : 'Your profile avatar across Famo will be updated immediately.'}
            </DialogDescription>
          </DialogHeader>

          {avatarConfirmPhoto && (
            <div className="space-y-3">
              <div className="flex justify-center">
                <img
                  src={avatarConfirmPhoto.url}
                  alt=""
                  className="h-28 w-28 rounded-full border-4 border-rose-200 object-cover shadow-md"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={publishAvatarPost}
                  onChange={(e) => setPublishAvatarPost(e.target.checked)}
                  className="h-4 w-4 rounded accent-rose-500"
                />
                <span>
                  {isAr
                    ? 'نشر إعلان تحديث صورة البروفايل في الصفحة الرئيسية'
                    : 'Share profile photo update to your home feed'}
                </span>
              </label>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setAvatarConfirmPhoto(null)}
              disabled={Boolean(settingAvatarId)}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              onClick={handleConfirmSetAvatar}
              disabled={Boolean(settingAvatarId)}
              className="bg-rose-500 hover:bg-rose-600 text-white font-bold"
            >
              {settingAvatarId ? (
                <>
                  <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                  {isAr ? 'جاري التحديث...' : 'Updating...'}
                </>
              ) : isAr ? (
                'تأكيد التحديث'
              ) : (
                'Confirm'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish Photo as Post Dialog */}
      <Dialog
        open={Boolean(publishDraftPhoto)}
        onOpenChange={(next) => !next && !publishingPost && setPublishDraftPhoto(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-md rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'نشر الصورة كمنشور' : 'Publish Photo as Post'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'ستظهر هذه الصورة كمنشور مستقل مع أزرار الإعجاب والتعليق والمشاركة.'
                : 'This photo will appear as a post with full likes, comments, and shares.'}
            </DialogDescription>
          </DialogHeader>

          {publishDraftPhoto && (
            <div className="space-y-3">
              <img
                src={publishDraftPhoto.url}
                alt=""
                className="max-h-48 w-full rounded-xl object-cover"
              />
              <Input
                value={publishCaption}
                onChange={(e) => setPublishCaption(e.target.value)}
                placeholder={isAr ? 'أضف وصفاً للمنشور (اختياري)...' : 'Add a caption (optional)...'}
                dir="auto"
              />
              <div className="grid grid-cols-2 gap-2">
                {VISIBILITY_OPTIONS.filter((v) => v.key !== 'private').map(
                  ({ key, Icon, labelAr, labelEn }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPublishVisibility(key)}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition',
                        publishVisibility === key
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{isAr ? labelAr : labelEn}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setPublishDraftPhoto(null)}
              disabled={publishingPost}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              onClick={handleConfirmPublishPost}
              disabled={publishingPost}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {publishingPost ? (
                <>
                  <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                  {isAr ? 'جاري النشر...' : 'Publishing...'}
                </>
              ) : isAr ? (
                'نشر الآن'
              ) : (
                'Publish Now'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Privacy Dialog */}
      <Dialog
        open={Boolean(privacyPhoto)}
        onOpenChange={(next) => !next && !savingPrivacy && setPrivacyPhoto(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-sm rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'خصوصية الصورة' : 'Photo Privacy'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'حدد من يمكنه رؤية هذه الصورة في ألبومك ومنشورها المرتبط.'
                : 'Choose who can view this photo and any linked feed post.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {VISIBILITY_OPTIONS.map(({ key, Icon, labelAr, labelEn, descAr, descEn }) => {
              const selected = privacySelection === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPrivacySelection(key)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl border p-3 text-start transition',
                    selected
                      ? 'border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950/40'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800'
                  )}
                >
                  <Icon
                    className={cn(
                      'mt-0.5 h-4 w-4 shrink-0',
                      selected ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-500'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isAr ? labelAr : labelEn}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isAr ? descAr : descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setPrivacyPhoto(null)}
              disabled={savingPrivacy}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button onClick={handleSavePrivacy} disabled={savingPrivacy}>
              {savingPrivacy ? (
                <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {isAr ? 'حفظ الخصوصية' : 'Save Privacy'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteConfirmPhoto)}
        onOpenChange={(next) => !next && !deletingPhoto && setDeleteConfirmPhoto(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-sm rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'حذف الصورة' : 'Delete Photo'}</DialogTitle>
            <DialogDescription className="text-xs">
              {deleteConfirmPhoto?.linked_post_id
                ? isAr
                  ? 'هل أنت متأكد من حذف هذه الصورة؟ سيتم إزالة الصورة والمنشور المرتبط بها نهائياً.'
                  : 'Are you sure you want to delete this photo? Its linked feed post will also be removed.'
                : isAr
                  ? 'هل أنت متأكد من حذف هذه الصورة نهائياً؟'
                  : 'Are you sure you want to permanently delete this photo?'}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmPhoto(null)}
              disabled={deletingPhoto}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deletingPhoto}
            >
              {deletingPhoto ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : null}
              {isAr ? 'حذف نهائي' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {sharePostId && (
        <Suspense fallback={null}>
          <ContentShareDialog
            open={Boolean(sharePostId)}
            onOpenChange={(next) => {
              if (!next) setSharePostId(null);
            }}
            content={{ kind: 'post', id: sharePostId }}
          />
        </Suspense>
      )}
    </div>
  );
}

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ExternalLink,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Send,
  Share2,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import FamoEmptyState from '@/components/FamoEmptyState';
import MediaViewer from '@/components/MediaViewer';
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

function resolveVisibility(item) {
  if (item?.visibility === 'friends' || item?.visibility === 'private' || item?.visibility === 'public') {
    return item.visibility;
  }
  return item?.is_public === false ? 'private' : 'public';
}

export default function PhotoAlbumSection({
  userId,
  albums = [],
  onAlbumsChange,
  photos = [],
  onPhotosChange,
  avatarUrl = null,
  onAvatarUpdated,
  canManagePhotos = false,
}) {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const fileInputRef = useRef(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState(null); // null => all photos
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [fullscreenMenuOpen, setFullscreenMenuOpen] = useState(false);

  const [uploadDraft, setUploadDraft] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [albumEditor, setAlbumEditor] = useState(null); // null | { mode: 'create'|'edit', album?: obj, title, description, visibility }
  const [savingAlbum, setSavingAlbum] = useState(false);

  const [deleteAlbumTarget, setDeleteAlbumTarget] = useState(null);
  const [deleteAlbumWithPhotos, setDeleteAlbumWithPhotos] = useState(false);
  const [deletingAlbum, setDeletingAlbum] = useState(false);

  const [movePhotoTarget, setMovePhotoTarget] = useState(null);
  const [moveDestinationId, setMoveDestinationId] = useState('');
  const [newQuickAlbumTitle, setNewQuickAlbumTitle] = useState('');
  const [movingPhoto, setMovingPhoto] = useState(false);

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
    if (selectedAlbumId && !albums.some((a) => a.id === selectedAlbumId)) {
      setSelectedAlbumId(null);
    }
  }, [albums, selectedAlbumId]);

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

  const activeAlbum = useMemo(
    () => (selectedAlbumId ? albums.find((a) => a.id === selectedAlbumId) || null : null),
    [albums, selectedAlbumId]
  );

  const visiblePhotos = useMemo(
    () => (selectedAlbumId ? photos.filter((p) => p.album_id === selectedAlbumId) : photos),
    [photos, selectedAlbumId]
  );

  useEffect(() => {
    if (lightboxIndex != null && lightboxIndex >= visiblePhotos.length) {
      setLightboxIndex(visiblePhotos.length > 0 ? visiblePhotos.length - 1 : null);
    }
  }, [visiblePhotos.length, lightboxIndex]);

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
    const picked = Array.from(event.target.files || []).filter(
      (f) => f.type?.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(f.name || '')
    );
    event.target.value = '';
    if (!picked.length) return;
    const previews = picked.map((f) => URL.createObjectURL(f));
    const activeAlbumVis = activeAlbum ? resolveVisibility(activeAlbum) : 'public';
    setUploadDraft({
      files: picked,
      previews,
      caption: '',
      albumId: selectedAlbumId || '',
      visibility: activeAlbumVis,
      publishToFeed: activeAlbumVis !== 'private',
    });
  };

  const handleConfirmUpload = async () => {
    if (!uploadDraft?.files?.length || !userId || uploading) return;
    setUploading(true);
    try {
      const targetAlbumId = uploadDraft.albumId || null;
      const uploadedRows = [];
      let lastUploadErr = null;
      for (let i = 0; i < uploadDraft.files.length; i += 1) {
        const file = uploadDraft.files[i];
        const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
        const filePath = `photos/${userId}/${userId}-${Date.now()}-${i}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('profile-photos')
          .upload(filePath, file, { contentType: file.type || 'image/jpeg', upsert: false });
        if (uploadErr) {
          lastUploadErr = uploadErr;
          continue;
        }

        const { data: pubData } = supabase.storage.from('profile-photos').getPublicUrl(filePath);
        if (pubData?.publicUrl) {
          uploadedRows.push({
            user_id: userId,
            url: pubData.publicUrl,
            caption: uploadDraft.caption.trim() || null,
            visibility: uploadDraft.visibility,
            is_public: uploadDraft.visibility === 'public',
            is_primary: false,
            album_id: targetAlbumId,
          });
        }
      }

      if (!uploadedRows.length) {
        throw new Error(
          lastUploadErr?.message ||
            (isAr ? 'تعذر رفع الصور، حاول مرة أخرى.' : 'Could not upload photos. Please try again.')
        );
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

      if (targetAlbumId && finalPhotos[0]?.url) {
        const targetAlbumObj = albums.find((a) => a.id === targetAlbumId);
        if (targetAlbumObj && !targetAlbumObj.cover_photo_url) {
          const coverUrl = finalPhotos[0].url;
          await supabase.rpc('update_photo_album', {
            p_album_id: targetAlbumId,
            p_cover_photo_url: coverUrl,
          });
          onAlbumsChange?.((prev) =>
            prev.map((a) => (a.id === targetAlbumId ? { ...a, cover_photo_url: coverUrl } : a))
          );
        }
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
      const rawMsg = String(err?.message || '');
      const friendlyMsg = rawMsg.includes('profile_quality_required')
        ? isAr
          ? 'يرجى إكمال الاسم وصورة البروفايل الرئيسية أولاً قبل إضافة صور إلى الألبوم.'
          : 'Please complete your display name and profile photo before adding album photos.'
        : rawMsg || (isAr ? 'حدث خطأ أثناء رفع الصور.' : 'An error occurred while uploading.');
      toast({
        title: isAr ? 'فشل رفع الصور' : 'Upload failed',
        description: friendlyMsg,
        variant: 'destructive',
      });
    }
  };

  const handleSaveAlbum = async () => {
    if (!albumEditor || savingAlbum) return;
    const trimmedTitle = albumEditor.title.trim();
    if (!trimmedTitle) {
      toast({
        title: isAr ? 'اسم الألبوم مطلوب' : 'Album title required',
        variant: 'destructive',
      });
      return;
    }

    setSavingAlbum(true);
    try {
      if (albumEditor.mode === 'edit' && albumEditor.album?.id) {
        const { data, error } = await supabase.rpc('update_photo_album', {
          p_album_id: albumEditor.album.id,
          p_title: trimmedTitle,
          p_description: albumEditor.description.trim(),
          p_visibility: albumEditor.visibility,
        });
        if (error || data?.success === false) {
          throw new Error(error?.message || data?.error || 'update_failed');
        }
        onAlbumsChange?.((prev) =>
          prev.map((a) => (a.id === albumEditor.album.id ? data.album : a))
        );
        toast({ title: isAr ? 'تم تحديث الألبوم' : 'Album updated' });
      } else {
        const { data, error } = await supabase.rpc('create_photo_album', {
          p_title: trimmedTitle,
          p_description: albumEditor.description.trim() || null,
          p_visibility: albumEditor.visibility,
        });
        if (error || data?.success === false) {
          throw new Error(error?.message || data?.error || 'create_failed');
        }
        if (data?.album) {
          onAlbumsChange?.((prev) => [data.album, ...prev]);
          setSelectedAlbumId(data.album.id);
        }
        toast({ title: isAr ? 'تم إنشاء الألبوم الفرعي' : 'Sub-album created' });
      }
      setAlbumEditor(null);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ الألبوم' : 'Could not save album',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setSavingAlbum(false);
    }
  };

  const handleConfirmDeleteAlbum = async () => {
    if (!deleteAlbumTarget || deletingAlbum) return;
    setDeletingAlbum(true);
    try {
      const { data, error } = await supabase.rpc('delete_photo_album', {
        p_album_id: deleteAlbumTarget.id,
        p_delete_photos: deleteAlbumWithPhotos,
      });
      if (error || data?.success === false) {
        const errCode = data?.error || error?.message || 'delete_album_failed';
        if (errCode === 'cannot_delete_sole_profile_photo') {
          toast({
            title: isAr
              ? 'لا يمكن حذف صورة البروفايل الوحيدة'
              : 'Cannot delete your only profile photo',
            description: isAr
              ? 'يحتوي هذا الألبوم على صورة البروفايل الوحيدة. قم برفع صورة أخرى أو احذف الألبوم مع الإبقاء على الصور.'
              : 'This album contains your only profile photo. Upload another photo first or delete the album while keeping its photos.',
            variant: 'destructive',
          });
          return;
        }
        throw new Error(errCode);
      }
      onAlbumsChange?.((prev) => prev.filter((a) => a.id !== deleteAlbumTarget.id));
      if (deleteAlbumWithPhotos) {
        onPhotosChange?.((prev) => prev.filter((p) => p.album_id !== deleteAlbumTarget.id));
        if (data?.new_avatar_url) onAvatarUpdated?.(data.new_avatar_url);
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      } else {
        onPhotosChange?.((prev) =>
          prev.map((p) => (p.album_id === deleteAlbumTarget.id ? { ...p, album_id: null } : p))
        );
      }
      if (selectedAlbumId === deleteAlbumTarget.id) setSelectedAlbumId(null);
      setDeleteAlbumTarget(null);
      setDeleteAlbumWithPhotos(false);
      toast({ title: isAr ? 'تم حذف الألبوم' : 'Album deleted' });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حذف الألبوم' : 'Could not delete album',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setDeletingAlbum(false);
    }
  };

  const handleConfirmMovePhoto = async () => {
    if (!movePhotoTarget || movingPhoto) return;
    setMovingPhoto(true);
    try {
      let destId = moveDestinationId || null;

      if (destId === '__new__') {
        const quickTitle = newQuickAlbumTitle.trim();
        if (!quickTitle) {
          toast({
            title: isAr ? 'اكتب اسم الألبوم الجديد أولاً' : 'Enter a new album name first',
            variant: 'destructive',
          });
          setMovingPhoto(false);
          return;
        }
        const { data: createRes, error: createErr } = await supabase.rpc('create_photo_album', {
          p_title: quickTitle,
          p_description: null,
          p_visibility: resolveVisibility(movePhotoTarget),
        });
        if (createErr || createRes?.success === false || !createRes?.album?.id) {
          throw new Error(createErr?.message || createRes?.error || 'create_failed');
        }
        onAlbumsChange?.((prev) => [createRes.album, ...prev]);
        destId = createRes.album.id;
      }

      const { data, error } = await supabase.rpc('move_photo_to_album', {
        p_photo_id: movePhotoTarget.id,
        p_album_id: destId,
      });
      if (error || data?.success === false) {
        throw new Error(error?.message || data?.error || 'move_failed');
      }

      onPhotosChange?.((prev) =>
        prev.map((p) => (p.id === movePhotoTarget.id ? { ...p, album_id: destId } : p))
      );
      if (destId && data?.cover_photo_url) {
        onAlbumsChange?.((prev) =>
          prev.map((a) =>
            a.id === destId && !a.cover_photo_url
              ? { ...a, cover_photo_url: data.cover_photo_url }
              : a
          )
        );
      }

      setMovePhotoTarget(null);
      setNewQuickAlbumTitle('');
      toast({
        title: destId
          ? isAr
            ? 'تم نقل الصورة إلى الألبوم'
            : 'Moved to sub-album'
          : isAr
            ? 'تم إخراج الصورة من الألبوم الفرعي'
            : 'Removed from sub-album',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر نقل الصورة' : 'Could not move photo',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setMovingPhoto(false);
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
        const errCode = data?.error || error?.message || 'delete_failed';
        if (errCode === 'cannot_delete_sole_profile_photo') {
          toast({
            title: isAr
              ? 'لا يمكن حذف صورة البروفايل الوحيدة'
              : 'Cannot delete your only profile photo',
            description: isAr
              ? 'يرجى رفع أو اختيار صورة أخرى لحسابك أولاً قبل حذف هذه الصورة.'
              : 'Please upload or select another profile photo first before deleting this one.',
            variant: 'destructive',
          });
          return;
        }
        throw new Error(errCode);
      }

      onPhotosChange?.((prev) => prev.filter((p) => p.id !== target.id));
      if (data?.new_avatar_url) {
        onAvatarUpdated?.(data.new_avatar_url);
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

  const renderPhotoActionsDropdown = (photo, { inFullscreen = false } = {}) => {
    if (!canManagePhotos || !photo) return null;
    const vis = resolveVisibility(photo);
    const isCurrentAvatar = Boolean(avatarUrl && photo.url === avatarUrl);

    return (
      <DropdownMenu
        modal={false}
        dir={isRtl ? 'rtl' : 'ltr'}
        onOpenChange={inFullscreen ? setFullscreenMenuOpen : undefined}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            aria-label={isAr ? 'خيارات الصورة' : 'Photo actions'}
            className={cn(
              'flex items-center justify-center rounded-full text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
              inFullscreen
                ? 'h-11 w-11 bg-white/15 hover:bg-white/25'
                : 'h-8 w-8 bg-black/55 shadow-md backdrop-blur-md hover:bg-black/80'
            )}
          >
            <MoreVertical className={inFullscreen ? 'h-5 w-5' : 'h-4 w-4'} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onClick={(e) => e.stopPropagation()}
          className="z-[120] w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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

          <DropdownMenuItem
            onSelect={() => {
              setMoveDestinationId(photo.album_id || '');
              setNewQuickAlbumTitle('');
              setMovePhotoTarget(photo);
            }}
            className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium focus:bg-slate-100 dark:focus:bg-slate-800"
          >
            <FolderInput className="h-4 w-4 text-amber-500" />
            <span>{isAr ? 'نقل إلى ألبوم فرعي' : 'Move to Sub-Album'}</span>
          </DropdownMenuItem>

          {photo.linked_post_id ? (
            <DropdownMenuItem
              onSelect={() => {
                setLightboxIndex(null);
                navigate(`/post/${photo.linked_post_id}`);
              }}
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
    );
  };

  const activeLightboxPhoto =
    lightboxIndex != null && lightboxIndex >= 0 ? visiblePhotos[lightboxIndex] || null : null;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header + Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {isAr ? 'ألبوم الصور' : 'Photo Album'}
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
            {photos.length}
          </span>
        </div>

        {canManagePhotos && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setAlbumEditor({
                  mode: 'create',
                  title: '',
                  description: '',
                  visibility: 'public',
                })
              }
              className="rounded-xl border-slate-200 font-bold dark:border-slate-700"
            >
              <FolderPlus className="me-1.5 h-4 w-4 text-amber-500" />
              {isAr ? 'ألبوم جديد' : 'New Album'}
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold shadow-sm hover:opacity-95"
            >
              <ImagePlus className="me-1.5 h-4 w-4" />
              {activeAlbum
                ? isAr
                  ? 'إضافة صور للألبوم'
                  : 'Add to Album'
                : isAr
                  ? 'إضافة صور'
                  : 'Add Photos'}
            </Button>
          </div>
        )}
      </div>

      {/* Sub-Albums Shelf */}
      {(albums.length > 0 || canManagePhotos) && (
        <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setSelectedAlbumId(null)}
            className={cn(
              'group flex w-[112px] shrink-0 flex-col overflow-hidden rounded-2xl border text-start transition',
              selectedAlbumId === null
                ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-950/30'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
            )}
          >
            <div className="relative h-20 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
              {photos[0]?.url ? (
                <img
                  src={photos[0].url}
                  alt=""
                  className="h-full w-full object-cover opacity-90 transition group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-400">
                  <ImageIcon className="h-6 w-6" />
                </div>
              )}
              <span className="absolute bottom-1.5 end-1.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm tabular-nums">
                {photos.length}
              </span>
            </div>
            <div className="p-2">
              <p className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                {isAr ? 'كل الصور' : 'All Photos'}
              </p>
            </div>
          </button>

          {albums.map((alb) => {
            const albumPhotos = photos.filter((p) => p.album_id === alb.id);
            const cover = alb.cover_photo_url || albumPhotos[0]?.url || null;
            const albVis = resolveVisibility(alb);
            const active = selectedAlbumId === alb.id;
            return (
              <div
                key={alb.id}
                className={cn(
                  'group relative flex w-[132px] shrink-0 flex-col overflow-hidden rounded-2xl border transition',
                  active
                    ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-950/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                )}
              >
                <button
                  type="button"
                  onClick={() => setSelectedAlbumId(alb.id)}
                  className="flex flex-1 flex-col text-start"
                >
                  <div className="relative h-20 w-full overflow-hidden bg-gradient-to-br from-amber-50 to-rose-50 dark:from-slate-800 dark:to-slate-900">
                    {cover ? (
                      <img
                        src={cover}
                        alt={alb.title}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-amber-500/80">
                        <FolderOpen className="h-7 w-7" />
                      </div>
                    )}
                    {albVis !== 'public' && (
                      <span className="absolute start-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm">
                        {albVis === 'private' ? <Lock className="h-2.5 w-2.5" /> : <Users className="h-2.5 w-2.5" />}
                      </span>
                    )}
                    <span className="absolute bottom-1.5 end-1.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm tabular-nums">
                      {albumPhotos.length}
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100" dir="auto">
                      {alb.title}
                    </p>
                  </div>
                </button>

                {canManagePhotos && (
                  <div className="absolute end-1.5 top-1.5 z-10">
                    <DropdownMenu modal={false} dir={isRtl ? 'rtl' : 'ltr'}>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          onClick={(e) => e.stopPropagation()}
                          aria-label={isAr ? 'خيارات الألبوم' : 'Album options'}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        onClick={(e) => e.stopPropagation()}
                        className="z-[120] w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                      >
                        <DropdownMenuItem
                          onSelect={() => {
                            setSelectedAlbumId(alb.id);
                            setTimeout(() => fileInputRef.current?.click(), 50);
                          }}
                          className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
                        >
                          <ImagePlus className="h-3.5 w-3.5 text-rose-500" />
                          <span>{isAr ? 'إضافة صور هنا' : 'Add Photos Here'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() =>
                            setAlbumEditor({
                              mode: 'edit',
                              album: alb,
                              title: alb.title || '',
                              description: alb.description || '',
                              visibility: albVis,
                            })
                          }
                          className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
                        >
                          <Pencil className="h-3.5 w-3.5 text-indigo-500" />
                          <span>{isAr ? 'تعديل الألبوم والخصوصية' : 'Edit Album & Privacy'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className="my-1" />
                        <DropdownMenuItem
                          onSelect={() => {
                            setDeleteAlbumWithPhotos(false);
                            setDeleteAlbumTarget(alb);
                          }}
                          className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 focus:bg-red-50 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isAr ? 'حذف الألبوم' : 'Delete Album'}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>
            );
          })}

          {canManagePhotos && (
            <button
              type="button"
              onClick={() =>
                setAlbumEditor({
                  mode: 'create',
                  title: '',
                  description: '',
                  visibility: 'public',
                })
              }
              className="flex w-[96px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-2 text-center text-slate-600 transition hover:border-amber-400 hover:bg-amber-50/40 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
                <Plus className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-bold leading-tight">
                {isAr ? 'ألبوم جديد' : 'New Album'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Selected Sub-Album Breadcrumb */}
      {activeAlbum && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="min-w-0 flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSelectedAlbumId(null)}
              className="inline-flex items-center gap-1 font-bold text-rose-600 hover:underline dark:text-rose-400"
            >
              <ArrowRight className={cn('h-3.5 w-3.5', !isRtl && 'rotate-180')} />
              <span>{isAr ? 'كل الصور' : 'All Photos'}</span>
            </button>
            <span className="text-slate-400">/</span>
            <span className="truncate font-extrabold text-slate-900 dark:text-white" dir="auto">
              {activeAlbum.title}
            </span>
          </div>
          {activeAlbum.description && (
            <p className="w-full text-[11px] text-slate-500 dark:text-slate-400" dir="auto">
              {activeAlbum.description}
            </p>
          )}
        </div>
      )}

      {/* Photo Grid */}
      {visiblePhotos.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visiblePhotos.map((photo, photoIndex) => {
            const vis = resolveVisibility(photo);
            const isCurrentAvatar = Boolean(avatarUrl && photo.url === avatarUrl);
            const photoAlbum = photo.album_id ? albums.find((a) => a.id === photo.album_id) : null;
            return (
              <div
                key={photo.id}
                className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 shadow-xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => setLightboxIndex(photoIndex)}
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

                {/* Subtle status badges */}
                <div className="pointer-events-none absolute start-2 top-2 z-10 flex max-w-[75%] flex-wrap gap-1">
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
                  {selectedAlbumId === null && photoAlbum && (
                    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                      <FolderOpen className="h-2.5 w-2.5 shrink-0 text-amber-300" />
                      <span className="truncate">{photoAlbum.title}</span>
                    </span>
                  )}
                </div>

                {/* Corner Actions Menu */}
                {canManagePhotos && (
                  <div className="absolute end-2 top-2 z-20">
                    {renderPhotoActionsDropdown(photo, { inFullscreen: false })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <FamoEmptyState
            title={
              activeAlbum
                ? isAr
                  ? `لا توجد صور في ألبوم "${activeAlbum.title}" بعد`
                  : `No photos in "${activeAlbum.title}" yet`
                : isAr
                  ? 'لا توجد صور في ألبومك بعد'
                  : 'No photos in your album yet'
            }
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
                {activeAlbum
                  ? isAr
                    ? 'إضافة صور لهذا الألبوم'
                    : 'Add Photos to Album'
                  : isAr
                    ? 'رفع صور جديدة'
                    : 'Upload New Photos'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Lightbox with Corner Settings Menu (⋮) */}
      <MediaViewer
        rememberLast={selectedAlbumId === null}
        items={visiblePhotos.map((photo) => ({
          url: photo.url,
          type: 'photo',
          title: photo.caption || activeAlbum?.title || '',
        }))}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => {
          setFullscreenMenuOpen(false);
          setLightboxIndex(null);
        }}
        initialControlsVisible
        keepControlsVisible={
          Boolean(
            fullscreenMenuOpen ||
              avatarConfirmPhoto ||
              movePhotoTarget ||
              publishDraftPhoto ||
              privacyPhoto ||
              deleteConfirmPhoto ||
              sharePostId
          ) || lightboxIndex !== null
        }
        headerAction={renderPhotoActionsDropdown(activeLightboxPhoto, { inFullscreen: true })}
      />

      {/* Create / Edit Sub-Album Modal */}
      <Dialog
        open={Boolean(albumEditor)}
        onOpenChange={(next) => !next && !savingAlbum && setAlbumEditor(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-md rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>
              {albumEditor?.mode === 'edit'
                ? isAr
                  ? 'تعديل الألبوم الفرعي'
                  : 'Edit Sub-Album'
                : isAr
                  ? 'إنشاء ألبوم فرعي جديد'
                  : 'Create New Sub-Album'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'رتّب صورك المتصلة معاً في ألبوم مخصص مع تحديد الخصوصية.'
                : 'Group related photos together in a dedicated sub-album.'}
            </DialogDescription>
          </DialogHeader>

          {albumEditor && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'اسم الألبوم' : 'Album Title'}
                </label>
                <Input
                  value={albumEditor.title}
                  onChange={(e) =>
                    setAlbumEditor((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  placeholder={isAr ? 'مثال: ذكريات السفر، لحظات العائلة...' : 'e.g., Travel, Family...'}
                  maxLength={80}
                  dir="auto"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'وصف قصير (اختياري)' : 'Description (optional)'}
                </label>
                <Input
                  value={albumEditor.description}
                  onChange={(e) =>
                    setAlbumEditor((prev) =>
                      prev ? { ...prev, description: e.target.value } : prev
                    )
                  }
                  placeholder={isAr ? 'وصف مختصر لمحتوى الألبوم...' : 'Short description...'}
                  maxLength={200}
                  dir="auto"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'الخصوصية' : 'Privacy'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {VISIBILITY_OPTIONS.map(({ key, Icon, labelAr, labelEn }) => {
                    const active = albumEditor.visibility === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setAlbumEditor((prev) => (prev ? { ...prev, visibility: key } : prev))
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
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setAlbumEditor(null)}
              disabled={savingAlbum}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              onClick={handleSaveAlbum}
              disabled={savingAlbum}
              className="bg-rose-500 hover:bg-rose-600 text-white font-bold"
            >
              {savingAlbum && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
              {albumEditor?.mode === 'edit'
                ? isAr
                  ? 'حفظ التغييرات'
                  : 'Save Changes'
                : isAr
                  ? 'إنشاء الألبوم'
                  : 'Create Album'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Sub-Album Confirmation Modal */}
      <Dialog
        open={Boolean(deleteAlbumTarget)}
        onOpenChange={(next) => !next && !deletingAlbum && setDeleteAlbumTarget(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-sm rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'حذف الألبوم الفرعي' : 'Delete Sub-Album'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? `اختر كيفية التعامل مع الصور الموجودة داخل "${deleteAlbumTarget?.title || ''}".`
                : `Choose what happens to photos inside "${deleteAlbumTarget?.title || ''}".`}
            </DialogDescription>
          </DialogHeader>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-red-200/80 bg-red-50/70 px-3 py-2.5 text-xs font-semibold text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            <input
              type="checkbox"
              checked={deleteAlbumWithPhotos}
              onChange={(e) => setDeleteAlbumWithPhotos(e.target.checked)}
              className="h-4 w-4 rounded accent-red-600"
            />
            <span>
              {isAr
                ? 'حذف الصور الموجودة داخل الألبوم نهائياً أيضاً (بدون تحديد تبقى الصور في "كل الصور")'
                : 'Also permanently delete photos inside this album (unchecked keeps them in All Photos)'}
            </span>
          </label>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setDeleteAlbumTarget(null)}
              disabled={deletingAlbum}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDeleteAlbum}
              disabled={deletingAlbum}
            >
              {deletingAlbum && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
              {isAr ? 'حذف الألبوم' : 'Delete Album'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move Photo to Sub-Album Modal */}
      <Dialog
        open={Boolean(movePhotoTarget)}
        onOpenChange={(next) => !next && !movingPhoto && setMovePhotoTarget(null)}
      >
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-sm rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'نقل الصورة إلى ألبوم فرعي' : 'Move Photo to Sub-Album'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'اختر الألبوم المناسب لتجميع الصورة مع الصور المشابهة لها.'
                : 'Select a sub-album to organize this photo.'}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-60 space-y-1.5 overflow-y-auto">
            <button
              type="button"
              onClick={() => setMoveDestinationId('')}
              className={cn(
                'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                moveDestinationId === ''
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              )}
            >
              <span>{isAr ? 'بدون ألبوم فرعي (كل الصور فقط)' : 'No Sub-Album (All Photos only)'}</span>
              {moveDestinationId === '' && <span>✓</span>}
            </button>

            {albums.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => setMoveDestinationId(alb.id)}
                className={cn(
                  'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                  moveDestinationId === alb.id
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                )}
              >
                <span className="truncate" dir="auto">{alb.title}</span>
                {moveDestinationId === alb.id && <span>✓</span>}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setMoveDestinationId('__new__')}
              className={cn(
                'flex w-full items-center gap-2 rounded-xl border border-dashed px-3 py-2.5 text-xs font-bold transition',
                moveDestinationId === '__new__'
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              )}
            >
              <FolderPlus className="h-4 w-4 text-amber-500" />
              <span>{isAr ? '+ إنشاء ألبوم جديد ونقل الصورة إليه' : '+ Create new album & move here'}</span>
            </button>
          </div>

          {moveDestinationId === '__new__' && (
            <Input
              value={newQuickAlbumTitle}
              onChange={(e) => setNewQuickAlbumTitle(e.target.value)}
              placeholder={isAr ? 'اسم الألبوم الجديد...' : 'New album title...'}
              maxLength={80}
              dir="auto"
            />
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setMovePhotoTarget(null)}
              disabled={movingPhoto}
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button onClick={handleConfirmMovePhoto} disabled={movingPhoto}>
              {movingPhoto && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
              {isAr ? 'نقل وحفظ' : 'Move Photo'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Draft Modal */}
      <Dialog open={Boolean(uploadDraft)} onOpenChange={(next) => !next && closeUploadDraft()}>
        <DialogContent dir={isRtl ? 'rtl' : 'ltr'} className="sm:max-w-md rounded-2xl">
          <DialogHeader className="pr-10 text-start">
            <DialogTitle>{isAr ? 'رفع صور إلى الألبوم' : 'Upload Album Photos'}</DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'اختر الألبوم والخصوصية وأضف وصفاً اختيارياً قبل النشر.'
                : 'Choose a sub-album, privacy, and optional caption before uploading.'}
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

              {albums.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isAr ? 'الألبوم الفرعي' : 'Sub-Album'}
                  </label>
                  <select
                    value={uploadDraft.albumId}
                    onChange={(e) =>
                      setUploadDraft((prev) =>
                        prev ? { ...prev, albumId: e.target.value } : prev
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">
                      {isAr ? 'بدون ألبوم فرعي (كل الصور فقط)' : 'No sub-album (All Photos)'}
                    </option>
                    {albums.map((alb) => (
                      <option key={alb.id} value={alb.id}>
                        {alb.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                                  publishToFeed:
                                    key === 'private'
                                      ? false
                                      : key === 'public'
                                        ? true
                                        : prev.publishToFeed,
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
              {savingPrivacy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : null}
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

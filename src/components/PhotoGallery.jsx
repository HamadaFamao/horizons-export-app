import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import MediaViewer from '@/components/MediaViewer';
import { supabase } from '@/lib/supabaseClient';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function PhotoGallery({ userId, photos = [], onPhotosUpdate, isOwner = false }) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const fileInputRef = useRef(null);
  const { toast } = useToast();

  const openLightbox = (idx) => setLightboxIndex(idx);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);

    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error(t('s1.gallery.file_too_large'));
      }

      const timestamp = Date.now();
      const fileExt = file.name.split('.').pop();
      const filename = `${userId}/${timestamp}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(filename, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('profile-photos')
        .getPublicUrl(filename);

      const photoUrl = publicUrlData.publicUrl;

      const { error: insertError } = await supabase
        .from('photos')
        .insert({
          user_id: userId,
          url: photoUrl,
          is_public: true,
          is_primary: photos.length === 0,
        })
        .select();

      if (insertError) throw insertError;

      const updatedPhotos = [...photos, photoUrl];
      if (onPhotosUpdate) {
        onPhotosUpdate(updatedPhotos);
      }

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      toast({
        title: t('s1.common.success'),
        description: t('s1.gallery.upload_success'),
        className: 'bg-green-50 border-green-200',
      });
    } catch (error) {
      console.error('Error uploading photo:', error);
      toast({
        title: t('s1.common.error'),
        description: error.message || t('s1.gallery.upload_failed'),
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePhoto = async (photoUrl) => {
    if (!window.confirm(t('s1.gallery.confirm_delete'))) return;

    setDeleting(photoUrl);

    try {
      const { error: dbError } = await supabase
        .from('photos')
        .delete()
        .eq('url', photoUrl)
        .eq('user_id', userId);

      if (dbError) throw dbError;

      try {
        const urlParts = photoUrl.split('profile-photos/');
        if (urlParts.length > 1) {
          const storagePath = urlParts[1];
          await supabase.storage.from('profile-photos').remove([storagePath]);
        }
      } catch (e) {
        console.warn('Could not delete file from storage, but DB record removed.', e);
      }

      const updatedPhotos = photos.filter((p) => p !== photoUrl);
      if (onPhotosUpdate) {
        onPhotosUpdate(updatedPhotos);
      }

      toast({
        title: t('s1.common.success'),
        description: t('s1.gallery.photo_deleted'),
        className: 'bg-green-50 border-green-200',
      });
    } catch (error) {
      console.error('Error deleting photo:', error);
      toast({
        title: t('s1.common.error'),
        description: t('s1.gallery.delete_failed'),
        variant: 'destructive',
      });
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg p-6">
      <h2 className="text-lg font-bold text-gray-900 mb-6">
        {isOwner ? t('s1.gallery.my_photos') : t('s1.gallery.photos')}
      </h2>

      {photos && photos.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {photos.map((photo, idx) => (
            <div key={idx} className="relative group">
              <div className="relative overflow-hidden rounded-2xl bg-gray-100 aspect-square">
                <button
                  onClick={() => openLightbox(idx)}
                  className="w-full h-full"
                  aria-label={t('s1.gallery.view_photo_aria', { index: idx + 1 })}
                >
                  <img
                    src={photo}
                    loading="lazy"
                    alt={t('s1.gallery.photo_alt', { index: idx + 1 })}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300 cursor-pointer"
                    onError={(e) => {
                      e.currentTarget.parentElement.parentElement.style.display = 'none';
                    }}
                  />
                </button>
                {isOwner && (
                  <div className="absolute bottom-2 end-2">
                    <button
                      onClick={() => handleDeletePhoto(photo)}
                      disabled={deleting === photo}
                      className="bg-red-500 hover:bg-red-600 text-white p-3 rounded-full transition disabled:opacity-50 shadow-lg"
                      aria-label={t('s1.gallery.delete_photo_aria')}
                    >
                      {deleting === photo ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <Trash2 size={18} />
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isOwner && (
            <label className="relative overflow-hidden rounded-2xl bg-gray-100 aspect-square border-2 border-dashed border-gray-300 hover:border-blue-500 hover:bg-blue-50 transition cursor-pointer flex items-center justify-center group">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                disabled={uploading}
                className="hidden"
              />
              <div className="text-center">
                {uploading ? (
                  <Loader2 size={32} className="text-blue-500 animate-spin mx-auto mb-2" />
                ) : (
                  <Plus
                    size={32}
                    className="text-gray-400 mx-auto mb-2 group-hover:text-blue-500 transition"
                  />
                )}
                <p className="text-sm text-gray-600 group-hover:text-blue-600 transition font-medium">
                  {uploading ? t('s1.gallery.uploading') : t('s1.gallery.add_photo')}
                </p>
              </div>
            </label>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="text-gray-300 mb-4">
            <Plus size={56} />
          </div>
          <p className="text-gray-600 mb-6 font-medium">{t('s1.gallery.empty')}</p>
          {isOwner && (
            <label className="inline-flex items-center gap-2 px-6 py-3 bg-blue-500 text-white rounded-full hover:bg-blue-600 transition cursor-pointer font-semibold shadow-lg">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                disabled={uploading}
                className="hidden"
              />
              {uploading ? <Loader2 size={20} className="animate-spin" /> : <Plus size={20} />}
              {uploading ? t('s1.gallery.uploading') : t('s1.gallery.add_first_photo')}
            </label>
          )}
        </div>
      )}

      <MediaViewer
        rememberLast
        items={photos.map((url) => ({ url, type: 'photo' }))}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}

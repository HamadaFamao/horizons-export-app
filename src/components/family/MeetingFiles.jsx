import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, File, Image as ImageIcon, Loader2, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
  addFamilyMeetingAttachment,
  deleteFamilyMeetingAttachment,
  listFamilyMeetingAttachments,
} from '@/lib/familyHubService';

const ACCEPTED =
  'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar';

export default function MeetingFiles({
  familyId,
  meetingId,
  canUpload = false,
  onFilesCount,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const [attachments, setAttachments] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [previewImg, setPreviewImg] = useState(null);
  const inputRef = useRef(null);

  const loadFiles = useCallback(async () => {
    if (!familyId || !meetingId) return;
    try {
      const res = await listFamilyMeetingAttachments({ familyId, meetingId });
      const list = Array.isArray(res?.attachments) ? res.attachments : [];
      setAttachments(list);
      setCanManage(Boolean(res?.can_manage));
      onFilesCount?.(list.length);
      setError('');
    } catch (err) {
      setError(
        err?.message || (isAr ? 'تعذر تحميل ملفات الاجتماع' : 'Could not load meeting files')
      );
    } finally {
      setLoading(false);
    }
  }, [familyId, meetingId, isAr, onFilesCount]);

  useEffect(() => {
    setLoading(true);
    loadFiles();
    if (!meetingId) return;
    const ch = supabase
      .channel(`meeting_attachments_${meetingId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_meeting_attachments',
          filter: `meeting_id=eq.${meetingId}`,
        },
        () => loadFiles()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [meetingId, loadFiles]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploading) return;
    if (file.size > 25 * 1024 * 1024) {
      setError(isAr ? 'الحد الأقصى لحجم الملف 25 ميجابايت.' : 'Maximum file size is 25 MB.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const storagePath = `meeting-files/${familyId}/${meetingId}/${Date.now()}_${Math.random()
        .toString(16)
        .slice(2)}.${ext || 'bin'}`;
      const up = await supabase.storage.from('agency_attachments').upload(storagePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || 'application/octet-stream',
      });
      if (up.error) throw up.error;
      const pub = supabase.storage.from('agency_attachments').getPublicUrl(storagePath);
      const url = pub?.data?.publicUrl;
      if (!url) throw new Error('public_url_failed');
      await addFamilyMeetingAttachment({
        familyId,
        meetingId,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        fileUrl: url,
        storagePath,
      });
      await loadFiles();
    } catch (err) {
      setError(
        err?.code === 'moderator_required_post_meeting'
          ? isAr
            ? 'رفع الملفات بعد انتهاء الاجتماع متاح للمدير والمشرفين فقط.'
            : 'Only leaders and moderators can upload files after a meeting ends.'
          : err?.message || (isAr ? 'تعذر رفع الملف، حاول مرة أخرى.' : 'Upload failed, please retry.')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (att) => {
    try {
      await deleteFamilyMeetingAttachment({ familyId, attachmentId: att.id });
      await loadFiles();
    } catch (err) {
      setError(err?.message || (isAr ? 'فشل الحذف' : 'Delete failed'));
    }
  };

  const images = attachments.filter((a) => a.is_image);
  const docs = attachments.filter((a) => !a.is_image);

  return (
    <section className="space-y-3" dir={i18n.dir()}>
      {canUpload && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={inputRef} type="file" accept={ACCEPTED} hidden onChange={handleUpload} />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#486348] hover:bg-[#3c543c] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {uploading
              ? isAr
                ? 'جاري الرفع...'
                : 'Uploading...'
              : isAr
              ? 'رفع صورة أو ملف'
              : 'Upload Image or File'}
          </button>
          <span className="text-[11px] text-stone-500">
            {isAr ? 'صور، PDF، مستندات Office حتى 25MB' : 'Images, PDF, Office docs up to 25MB'}
          </span>
        </div>
      )}

      {error && (
        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-stone-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          {isAr ? 'جاري التحميل...' : 'Loading...'}
        </div>
      ) : attachments.length === 0 ? (
        <p className="py-4 text-xs text-stone-500 text-center">
          {isAr ? 'لا توجد صور أو ملفات مرفقة بهذا الاجتماع بعد.' : 'No images or files attached yet.'}
        </p>
      ) : (
        <div className="space-y-3">
          {images.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-stone-600 flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5" />
                {isAr ? `الصور (${images.length})` : `Images (${images.length})`}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="group relative rounded-xl overflow-hidden border border-stone-200 bg-stone-100 aspect-square"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewImg(img)}
                      className="w-full h-full block"
                    >
                      <img
                        src={img.file_url}
                        alt={img.file_name}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDelete(img)}
                        className="absolute top-1.5 end-1.5 p-1 rounded-full bg-black/60 text-white hover:bg-rose-600"
                        title={isAr ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {docs.length > 0 && (
            <div className="space-y-1.5">
              {docs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <File className="w-5 h-5 text-amber-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate text-stone-900 dark:text-slate-100" dir="auto">
                      {doc.file_name}
                    </p>
                    <p className="text-[10px] text-stone-500">
                      {doc.uploader_name} · {(Number(doc.size_bytes || 0) / 1048576).toFixed(2)} MB
                    </p>
                  </div>
                  <a
                    href={doc.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700"
                    title={isAr ? 'فتح / تحميل' : 'Open / Download'}
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                      title={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {previewImg && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="absolute top-4 end-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImg.file_url}
            alt={previewImg.file_name}
            className="max-w-full max-h-[85dvh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
}

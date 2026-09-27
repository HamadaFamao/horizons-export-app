import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { qualityError } from '@/lib/qualityGate';
import { generateVideoPoster } from '@/lib/videoPoster';
import { Image, Video, X, Loader2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

export default function PostUploader({ onPostCreated, userId, initialType = 'photo' }) {
  const { user } = useAuth();
  const { requireQuality, status: qualityStatus } = useQualityGate();
  const { toast } = useToast();
  const [type, setType] = useState(initialType); // 'photo' | 'video' | 'text'
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);
  const submitting = useRef(false);
  const [submitError, setSubmitError] = useState('');
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Use provided userId (for admin) or current user's id
  const targetUserId = userId || user?.id;
  const isAdminOperation = userId && user?.id !== userId;

  useEffect(() => {
    console.log('[PostUploader] Loaded', { userId });
  }, [userId]);

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    // Validate
    const isVideo = selected.type.startsWith('video/');
    const isImage = selected.type.startsWith('image/');

    if (type === 'photo' && !isImage) {
      toast({ title: 'Please select an image file', variant: 'destructive' });
      return;
    }
    if (type === 'video' && !isVideo) {
      toast({ title: 'Please select a video file', variant: 'destructive' });
      return;
    }

    // Size limits
    const maxSize = type === 'video' ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
    if (selected.size > maxSize) {
      toast({
        title: type === 'video' ? 'Video max size is 100MB' : 'Image max size is 10MB',
        variant: 'destructive'
      });
      return;
    }

    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  };

  const handleRemoveFile = () => {
    setFile(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async () => {
    if (!requireQuality()) return;
    if (!targetUserId) { setSubmitError('Your session is still loading. Please try again.'); return; }
    if ((type !== 'text' && !file) || (type === 'text' && !caption.trim()) || submitting.current) return;
    submitting.current = true;
    setSubmitError('');
    setUploading(true);
    setUploadProgress(0);

    try {
      let mediaUrl = null;
      let thumbnailUrl = null;
      // Prepare the frame BEFORE uploading anything. A failed public-video
      // preview leaves the existing draft editable and does not publish a post.
      const poster = type === 'video' && visibility === 'public'
        ? await generateVideoPoster(file) : null;

      if (type !== 'text') {
        const ext = file.name.split('.').pop();
        const fileName = `${targetUserId}/${Date.now()}.${ext}`;

        console.log('DEBUG: Uploading to path:', fileName);

        const { error: uploadError } = await supabase.storage
          .from('posts')
          .upload(fileName, file, { upsert: false });

        if (uploadError) {
          console.error('DEBUG: Upload error:', uploadError);
          throw uploadError;
        }

        const { data: urlData } = supabase.storage
          .from('posts')
          .getPublicUrl(fileName);

        mediaUrl = urlData.publicUrl;
        if (poster) {
          const posterName = `${targetUserId}/posters/${crypto.randomUUID()}.jpg`;
          const { error: posterError } = await supabase.storage.from('posts')
            .upload(posterName, poster, { contentType: 'image/jpeg', upsert: false });
          if (posterError) throw new Error('Your video preview could not be uploaded. Your post has not been published. Please try again.');
          thumbnailUrl = supabase.storage.from('posts').getPublicUrl(posterName).data.publicUrl;
        }
      }

      const postData = {
        user_id: targetUserId,
        type,
        caption: caption.trim() || null,
        media_url: mediaUrl,
        ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
        visibility,
        is_public: true,
      };

      const insertDirectly = async () => {
        const { error: postError } = await supabase
          .from('posts')
          .insert(postData);

        if (postError) throw postError;
      };

      if (isAdminOperation) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const accessToken = sessionData.session?.access_token;

          if (!accessToken) throw new Error('No active session token');

          const response = await fetch('/api/admin/create-post', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(postData),
          });
          const result = await response.json();

          if (!response.ok || !result.success) {
            throw new Error(result.error || 'Admin post creation failed');
          }
        } catch (apiError) {
          console.warn('[ADMIN_POST_API_FAILED] Falling back to direct insert', apiError);
          await insertDirectly();
        }

        toast({
          title: '✅ Post created for user!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      } else {
        await insertDirectly();
        toast({
          title: '✅ Post shared!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      }

      setFile(null);
      setPreview(null);
      setCaption('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onPostCreated) onPostCreated();

    } catch (err) {
      console.error('[POST_ERROR]', err);
      const message = qualityError(err, 'Your post could not be shared yet. Please try again.');
      setSubmitError(message);
      toast({ title: 'Before you share', description: message, variant: 'destructive' });
    } finally {
      submitting.current = false;
      setUploading(false);
      setUploadProgress(0);
    }
  };

  if (qualityStatus?.enabled && !qualityStatus.complete) return <section className="rounded-2xl border border-rose-100 bg-rose-50 p-5 space-y-3"><h2 className="font-semibold text-slate-900">Before you share</h2><p className="text-sm text-slate-600">Add your photo and display name so people can recognize you.</p><button type="button" onClick={requireQuality} className="min-h-12 rounded-xl bg-rose-600 px-5 text-white">Complete profile</button></section>;

  return (
    <form aria-label="Create a post" onSubmit={event => { event.preventDefault(); return handleSubmit(); }} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <fieldset disabled={uploading} className="min-w-0">
      {/* Type Toggle */}
      <div className="flex gap-2 mb-4">
        <button type="button"
          aria-pressed={type === 'photo'}
          onClick={() => { setType('photo'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'photo'
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <Image className="w-4 h-4" />
          Photo
        </button>
        <button type="button"
          aria-pressed={type === 'video'}
          onClick={() => { setType('video'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'video'
              ? 'bg-purple-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <Video className="w-4 h-4" />
          Video
        </button>
        <button type="button"
          aria-pressed={type === 'text'}
          onClick={() => { setType('text'); handleRemoveFile(); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition',
            type === 'text'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          <span className="text-base">✍️</span>
          Text
        </button>
      </div>

      {/* File Upload Area */}
      {type !== 'text' && !preview && (
        type === 'video' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <label className="flex-1 cursor-pointer">
                <input
                  type="file"
                  accept="video/*"
                  capture="environment"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex items-center justify-center gap-2 bg-purple-100 text-purple-700 py-2.5 rounded-xl text-sm font-medium hover:bg-purple-200 transition">
                  📹 Record Video
                </div>
              </label>

              <label className="flex-1 cursor-pointer">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex items-center justify-center gap-2 bg-gray-100 text-gray-700 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-200 transition">
                  📂 Upload Video
                </div>
              </label>
            </div>
          </div>
        ) : (
          <label className="block cursor-pointer">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
            <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center hover:border-indigo-300 hover:bg-indigo-50/30 transition">
              <Upload className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-500 font-medium">Upload Photo</p>
              <p className="text-xs text-gray-400 mt-1">JPG, PNG, WEBP (max 10MB)</p>
            </div>
          </label>
        )
      )}

      {type !== 'text' && preview && (
        <div className="relative rounded-xl overflow-hidden mb-4">
          {type === 'photo' ? (
            <img src={preview} alt="preview" className="w-full max-h-64 object-cover" />
          ) : (
            <video src={preview} className="w-full max-h-64 object-cover" controls />
          )}
          <button type="button"
            onClick={handleRemoveFile}
            className="absolute top-2 right-2 bg-black/60 text-white p-1.5 rounded-full hover:bg-black/80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Caption */}
      <textarea
        aria-label="Post caption"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Write a caption..."
        maxLength={500}
        rows={2}
        className="w-full bg-gray-50 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-300 resize-none mt-3"
      />
      <p className="text-xs text-gray-400 text-right">{caption.length}/500</p>

      {/* Visibility */}
      <div className="flex gap-2 mt-3">
        {[
          { key: 'public', label: '🌍 Public' },
          { key: 'followers', label: '👥 Followers' },
          { key: 'friends', label: '👫 Friends' },
          { key: 'private', label: '🔒 Private' },
        ].map(v => (
          <button
            key={v.key}
            type="button"
            onClick={() => setVisibility(v.key)}
            className={cn(
              'flex-1 py-2 rounded-xl text-xs font-medium transition',
              visibility === v.key
                ? 'bg-indigo-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      </fieldset>
      {submitError && <p role="alert" className="mt-3 text-sm text-red-600">{submitError}</p>}
      {/* Submit */}
      <button
        type="submit"
        disabled={(type !== 'text' && !file) || uploading || (type === 'text' && !caption.trim())}
        className="w-full mt-3 bg-gradient-to-r from-rose-500 to-pink-500 text-white py-3 rounded-xl font-semibold text-sm disabled:opacity-50 hover:opacity-90 transition flex items-center justify-center gap-2"
      >
        {uploading ? (
          <><Loader2 className="w-4 h-4 animate-spin" /> Uploading...</>
        ) : (
          'Share Post'
        )}
      </button>
    </form>
  );
}

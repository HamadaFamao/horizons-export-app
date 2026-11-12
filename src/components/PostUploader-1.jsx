import React, { useState, useRef } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { Image, Video, X, Loader2, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

export default function PostUploader({ onPostCreated, userId }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [type, setType] = useState('photo');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const targetUserId = userId || user?.id;
  const isAdminOperation = userId && user?.id !== userId;

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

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
    if (!targetUserId) return;
    if ((type !== 'text' && !file) || uploading) return;
    setUploading(true);

    try {
      let mediaUrl = null;

      // Upload media if not text-only
      if (type !== 'text') {
        const ext = file.name.split('.').pop();
        const fileName = `${targetUserId}/${Date.now()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from('posts')
          .upload(fileName, file, { upsert: false });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('posts')
          .getPublicUrl(fileName);

        mediaUrl = urlData.publicUrl;
      }

      // Create post data object
      const postData = {
        user_id: targetUserId,
        type: type,
        caption: caption.trim() || null,
        media_url: mediaUrl || null,
        visibility: visibility,
        is_public: true,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      let result;

      if (isAdminOperation) {
        // Admin: Try RPC first, fall back to direct insert
        console.log('[ADMIN_POST]', { targetUserId, type, isAdminOperation });

        // First try using admin API endpoint
        result = await fetch('/api/admin/create-post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${(await supabase.auth.getSession()).data.session?.access_token}`,
          },
          body: JSON.stringify(postData),
        });

        if (!result.ok) {
          console.log('[API_FAILED] Trying RPC fallback...');
          // Fallback: Try RPC function
          const rpcResult = await supabase.rpc('admin_create_post', {
            p_user_id: targetUserId,
            p_type: type,
            p_caption: caption.trim() || null,
            p_media_url: mediaUrl,
            p_visibility: visibility,
            p_is_public: true,
          });

          if (rpcResult.error) {
            throw new Error(rpcResult.error.message || 'RPC failed');
          }

          if (!rpcResult.data?.success) {
            throw new Error(rpcResult.data?.error || 'Failed to create post');
          }

          result = rpcResult;
        } else {
          result = await result.json();
        }

        toast({
          title: '✅ Post created for user!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      } else {
        // Regular user: Direct insert
        const insertResult = await supabase
          .from('posts')
          .insert([postData])
          .select()
          .single();

        if (insertResult.error) throw insertResult.error;
        result = insertResult;

        toast({
          title: '✅ Post shared!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      }

      // Reset form
      setFile(null);
      setPreview(null);
      setCaption('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onPostCreated) onPostCreated();

    } catch (err) {
      console.error('[POST_ERROR]', err);
      toast({
        title: 'Error creating post',
        description: err.message,
        variant: 'destructive'
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      {/* Type Toggle */}
      <div className="flex gap-2 mb-4">
        <button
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
        <button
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
        <button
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
          <button
            onClick={handleRemoveFile}
            className="absolute top-2 right-2 bg-black/60 text-white p-1.5 rounded-full hover:bg-black/80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Caption */}
      <textarea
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

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={(type !== 'text' && !file) || uploading || (type === 'text' && !caption.trim())}
        className="w-full mt-3 bg-gradient-to-r from-rose-500 to-pink-500 text-white py-3 rounded-xl font-semibold text-sm disabled:opacity-50 hover:opacity-90 transition flex items-center justify-center gap-2"
      >
        {uploading ? (
          <><Loader2 className="w-4 h-4 animate-spin" /> Uploading...</>
        ) : (
          'Share Post'
        )}
      </button>
    </div>
  );
}

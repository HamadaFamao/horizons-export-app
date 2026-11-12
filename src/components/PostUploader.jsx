import { receiptAttempt, recoverableAttempt } from '@/lib/audioStudio/publicationReceipt.mjs';
import { VIDEO_MAX_BYTES, VIDEO_SIZE_MESSAGE, videoSizeAllowed } from '@/lib/audioStudio/videoLimits.mjs';
import { addHashtags } from '@/lib/postText';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { qualityError } from '@/lib/qualityGate';
import { generateVideoPoster } from '@/lib/videoPoster';
import {
  MAX_CAPTION_LENGTH,
  createPost,
  extractHashtags,
  getMyPostCapabilities,
  licenseLabel,
  newRequestId,
  resolveLanguageCode,
} from '@/lib/studioService';
import { formatDuration, probeVideo } from '@/lib/mediaProcessing';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import TextOverlayEditor from '@/components/studio/TextOverlayEditor';
import StudioTimeline from '@/components/studio/StudioTimeline';
import CoverFramePicker from '@/components/studio/CoverFramePicker';
import StudioPreview from '@/components/studio/StudioPreview';
import {
  ChevronDown,
  Film,
  Image,
  Loader2,
  Music,
  Palette,
  Scissors,
  Sparkles,
  Type,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

export default function PostUploader({
  onPostCreated,
  userId,
  initialType = 'photo',
  adminManagement = false,
  localReview = false,
  renderRecorder,
  renderMediaEditor,
  localDraft,
  onLocalDraftChange,
  localDraftSaved = true,
  publicationAdapter = null,
  momentLayout = false,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const isAr = String(i18n.language || '').startsWith('ar');
  const draftMode = localReview || Boolean(onLocalDraftChange);
  const { requireQuality, status: qualityStatus } = useQualityGate();
  const { toast } = useToast();

  const [type, setType] = useState(draftMode ? localDraft?.type || initialType : initialType); // 'photo' | 'video' | 'text'
  const [file, setFile] = useState(draftMode ? localDraft?.file || null : null);
  const [sourceFile, setSourceFile] = useState(draftMode ? localDraft?.sourceFile || null : null);
  const [preview, setPreview] = useState(() =>
    draftMode && localDraft?.file ? URL.createObjectURL(localDraft.file) : null
  );
  const [caption, setCaption] = useState(draftMode ? localDraft?.caption || '' : '');
  const [tagDraft, setTagDraft] = useState(draftMode ? localDraft?.tagDraft || '' : '');
  const [tagError, setTagError] = useState('');
  const [visibility, setVisibility] = useState(draftMode ? localDraft?.visibility || 'public' : 'public');
  const [editorState, setEditorState] = useState(draftMode ? localDraft?.editorState || null : null);
  const [draftTransition, setDraftTransition] = useState(false);

  // Phase 4 Studio enhancement state (used when `!momentLayout`)
  const [enhanceOpen, setEnhanceOpen] = useState(false);
  const [enhanceTab, setEnhanceTab] = useState('filters'); // 'filters' | 'text' | 'trim' | 'cover'
  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const [mixOriginal, setMixOriginal] = useState(true);
  const [filterPreset, setFilterPreset] = useState('none');
  const [textOverlays, setTextOverlays] = useState([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(null);
  const [coverTime, setCoverTime] = useState(0);
  const [coverBlob, setCoverBlob] = useState(null);
  const [isBusiness, setIsBusiness] = useState(false);
  const [countryCode, setCountryCode] = useState(null);
  const studioVideoRef = useRef(null);
  const requestIdRef = useRef(null);

  const draftActive = useRef(true);
  useEffect(() => {
    draftActive.current = true;
    return () => {
      draftActive.current = false;
    };
  }, []);

  const attempt = useRef(localDraft?.publishAttempt || null);
  const [attemptBlocked, setAttemptBlocked] = useState(Boolean(localDraft?.publishAttempt));
  const [receiptStatus, setReceiptStatus] = useState('');
  const momentPreviewRef = useRef(null);
  const focusSavedPreview = useRef(false);
  const TagsContainer = momentLayout ? 'details' : 'div';

  useEffect(() => {
    if (momentLayout && preview && focusSavedPreview.current) {
      focusSavedPreview.current = false;
      momentPreviewRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      momentPreviewRef.current?.focus({ preventScroll: true });
    }
  }, [momentLayout, preview]);

  const receiptMode = Boolean(
    publicationAdapter && draftMode && !adminManagement && (!userId || userId === user?.id)
  );
  const changeEditorState = useCallback((value) => setEditorState(value), []);

  useEffect(() => {
    if (draftMode) {
      Promise.resolve()
        .then(() =>
          onLocalDraftChange?.({
            type,
            file,
            sourceFile,
            caption,
            tagDraft,
            visibility,
            editorState,
            publishAttempt: attempt.current,
          })
        )
        .catch(() => {});
    }
  }, [draftMode, onLocalDraftChange, type, file, sourceFile, caption, tagDraft, visibility, editorState]);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);
  const recordInputRef = useRef(null);
  const submitting = useRef(false);
  const published = useRef(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const targetUserId = userId || user?.id;
  const isAdminOperation = adminManagement;

  // Fetch business/country post capabilities for standard Studio audio licensing
  useEffect(() => {
    if (momentLayout || !user?.id) return undefined;
    let alive = true;
    getMyPostCapabilities(user.id).then((caps) => {
      if (!alive) return;
      setIsBusiness(Boolean(caps.isBusiness));
      setCountryCode(caps.countryCode || null);
    });
    return () => {
      alive = false;
    };
  }, [momentLayout, user?.id]);

  // Probe video duration when standard uploader selects a video
  useEffect(() => {
    if (momentLayout || type !== 'video' || !preview) {
      setVideoDuration(0);
      setTrimStart(0);
      setTrimEnd(null);
      return undefined;
    }
    let alive = true;
    probeVideo(preview)
      .then((info) => {
        if (!alive) return;
        const dur = Math.max(0, Number(info.duration) || 0);
        setVideoDuration(dur);
        setTrimStart(0);
        setTrimEnd(dur || null);
        setCoverTime(0);
      })
      .catch(() => {
        if (alive) {
          setVideoDuration(0);
          setTrimStart(0);
          setTrimEnd(null);
        }
      });
    return () => {
      alive = false;
    };
  }, [momentLayout, type, preview]);

  const resetEnhancements = useCallback(() => {
    setEnhanceOpen(false);
    setEnhanceTab('filters');
    setAudioSheetOpen(false);
    setSelectedTrack(null);
    setAudioVolume(0.85);
    setMixOriginal(true);
    setFilterPreset('none');
    setTextOverlays([]);
    setSelectedOverlayId(null);
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(null);
    setCoverTime(0);
    setCoverBlob(null);
    requestIdRef.current = null;
  }, []);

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

    const maxSize = type === 'video' ? VIDEO_MAX_BYTES : 10 * 1024 * 1024;
    if (selected.size > maxSize || (type === 'video' && !videoSizeAllowed(selected))) {
      if (type === 'video') setSubmitError(VIDEO_SIZE_MESSAGE);
      toast({
        title: type === 'video' ? VIDEO_SIZE_MESSAGE : 'Image max size is 10MB',
        variant: 'destructive',
      });
      return;
    }

    setSubmitError('');
    resetEnhancements();
    requestIdRef.current = newRequestId();
    setFile(selected);
    setSourceFile(selected);
    setEditorState(momentLayout && editorState?.sound ? { sound: editorState.sound } : null);
    setPreview(URL.createObjectURL(selected));
  };

  const handleRemoveFile = () => {
    setFile(null);
    setSourceFile(null);
    setEditorState(null);
    setPreview(null);
    resetEnhancements();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleMoveOverlay = useCallback((id, x, y) => {
    setTextOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, x, y } : o)));
  }, []);

  const handleCoverChange = useCallback((sec, blob) => {
    setCoverTime(sec);
    setCoverBlob(blob);
  }, []);

  const snapshot = (marker) => ({
    type,
    file,
    sourceFile,
    caption,
    tagDraft,
    visibility,
    editorState,
    publishAttempt: marker,
  });

  async function acceptReceipt(result) {
    if (result.state !== 'committed') throw Error('Publication not confirmed');
    if (!draftActive.current) return;
    attempt.current = { ...attempt.current, status: 'committed', postId: result.post_id };
    await onLocalDraftChange(snapshot(attempt.current));
    if (!draftActive.current) return;
    await onLocalDraftChange({
      type,
      file: null,
      sourceFile: null,
      caption: '',
      tagDraft: '',
      visibility,
      editorState: null,
      publishAttempt: null,
    });
    attempt.current = null;
    setAttemptBlocked(false);
    setFile(null);
    setSourceFile(null);
    setEditorState(null);
    setPreview(null);
    setCaption('');
    setTagDraft('');
    resetEnhancements();
    setReceiptStatus(
      publicationAdapter?.simulation
        ? 'Test publication confirmed. Nothing was published to FAMO.'
        : 'Publication confirmed.'
    );
    setSubmitError('');
    onPostCreated?.();
  }

  async function recoverPublication(retry = false) {
    if (localReview || !receiptMode || !recoverableAttempt(attempt.current, targetUserId) || submitting.current) {
      return;
    }
    submitting.current = true;
    setUploading(true);
    setSubmitError('');
    try {
      const result = await publicationAdapter.check(attempt.current);
      if (!draftActive.current) return;
      if (result.state === 'committed') await acceptReceipt(result);
      else if (retry) {
        await onLocalDraftChange(snapshot(attempt.current));
        if (!draftActive.current) return;
        await acceptReceipt(await publicationAdapter.publish(attempt.current));
      } else {
        setReceiptStatus('Not confirmed. You can retry this same request safely.');
      }
    } catch {
      if (draftActive.current) {
        setReceiptStatus('');
        setSubmitError('Could not confirm publication. Your draft is saved. Check again when connected.');
      }
    } finally {
      submitting.current = false;
      if (draftActive.current) setUploading(false);
    }
  }

  const handleSubmit = async () => {
    if (momentLayout && editorState?.composition?.sound) {
      setSubmitError('Prepare and save your music video before publishing.');
      return;
    }
    if (draftMode && attempt.current) {
      setSubmitError('Publication confirmation pending. Your draft is kept. Do not resend this post.');
      return;
    }
    if (published.current) {
      setSubmitError('This post was already sent. Reload before creating another post.');
      return;
    }
    if (localReview) {
      setSubmitError('Publishing is disabled in this local review.');
      return;
    }
    if (draftMode && (!localDraftSaved || draftTransition)) return;
    if (receiptMode && type !== 'video') {
      setSubmitError('This studio publishes videos. Your draft is kept. Use the existing post tools for photos or text.');
      return;
    }
    if (type === 'video' && !videoSizeAllowed(file)) {
      setSubmitError(VIDEO_SIZE_MESSAGE);
      return;
    }
    if (tagDraft.trim()) {
      setTagError('Tap Add hashtags or clear this field before sharing.');
      return;
    }
    if (!requireQuality()) return;
    if (!targetUserId) {
      setSubmitError('Your session is still loading. Please try again.');
      return;
    }
    if ((type !== 'text' && !file) || (type === 'text' && !caption.trim()) || submitting.current) return;

    submitting.current = true;
    setSubmitError('');
    setUploading(true);
    setUploadProgress(15);

    try {
      if (draftMode) {
        await onLocalDraftChange({
          type,
          file,
          sourceFile,
          caption,
          tagDraft,
          visibility,
          editorState,
          publishAttempt: attempt.current,
        });
      }
      if (!draftActive.current) throw Error('Draft closed. Saved video retained.');

      let mediaUrl = null;
      let thumbnailUrl = null;
      let poster = !momentLayout && type === 'video' && coverBlob ? coverBlob : null;
      if (!poster && type === 'video' && visibility === 'public') {
        try {
          poster = await generateVideoPoster(file);
        } catch {
          throw Object.assign(
            new Error('Could not prepare the video thumbnail. Your video and draft are saved. Please try again.'),
            { studioPosterError: true }
          );
        }
      }

      if (type !== 'text') {
        const ext = (file.name || 'upload.bin').split('.').pop();
        const uploadOwnerId = user?.id;
        const fileName = `${uploadOwnerId}/${Date.now()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from('posts')
          .upload(fileName, file, { upsert: false });

        if (uploadError) throw uploadError;
        setUploadProgress(65);

        const { data: urlData } = supabase.storage.from('posts').getPublicUrl(fileName);
        mediaUrl = urlData.publicUrl;

        if (poster) {
          const posterName = `${uploadOwnerId}/posters/${crypto.randomUUID()}.jpg`;
          const { error: posterError } = await supabase.storage
            .from('posts')
            .upload(posterName, poster, { contentType: 'image/jpeg', upsert: false });
          if (posterError) {
            throw new Error(
              'Your video preview could not be uploaded. Your post has not been published. Please try again.'
            );
          }
          thumbnailUrl = supabase.storage.from('posts').getPublicUrl(posterName).data.publicUrl;
        }
      }

      setUploadProgress(85);

      const postData = {
        user_id: targetUserId,
        type,
        caption: caption.trim() || null,
        media_url: mediaUrl,
        ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
        visibility,
        is_public: visibility === 'public',
      };

      if (draftMode && !draftActive.current) throw Error('Draft closed before publishing.');
      if (draftMode) {
        attempt.current = receiptMode
          ? (publicationAdapter.createAttempt || receiptAttempt)(targetUserId, postData)
          : {
              id: crypto.randomUUID(),
              status: 'confirmation-pending',
              startedAt: Date.now(),
              owner: targetUserId,
            };
        setAttemptBlocked(true);
        await onLocalDraftChange({
          type,
          file,
          sourceFile,
          caption,
          tagDraft,
          visibility,
          editorState,
          publishAttempt: attempt.current,
        });
        if (!draftActive.current) throw Error('Draft closed before publication.');
      }

      if (receiptMode) {
        await acceptReceipt(await publicationAdapter.publish(attempt.current));
        return;
      }

      if (isAdminOperation) {
        const { data: result, error } = await supabase.rpc('admin_create_user_post', {
          p_user_id: targetUserId,
          p_type: type,
          p_caption: postData.caption,
          p_media_url: mediaUrl,
          p_thumbnail_url: thumbnailUrl,
          p_visibility: visibility,
          p_is_public: postData.is_public,
        });
        if (error) throw error;
        if (!result?.success) throw new Error('Admin post creation failed');

        toast({
          title: '✅ Post created for user!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      } else {
        const isTrimStartSet = !momentLayout && type === 'video' && trimStart > 0.05;
        const isTrimEndSet =
          !momentLayout &&
          type === 'video' &&
          trimEnd != null &&
          videoDuration > 0 &&
          trimEnd < videoDuration - 0.05;
        const effectiveDuration =
          type === 'video' && videoDuration > 0
            ? Math.max(0.1, (isTrimEndSet ? trimEnd : videoDuration) - (isTrimStartSet ? trimStart : 0))
            : null;

        if (!requestIdRef.current) requestIdRef.current = newRequestId();
        const createRes = await createPost({
          type,
          caption: caption.trim(),
          mediaUrl,
          thumbnailUrl,
          visibility,
          durationSeconds: effectiveDuration,
          audioTrackId: !momentLayout ? selectedTrack?.id || null : null,
          audioVolume,
          originalAudio: mixOriginal,
          hashtags: extractHashtags(caption),
          language: resolveLanguageCode(i18n.language),
          countryCode,
          filterPreset: !momentLayout ? filterPreset : 'none',
          textOverlays: !momentLayout ? textOverlays : [],
          trimStartSec: isTrimStartSet ? trimStart : null,
          trimEndSec: isTrimEndSet ? trimEnd : null,
          requestId: requestIdRef.current,
        });

        if (!createRes.success) {
          throw new Error(createRes.error || 'Could not publish post.');
        }

        toast({
          title: '✅ Post shared!',
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      }

      setUploadProgress(100);
      if (draftMode) {
        published.current = true;
        await onLocalDraftChange({
          type,
          file: null,
          sourceFile: null,
          caption: '',
          tagDraft: '',
          visibility,
          editorState: null,
          publishAttempt: null,
        });
        attempt.current = null;
        setAttemptBlocked(false);
      }
      setFile(null);
      setSourceFile(null);
      setEditorState(null);
      setPreview(null);
      setCaption('');
      setTagDraft('');
      setTagError('');
      resetEnhancements();
      published.current = false;
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onPostCreated) onPostCreated();
    } catch (err) {
      console.error('[POST_ERROR]', err);
      const message = attempt.current
        ? 'Publication confirmation pending. Your draft is kept. Do not resend this post.'
        : published.current
          ? 'Post sent, but the local draft could not be cleared. Do not send it again.'
          : err.studioPosterError
            ? err.message
            : qualityError(err, 'Your post could not be shared yet. Please try again.');
      setSubmitError(message);
      toast({ title: 'Before you share', description: message, variant: 'destructive' });
    } finally {
      submitting.current = false;
      setUploading(false);
      setUploadProgress(0);
    }
  };

  if (qualityStatus?.enabled && !qualityStatus.complete) {
    return (
      <section className="space-y-3 rounded-2xl border border-rose-100 bg-rose-50 p-5">
        <h2 className="font-semibold text-slate-900">Before you share</h2>
        <p className="text-sm text-slate-600">Add your photo and display name so people can recognize you.</p>
        <button
          type="button"
          onClick={requireQuality}
          className="min-h-12 rounded-xl bg-rose-600 px-5 text-white"
        >
          Complete profile
        </button>
      </section>
    );
  }

  const hasActiveEnhancements = Boolean(
    selectedTrack ||
      (filterPreset && filterPreset !== 'none') ||
      textOverlays.some((o) => o.text.trim()) ||
      trimStart > 0.05 ||
      (trimEnd != null && videoDuration > 0 && trimEnd < videoDuration - 0.05) ||
      coverBlob
  );
  const showInteractiveStudioPreview =
    !momentLayout && (enhanceOpen || hasActiveEnhancements);
  const captionLimit = draftMode ? 500 : MAX_CAPTION_LENGTH;

  const MediaPicker = draftMode ? 'div' : 'label';
  return (
    <form
      aria-label="Create a post"
      onSubmit={(event) => {
        event.preventDefault();
        return handleSubmit();
      }}
      className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
    >
      <fieldset disabled={uploading || draftTransition || attemptBlocked} className="min-w-0">
        {/* Type Toggle */}
        {(!momentLayout || type !== 'video') && (
          <div className="mb-4 flex gap-2">
            <button
              type="button"
              disabled={receiptMode}
              aria-pressed={type === 'photo'}
              onClick={() => {
                setType('photo');
                handleRemoveFile();
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium transition',
                type === 'photo'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              <Image className="h-4 w-4" />
              Photo
            </button>
            <button
              type="button"
              aria-pressed={type === 'video'}
              onClick={() => {
                setType('video');
                handleRemoveFile();
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium transition',
                type === 'video'
                  ? 'bg-purple-500 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              <Video className="h-4 w-4" />
              Video
            </button>
            <button
              type="button"
              disabled={receiptMode}
              aria-pressed={type === 'text'}
              onClick={() => {
                setType('text');
                handleRemoveFile();
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium transition',
                type === 'text'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              <span className="text-base">✍️</span>
              Text
            </button>
          </div>
        )}

        {draftMode &&
          type === 'video' &&
          !preview &&
          renderRecorder?.({
            editorState,
            draftSaved: localDraftSaved,
            onChange: async (value) => {
              await onLocalDraftChange({
                type,
                file,
                sourceFile,
                caption,
                tagDraft,
                visibility,
                editorState: value,
                publishAttempt: attempt.current,
              });
              setEditorState(value);
            },
            onRecorded: async (next, value) => {
              if (!videoSizeAllowed(next)) throw Error(VIDEO_SIZE_MESSAGE);
              await onLocalDraftChange({
                type,
                file: next,
                sourceFile: next,
                caption,
                tagDraft,
                visibility,
                editorState: value,
                publishAttempt: attempt.current,
              });
              focusSavedPreview.current = true;
              setEditorState(value);
              setFile(next);
              setSourceFile(next);
              setPreview(URL.createObjectURL(next));
            },
          })}

        {type === 'video' && (
          <p className="mb-2 text-xs text-gray-500">
            Video limit: 50 MB. Larger files will not replace your saved draft.
          </p>
        )}

        {/* File Upload Area */}
        {type !== 'text' && !preview && (
          type === 'video' ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <MediaPicker className="flex-1 cursor-pointer">
                  <input
                    type="file"
                    disabled={draftMode && !localDraftSaved}
                    accept="video/*"
                    ref={recordInputRef}
                    aria-label="Record video with camera"
                    hidden={draftMode}
                    capture="environment"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="flex items-center justify-center gap-2 rounded-xl bg-purple-100 py-2.5 text-sm font-medium text-purple-700 transition hover:bg-purple-200">
                    {draftMode ? (
                      <button
                        type="button"
                        disabled={!localDraftSaved}
                        onClick={(e) => {
                          e.preventDefault();
                          recordInputRef.current?.click();
                        }}
                      >
                        <span aria-hidden="true">📹</span> Record Video
                      </button>
                    ) : (
                      '📹 Record Video'
                    )}
                  </div>
                </MediaPicker>

                <MediaPicker className="flex-1 cursor-pointer">
                  <input
                    ref={fileInputRef}
                    hidden={draftMode}
                    aria-label="Upload video from device"
                    type="file"
                    disabled={draftMode && !localDraftSaved}
                    accept="video/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="flex items-center justify-center gap-2 rounded-xl bg-gray-100 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-200">
                    {draftMode ? (
                      <button
                        type="button"
                        disabled={!localDraftSaved}
                        onClick={(e) => {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }}
                      >
                        <span aria-hidden="true">📤</span> Upload Video
                      </button>
                    ) : (
                      '📂 Upload Video'
                    )}
                  </div>
                </MediaPicker>
              </div>
            </div>
          ) : (
            <label className="block cursor-pointer">
              <input
                ref={fileInputRef}
                type="file"
                disabled={draftMode && !localDraftSaved}
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="rounded-xl border-2 border-dashed border-gray-200 p-8 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30">
                <Upload className="mx-auto mb-2 h-8 w-8 text-gray-300" />
                <p className="text-sm font-medium text-gray-500">Upload Photo</p>
                <p className="mt-1 text-xs text-gray-400">JPG, PNG, WEBP (max 10MB)</p>
              </div>
            </label>
          )
        )}

        {/* Media Preview */}
        {type !== 'text' && preview && (
          <div
            ref={momentPreviewRef}
            tabIndex={momentLayout ? -1 : undefined}
            aria-label={momentLayout ? 'Saved video preview' : undefined}
            className={cn('relative mb-3 overflow-hidden rounded-xl', momentLayout && 'moment-preview')}
          >
            {showInteractiveStudioPreview ? (
              <StudioPreview
                kind={type === 'video' ? 'video' : 'image'}
                mediaUrl={preview}
                videoRef={studioVideoRef}
                filterPreset={filterPreset}
                overlays={textOverlays}
                selectedOverlayId={selectedOverlayId}
                onSelectOverlay={setSelectedOverlayId}
                onMoveOverlay={handleMoveOverlay}
                trimStart={trimStart}
                trimEnd={trimEnd ?? (videoDuration || undefined)}
                audioTrack={selectedTrack}
                audioVolume={audioVolume}
                mixOriginal={mixOriginal}
              />
            ) : type === 'photo' ? (
              <img src={preview} alt="preview" className="max-h-64 w-full object-cover" />
            ) : (
              <video
                src={preview}
                className={momentLayout ? 'w-full object-contain' : 'max-h-64 w-full object-cover'}
                controls
                playsInline
              />
            )}
            <button
              type="button"
              aria-label="Remove selected media"
              onClick={handleRemoveFile}
              className="absolute right-2 top-2 z-10 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Collapsible Phase 4 Studio Enhancement Toolbar (non-moment standard PostUploader) */}
        {!momentLayout && (type === 'photo' || type === 'video') && preview && (
          <div className="mb-3 rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50/60 via-white to-indigo-50/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEnhanceOpen((v) => !v)}
                aria-expanded={enhanceOpen}
                className="inline-flex items-center gap-2 text-start text-xs font-bold text-gray-800 hover:text-rose-600 focus-visible:outline-none"
              >
                <Sparkles className="h-4 w-4 text-rose-500" aria-hidden="true" />
                <span>
                  {t('studio.enhance.title', 'Enhance: Licensed Music, Filters & Text ✨')}
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 text-gray-500 transition-transform', enhanceOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => setAudioSheetOpen(true)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition',
                  selectedTrack
                    ? 'bg-rose-500 text-white shadow-sm hover:bg-rose-600'
                    : 'border border-rose-200 bg-white text-rose-600 hover:bg-rose-50'
                )}
              >
                <Music className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[10rem] truncate">
                  {selectedTrack
                    ? isAr && selectedTrack.title_ar
                      ? selectedTrack.title_ar
                      : selectedTrack.title
                    : t('studio.audio.choose_btn', 'Add Licensed Music')}
                </span>
              </button>
            </div>

            {selectedTrack && !enhanceOpen && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white/80 px-2.5 py-1.5 text-xs text-gray-700 border border-rose-100">
                <span className="truncate font-medium">
                  🎵 {isAr && selectedTrack.title_ar ? selectedTrack.title_ar : selectedTrack.title} ·{' '}
                  {licenseLabel(selectedTrack.license_type, isAr)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTrack(null)}
                  className="text-gray-400 hover:text-rose-600"
                  aria-label={t('studio.audio.remove', 'Remove music')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {enhanceOpen && (
              <div className="mt-3 space-y-3 border-t border-rose-100 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEnhanceTab('filters')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                      enhanceTab === 'filters'
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                    )}
                  >
                    <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('studio.tabs.filters', 'Filters')}
                    {filterPreset !== 'none' ? ' •' : ''}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEnhanceTab('text')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                      enhanceTab === 'text'
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                    )}
                  >
                    <Type className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('studio.tabs.text', 'Text')}
                    {textOverlays.length > 0 ? ` (${textOverlays.length})` : ''}
                  </button>

                  {type === 'video' && videoDuration > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEnhanceTab('trim')}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          enhanceTab === 'trim'
                            ? 'bg-gray-900 text-white'
                            : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                        )}
                      >
                        <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio.tabs.trim', 'Trim')}
                        {trimStart > 0.05 || (trimEnd != null && trimEnd < videoDuration - 0.05)
                          ? ` (${formatDuration(Math.max(0, (trimEnd ?? videoDuration) - trimStart))})`
                          : ''}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEnhanceTab('cover')}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          enhanceTab === 'cover'
                            ? 'bg-gray-900 text-white'
                            : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                        )}
                      >
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio.tabs.cover', 'Cover')}
                      </button>
                    </>
                  )}
                </div>

                {enhanceTab === 'filters' && (
                  <FilterPicker value={filterPreset} onChange={setFilterPreset} />
                )}

                {enhanceTab === 'text' && (
                  <TextOverlayEditor
                    overlays={textOverlays}
                    selectedId={selectedOverlayId}
                    onSelect={setSelectedOverlayId}
                    onChange={setTextOverlays}
                  />
                )}

                {enhanceTab === 'trim' && type === 'video' && videoDuration > 0 && (
                  <StudioTimeline
                    duration={videoDuration}
                    start={trimStart}
                    end={trimEnd ?? videoDuration}
                    onChange={(s, e) => {
                      setTrimStart(s);
                      setTrimEnd(e);
                    }}
                    onScrub={(sec) => {
                      if (studioVideoRef.current) studioVideoRef.current.currentTime = sec;
                    }}
                    isRtl={isRtl}
                  />
                )}

                {enhanceTab === 'cover' && type === 'video' && videoDuration > 0 && (
                  <CoverFramePicker
                    videoUrl={preview}
                    trimStart={trimStart}
                    trimEnd={trimEnd ?? videoDuration}
                    coverTime={coverTime}
                    onChange={handleCoverChange}
                  />
                )}
              </div>
            )}

            <AudioPickerSheet
              open={audioSheetOpen}
              onOpenChange={setAudioSheetOpen}
              selectedTrack={selectedTrack}
              onSelect={setSelectedTrack}
              volume={audioVolume}
              onVolume={setAudioVolume}
              mixOriginal={mixOriginal}
              onMixOriginal={setMixOriginal}
              hasVideo={type === 'video'}
              isBusiness={isBusiness}
            />
          </div>
        )}

        {type === 'video' &&
          sourceFile &&
          renderMediaEditor?.({
            sourceFile,
            onCommit: async (next, value) => {
              if (!draftMode || !draftActive.current || attempt.current) throw Error('Draft is not editable');
              if (!videoSizeAllowed(next)) throw Error(VIDEO_SIZE_MESSAGE);
              await onLocalDraftChange({
                type,
                file: next,
                sourceFile: next,
                caption,
                tagDraft,
                visibility,
                editorState: value,
                publishAttempt: null,
              });
              if (!draftActive.current) return;
              focusSavedPreview.current = true;
              setEditorState(value);
              setFile(next);
              setSourceFile(next);
              setPreview(URL.createObjectURL(next));
            },
            initialEditorState: editorState,
            onEditorStateChange: changeEditorState,
            commitEditorState: draftMode
              ? async (value) => {
                  if (!onLocalDraftChange || !draftActive.current) throw Error('Durable draft save unavailable');
                  setDraftTransition(true);
                  try {
                    await onLocalDraftChange({
                      type,
                      file,
                      sourceFile,
                      caption,
                      tagDraft,
                      visibility,
                      editorState: value,
                      publishAttempt: attempt.current,
                    });
                    if (draftActive.current) setEditorState(value);
                  } finally {
                    if (draftActive.current) setDraftTransition(false);
                  }
                }
              : undefined,
            draftSaved: localDraftSaved,
            onUseFile: (nextFile) => {
              if (!videoSizeAllowed(nextFile)) {
                setSubmitError(VIDEO_SIZE_MESSAGE);
                return;
              }
              setFile(nextFile);
              setPreview(URL.createObjectURL(nextFile));
            },
          })}

        {draftMode && type === 'video' && file && file !== sourceFile && preview && (
          <a href={preview} download="famo-local-mixed.mp4">
            Download saved exported video
          </a>
        )}

        {/* Caption */}
        {draftMode && (
          <label htmlFor="local-post-caption">
            Post caption{' '}
            {!momentLayout && (
              <small id="local-caption-help">
                Write the text viewers will see with your video or post. This is not the file name.
              </small>
            )}
          </label>
        )}
        <textarea
          id={draftMode ? 'local-post-caption' : undefined}
          aria-describedby={draftMode && !momentLayout ? 'local-caption-help' : undefined}
          aria-label="Post caption"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={draftMode ? 'Describe your video for viewers…' : 'Write a caption...'}
          maxLength={captionLimit}
          rows={2}
          dir="auto"
          className="mt-3 w-full resize-none rounded-xl bg-gray-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-300"
        />
        <p className="text-right text-xs text-gray-400">
          {caption.length}/{captionLimit}
        </p>

        <TagsContainer className="mb-3 mt-3">
          {momentLayout && <summary># Hashtags (optional)</summary>}
          <label className="text-sm font-medium" htmlFor="post-hashtags">
            Hashtags
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="post-hashtags"
              value={tagDraft}
              onChange={(e) => {
                setTagDraft(e.target.value);
                setTagError('');
              }}
              placeholder="#Travel #Music"
              maxLength={500}
              className="min-w-0 flex-1 rounded-xl border bg-transparent p-2"
            />
            <button
              type="button"
              disabled={!tagDraft.trim()}
              className="rounded-xl border px-3"
              onClick={() => {
                try {
                  setCaption(addHashtags(caption, tagDraft));
                  setTagDraft('');
                  setTagError('');
                } catch (e) {
                  setTagError(e.message);
                }
              }}
            >
              Add hashtags
            </button>
          </div>
          <p className="mt-1 text-xs">Add tags to your caption before sharing.</p>
          {tagError && <p role="alert">{tagError}</p>}
        </TagsContainer>

        {/* Visibility */}
        <div className={momentLayout ? 'moment-privacy' : 'mt-3 flex gap-2'} aria-label="Post audience">
          {[
            { key: 'public', label: '🌍 Public' },
            { key: 'followers', label: '👥 Followers' },
            { key: 'friends', label: '👫 Friends' },
            { key: 'private', label: '🔒 Private' },
          ].map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={visibility === v.key}
              onClick={() => setVisibility(v.key)}
              className={cn(
                'flex-1 rounded-xl py-2 text-xs font-medium transition',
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

      {attemptBlocked && (
        <p role="status">
          Publication confirmation pending. Your video, caption and privacy are saved. Sending again is blocked until
          this attempt is checked.
        </p>
      )}
      {submitError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {submitError}
        </p>
      )}
      {receiptStatus && (
        <p role="status" className="studio-publication-result">
          {receiptStatus}
        </p>
      )}
      {receiptMode && recoverableAttempt(attempt.current, targetUserId) && (
        <div>
          <button type="button" disabled={localReview || uploading} onClick={() => recoverPublication(false)}>
            Check publication result
          </button>
          {receiptStatus.startsWith('Not confirmed.') && (
            <button type="button" disabled={localReview || uploading} onClick={() => recoverPublication(true)}>
              Retry same publication
            </button>
          )}
        </div>
      )}
      {localReview && <p>Preview only — publishing is disabled. Your draft stays saved.</p>}

      {uploading && uploadProgress > 0 && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
          <div
            className="h-full bg-gradient-to-r from-rose-500 to-pink-500 transition-all duration-300"
            style={{ width: `${uploadProgress}%` }}
          />
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={
          Boolean(momentLayout && editorState?.composition?.sound) ||
          attemptBlocked ||
          localReview ||
          (draftMode && (!localDraftSaved || draftTransition)) ||
          (type !== 'text' && !file) ||
          uploading ||
          (type === 'text' && !caption.trim())
        }
        className={cn(
          'mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50',
          momentLayout && 'moment-publish'
        )}
      >
        {uploading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Uploading...
          </>
        ) : draftMode ? (
          <>
            <span aria-hidden="true">🚀</span> Publish Post
          </>
        ) : (
          'Share Post'
        )}
      </button>
    </form>
  );
}

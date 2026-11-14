import { receiptAttempt, recoverableAttempt } from '@/lib/audioStudio/publicationReceipt.mjs';
import { RECORDING_STOP_BYTES, VIDEO_MAX_BYTES, videoSizeAllowed } from '@/lib/audioStudio/videoLimits.mjs';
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
  MAX_STANDARD_VIDEO_BYTES,
  createPost,
  extractHashtags,
  getMaxVideoDurationSeconds,
  getMyPostCapabilities,
  licenseLabel,
  newRequestId,
  resolveLanguageCode,
  updateMomentCreativeMeta,
  uploadToPostBucket,
} from '@/lib/studioService';
import {
  extensionForMime,
  formatDuration,
  probeVideo,
  resolveMimeType,
} from '@/lib/mediaProcessing';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import TextOverlayEditor from '@/components/studio/TextOverlayEditor';
import StudioTimeline from '@/components/studio/StudioTimeline';
import CoverFramePicker from '@/components/studio/CoverFramePicker';
import StudioPreview from '@/components/studio/StudioPreview';
import VirtualBackgroundPicker from '@/components/studio/VirtualBackgroundPicker';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from '@/components/studio/AiVideoGeneratorModal';
import MusicRecorder from '@/components/studio/MusicRecorder';
import { bakeMediaWithStudioBackground } from '@/lib/aiVideoRenderer';
import {
  deriveTitleFromFileName,
  uploadAndRegisterAudioTrack,
} from '@/lib/audioLibraryClient';
import {
  Camera,
  ChevronDown,
  Film,
  Image,
  Layers,
  Loader2,
  Music,
  Palette,
  Scissors,
  Sparkles,
  Sticker,
  Type,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

const QUICK_EMOJI_STICKERS = ['🔥', '✨', '💬', '📍', '❤️', '🎬'];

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
  contentKind = null,
  initialFile = null,
  initialCaption = '',
  defaultOpenCamera = false,
  defaultOpenAiModal = false,
  initialAiPrompt = '',
  externalTriggerUploadRef = null,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const preferArMeta = String(i18n.language || '').startsWith('ar');
  const draftMode = localReview || Boolean(onLocalDraftChange);
  const { requireQuality, status: qualityStatus } = useQualityGate();
  const { toast } = useToast();

  const effectiveContentKind = contentKind || (momentLayout ? 'moment' : null);
  const isShortMode = effectiveContentKind === 'moment' || effectiveContentKind === 'story';
  const maxDurationSec = getMaxVideoDurationSeconds(effectiveContentKind);
  const maxDurationMin = Math.max(1, Math.round(maxDurationSec / 60));

  const receiptMode = Boolean(
    publicationAdapter && draftMode && !adminManagement && (!userId || userId === user?.id)
  );
  const maxVideoBytes = draftMode || receiptMode ? VIDEO_MAX_BYTES : MAX_STANDARD_VIDEO_BYTES;
  const maxVideoMb = Math.round(maxVideoBytes / (1024 * 1024));

  const [type, setType] = useState(draftMode ? localDraft?.type || initialType : initialType); // 'photo' | 'video' | 'text'
  const [file, setFile] = useState(draftMode ? localDraft?.file || null : null);
  const [sourceFile, setSourceFile] = useState(draftMode ? localDraft?.sourceFile || null : null);
  const [preview, setPreview] = useState(() =>
    draftMode && localDraft?.file ? URL.createObjectURL(localDraft.file) : null
  );
  const [caption, setCaption] = useState(draftMode ? localDraft?.caption || initialCaption || '' : initialCaption || '');
  const [tagDraft, setTagDraft] = useState(draftMode ? localDraft?.tagDraft || '' : '');
  const [tagError, setTagError] = useState('');
  const [visibility, setVisibility] = useState(draftMode ? localDraft?.visibility || 'public' : 'public');
  const [editorState, setEditorState] = useState(draftMode ? localDraft?.editorState || null : null);
  const [draftTransition, setDraftTransition] = useState(false);

  // Live Camera Studio & AI Video Generator state
  const [cameraStudioOpen, setCameraStudioOpen] = useState(Boolean(defaultOpenCamera));
  const [aiModalOpen, setAiModalOpen] = useState(Boolean(defaultOpenAiModal));

  // Pro Visual Editor Toolbar state (unlocked across ALL modes: Post, Moment, Story)
  const [enhanceOpen, setEnhanceOpen] = useState(Boolean(momentLayout || isShortMode));
  const [enhanceTab, setEnhanceTab] = useState('filters'); // 'filters' | 'bg' | 'text' | 'trim' | 'cover'
  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const [mixOriginal, setMixOriginal] = useState(true);
  const [filterPreset, setFilterPreset] = useState('none');
  const [bgPreset, setBgPreset] = useState('none');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [bakingBg, setBakingBg] = useState(false);
  const [bakingProgress, setBakingProgress] = useState(0);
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
  const loadedInitialFileRef = useRef(null);

  const draftActive = useRef(true);
  useEffect(() => {
    draftActive.current = true;
    return () => {
      draftActive.current = false;
    };
  }, []);

  useEffect(() => {
    if (defaultOpenCamera) {
      setType('video');
      setCameraStudioOpen(true);
    }
  }, [defaultOpenCamera]);

  useEffect(() => {
    if (defaultOpenAiModal) {
      setType('video');
      setAiModalOpen(true);
    }
  }, [defaultOpenAiModal]);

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

  useEffect(() => {
    if (externalTriggerUploadRef) {
      externalTriggerUploadRef.current = () => {
        fileInputRef.current?.click();
      };
    }
  }, [externalTriggerUploadRef]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  const targetUserId = userId || user?.id;
  const isAdminOperation = adminManagement;

  // Fetch business/country post capabilities for licensed music across all studio modes
  useEffect(() => {
    if (!user?.id) return undefined;
    let alive = true;
    getMyPostCapabilities(user.id).then((caps) => {
      if (!alive) return;
      setIsBusiness(Boolean(caps.isBusiness));
      setCountryCode(caps.countryCode || null);
    });
    return () => {
      alive = false;
    };
  }, [user?.id]);

  // Probe video duration across ALL modes (Long Post, Moment, Story)
  useEffect(() => {
    if (type !== 'video' || !preview) {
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
        setTrimEnd(dur > maxDurationSec ? maxDurationSec : dur || null);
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
  }, [type, preview, maxDurationSec]);

  const resetEnhancements = useCallback(() => {
    setEnhanceOpen(Boolean(momentLayout || isShortMode));
    setEnhanceTab('filters');
    setAudioSheetOpen(false);
    setSelectedTrack(null);
    setAudioVolume(0.85);
    setMixOriginal(true);
    setFilterPreset('none');
    setBgPreset('none');
    setCustomBgUrl('');
    setBakingBg(false);
    setBakingProgress(0);
    setTextOverlays([]);
    setSelectedOverlayId(null);
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(null);
    setCoverTime(0);
    setCoverBlob(null);
    requestIdRef.current = null;
  }, [momentLayout, isShortMode]);

  // Accept externally injected File (e.g. from AI Video Studio on StoryWorld / CreatorStudio)
  useEffect(() => {
    if (!initialFile || loadedInitialFileRef.current === initialFile) return;
    loadedInitialFileRef.current = initialFile;
    const isImg = initialFile.type?.startsWith('image/');
    const nextType = isImg ? 'photo' : 'video';
    setSubmitError('');
    resetEnhancements();
    setEnhanceOpen(true);
    requestIdRef.current = newRequestId();
    setType(nextType);
    setFile(initialFile);
    setSourceFile(initialFile);
    setEditorState({ embeddedAudio: true });
    setPreview(URL.createObjectURL(initialFile));
    if (initialCaption) {
      setCaption((prev) => prev || initialCaption);
    }
  }, [initialFile, initialCaption, resetEnhancements]);

  const validateVideoFileSize = useCallback(
    (candidate) => {
      if (!candidate) return false;
      if (draftMode || receiptMode) return videoSizeAllowed(candidate);
      return candidate.size > 0 && candidate.size <= maxVideoBytes;
    },
    [draftMode, receiptMode, maxVideoBytes]
  );

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    const isVideo = selected.type.startsWith('video/');
    const isImage = selected.type.startsWith('image/');

    // Allow seamless image/video switch when uploading in Story mode
    let targetType = type;
    if (effectiveContentKind === 'story' && !receiptMode) {
      if (isImage && type !== 'photo') {
        targetType = 'photo';
        setType('photo');
      } else if (isVideo && type !== 'video') {
        targetType = 'video';
        setType('video');
      }
    }

    if (targetType === 'photo' && !isImage) {
      toast({ title: t('studio_ai.uploader.err_select_image'), variant: 'destructive' });
      return;
    }
    if (targetType === 'video' && !isVideo) {
      toast({ title: t('studio_ai.uploader.err_select_video'), variant: 'destructive' });
      return;
    }

    if (targetType === 'photo' && selected.size > 15 * 1024 * 1024) {
      toast({ title: t('studio_ai.uploader.err_image_size'), variant: 'destructive' });
      return;
    }

    if (targetType === 'video' && !validateVideoFileSize(selected)) {
      const msg = t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb });
      setSubmitError(msg);
      toast({ title: msg, variant: 'destructive' });
      return;
    }

    setSubmitError('');
    resetEnhancements();
    setEnhanceOpen(true);
    setCameraStudioOpen(false);
    requestIdRef.current = newRequestId();
    setFile(selected);
    setSourceFile(selected);
    setEditorState(momentLayout && editorState?.sound ? { sound: editorState.sound } : null);
    setPreview(URL.createObjectURL(selected));
  };

  const handleCameraRecorded = useCallback(
    async (recordedFile, nextEditorState) => {
      if (!validateVideoFileSize(recordedFile)) {
        const msg = t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb });
        setSubmitError(msg);
        throw new Error(msg);
      }
      setSubmitError('');
      resetEnhancements();
      setEnhanceOpen(true);
      setCameraStudioOpen(false);
      requestIdRef.current = newRequestId();
      const mergedState = { ...(nextEditorState || {}), embeddedAudio: true };
      if (draftMode) {
        await onLocalDraftChange?.({
          type: 'video',
          file: recordedFile,
          sourceFile: recordedFile,
          caption,
          tagDraft,
          visibility,
          editorState: mergedState,
          publishAttempt: attempt.current,
        });
      }
      focusSavedPreview.current = true;
      setType('video');
      setEditorState(mergedState);
      setFile(recordedFile);
      setSourceFile(recordedFile);
      setPreview(URL.createObjectURL(recordedFile));
    },
    [validateVideoFileSize, maxVideoMb, t, resetEnhancements, draftMode, onLocalDraftChange, caption, tagDraft, visibility]
  );

  const handleAiVideoGenerated = useCallback(
    async (gen) => {
      if (!gen?.file) return;
      if (!validateVideoFileSize(gen.file)) {
        const msg = t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb });
        setSubmitError(msg);
        toast({ title: msg, variant: 'destructive' });
        return;
      }
      setSubmitError('');
      resetEnhancements();
      setEnhanceOpen(true);
      setCameraStudioOpen(false);
      requestIdRef.current = newRequestId();
      const nextCaption = caption.trim() ? caption : gen.suggestedCaption || '';
      const mergedState = { embeddedAudio: true, aiGenerated: true };
      if (draftMode) {
        await onLocalDraftChange?.({
          type: 'video',
          file: gen.file,
          sourceFile: gen.file,
          caption: nextCaption,
          tagDraft,
          visibility,
          editorState: mergedState,
          publishAttempt: attempt.current,
        });
      }
      focusSavedPreview.current = true;
      setType('video');
      setCaption(nextCaption);
      setEditorState(mergedState);
      setFile(gen.file);
      setSourceFile(gen.file);
      setPreview(URL.createObjectURL(gen.file));
    },
    [validateVideoFileSize, maxVideoMb, t, toast, resetEnhancements, caption, draftMode, onLocalDraftChange, tagDraft, visibility]
  );

  const handleCustomBgChange = useCallback((urlOrFile) => {
    if (typeof urlOrFile === 'string') {
      setCustomBgUrl(urlOrFile);
    } else if (urlOrFile instanceof Blob) {
      setCustomBgUrl(URL.createObjectURL(urlOrFile));
    }
  }, []);

  const handleLocalAudioImport = useCallback(
    async (audioFile) => {
      if (!audioFile) return;
      try {
        const res = await uploadAndRegisterAudioTrack({
          file: audioFile,
          title: deriveTitleFromFileName(audioFile.name) || 'My Audio',
          visibility: 'personal',
        });
        if (res?.track) {
          setSelectedTrack(res.track);
          setAudioSheetOpen(false);
          toast({ title: res.track.title });
          return;
        }
        throw new Error(res?.error?.message || res?.error || t('studio_ai.uploader.err_share_generic'));
      } catch (err) {
        toast({
          title: t('studio_ai.uploader.before_share_title'),
          description: err?.message || String(err),
          variant: 'destructive',
        });
      }
    },
    [t, toast]
  );

  const handleBakeBackground = useCallback(async () => {
    if (!file || !bgPreset || bgPreset === 'none' || bakingBg) return;
    setBakingBg(true);
    setBakingProgress(0.05);
    setSubmitError('');
    try {
      const bakedFile = await bakeMediaWithStudioBackground({
        file: sourceFile || file,
        kind: type === 'photo' ? 'photo' : 'video',
        bgPreset,
        customBgUrl,
        filterPreset,
        aspectRatio: isShortMode ? '9:16' : '16:9',
        onProgress: (p) => setBakingProgress(p),
      });
      if (!validateVideoFileSize(bakedFile) && type === 'video') {
        throw new Error(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
      }
      setFile(bakedFile);
      setPreview(URL.createObjectURL(bakedFile));
      setBgPreset('none');
      setFilterPreset('none');
      toast({ title: t('studio_ai.uploader.bg_baked_toast') });
    } catch (err) {
      setSubmitError(err?.message || t('studio_ai.uploader.err_bg_bake_failed'));
    } finally {
      setBakingBg(false);
      setBakingProgress(0);
    }
  }, [file, sourceFile, type, bgPreset, customBgUrl, filterPreset, isShortMode, bakingBg, validateVideoFileSize, maxVideoMb, t, toast]);

  const handleAddQuickOverlay = useCallback(
    (itemText, opts = {}) => {
      setTextOverlays((prev) => {
        if (prev.length >= 10) return prev;
        const id = newRequestId();
        const offsetStep = (prev.length % 4) * 0.08;
        const nextItem = {
          id,
          text: itemText,
          x: opts.x ?? 0.5,
          y: Math.min(0.86, (opts.y ?? 0.25) + offsetStep),
          size: opts.size ?? 0.06,
          color: opts.color || '#ffffff',
          bold: opts.bold !== false,
          bg: Boolean(opts.bg),
        };
        setSelectedOverlayId(id);
        return [...prev, nextItem];
      });
    },
    []
  );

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

  const computeEffectiveTrim = () => {
    const isTrimStartSet = type === 'video' && trimStart > 0.05;
    const isTrimEndSet =
      type === 'video' &&
      trimEnd != null &&
      videoDuration > 0 &&
      trimEnd < videoDuration - 0.05;
    const effectiveDuration =
      type === 'video' && videoDuration > 0
        ? Math.max(0.1, (isTrimEndSet ? trimEnd : videoDuration) - (isTrimStartSet ? trimStart : 0))
        : null;
    return { isTrimStartSet, isTrimEndSet, effectiveDuration };
  };

  async function acceptReceipt(result) {
    if (result.state !== 'committed') throw Error(t('studio_ai.uploader.err_pub_not_confirmed'));
    if (!draftActive.current) return;

    if (result.post_id && !publicationAdapter?.simulation) {
      const { isTrimStartSet, isTrimEndSet, effectiveDuration } = computeEffectiveTrim();
      const hasCreativeMeta =
        selectedTrack?.id ||
        (filterPreset && filterPreset !== 'none') ||
        textOverlays.length > 0 ||
        effectiveDuration != null ||
        isTrimStartSet ||
        isTrimEndSet;
      if (hasCreativeMeta) {
        await updateMomentCreativeMeta({
          postId: result.post_id,
          audioTrackId: selectedTrack?.id || null,
          filterPreset,
          textOverlays,
          durationSeconds: effectiveDuration,
          trimStartSec: isTrimStartSet ? trimStart : null,
          trimEndSec: isTrimEndSet ? trimEnd : null,
        }).catch(() => {});
      }
    }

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
        ? t('studio_ai.uploader.receipt_simulated')
        : t('studio_ai.uploader.receipt_confirmed')
    );
    setSubmitError('');
    onPostCreated?.({ postId: result.post_id, contentKind: effectiveContentKind, type });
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
        setReceiptStatus(t('studio_ai.uploader.receipt_not_confirmed'));
      }
    } catch {
      if (draftActive.current) {
        setReceiptStatus('');
        setSubmitError(t('studio_ai.uploader.err_confirm_failed'));
      }
    } finally {
      submitting.current = false;
      if (draftActive.current) setUploading(false);
    }
  }

  const handleSubmit = async () => {
    if (momentLayout && editorState?.composition?.sound) {
      setSubmitError(t('studio_ai.uploader.err_prepare_music_video'));
      return;
    }
    if (draftMode && attempt.current) {
      setSubmitError(t('studio_ai.uploader.err_confirmation_pending'));
      return;
    }
    if (published.current) {
      setSubmitError(t('studio_ai.uploader.err_already_sent'));
      return;
    }
    if (localReview) {
      setSubmitError(t('studio_ai.uploader.err_local_review_disabled'));
      return;
    }
    if (draftMode && (!localDraftSaved || draftTransition)) return;
    if (receiptMode && type !== 'video') {
      setSubmitError(t('studio_ai.uploader.err_video_only_studio'));
      return;
    }
    if (type === 'video' && !validateVideoFileSize(file)) {
      setSubmitError(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
      return;
    }
    const { isTrimStartSet, isTrimEndSet, effectiveDuration } = computeEffectiveTrim();
    if (type === 'video' && effectiveDuration != null && effectiveDuration > maxDurationSec + 2) {
      setSubmitError(t('studio_ai.uploader.err_video_too_long', { minutes: maxDurationMin }));
      return;
    }
    if (tagDraft.trim()) {
      setTagError(t('studio_ai.uploader.err_add_or_clear_hashtags'));
      return;
    }
    if (!requireQuality()) return;
    if (!targetUserId) {
      setSubmitError(t('studio_ai.uploader.err_session_loading'));
      return;
    }
    if ((type !== 'text' && !file) || (type === 'text' && !caption.trim()) || submitting.current) return;

    submitting.current = true;
    setSubmitError('');
    setUploading(true);
    setUploadProgress(10);

    try {
      // Automatically bake Virtual Background (AI Person Segmentation) for photos & videos if selected
      let uploadFile = file;
      let activeFilterForRpc = filterPreset;
      if ((type === 'photo' || type === 'video') && uploadFile && bgPreset && bgPreset !== 'none') {
        uploadFile = await bakeMediaWithStudioBackground({
          file: uploadFile,
          kind: type === 'photo' ? 'photo' : 'video',
          bgPreset,
          customBgUrl,
          filterPreset,
          aspectRatio: isShortMode ? '9:16' : '16:9',
          onProgress: (p) => setUploadProgress(Math.round(5 + p * 35)),
        });
        activeFilterForRpc = 'none';
      }

      if (draftMode) {
        await onLocalDraftChange({
          type,
          file: uploadFile,
          sourceFile,
          caption,
          tagDraft,
          visibility,
          editorState,
          publishAttempt: attempt.current,
        });
      }
      if (!draftActive.current) throw Error(t('studio_ai.uploader.err_draft_closed'));

      let mediaUrl = null;
      let thumbnailUrl = null;
      let poster = type === 'video' && coverBlob ? coverBlob : null;
      if (!poster && type === 'video' && visibility === 'public') {
        try {
          poster = await generateVideoPoster(uploadFile);
        } catch {
          throw Object.assign(
            new Error(t('studio_ai.uploader.err_poster_prepare')),
            { studioPosterError: true }
          );
        }
      }

      if (type !== 'text') {
        const resolvedMime =
          resolveMimeType(uploadFile) ||
          String(uploadFile.type || '').split(';')[0].trim().toLowerCase();
        const mappedExt = extensionForMime(resolvedMime);
        const safeExt =
          mappedExt !== 'bin'
            ? mappedExt
            : /\.([a-z0-9]{1,8})$/i.exec(uploadFile.name || '')?.[1]?.toLowerCase() ||
              (type === 'video' ? 'webm' : 'jpg');
        const uploadOwnerId = user?.id;
        const fileName = `${uploadOwnerId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

        if (uploadFile.size > 5 * 1024 * 1024 && import.meta.env.VITE_SUPABASE_URL) {
          try {
            const uploaded = await uploadToPostBucket({
              blob: uploadFile,
              path: fileName,
              contentType: resolvedMime || uploadFile.type || 'application/octet-stream',
              onProgress: (ratio) => setUploadProgress(Math.round(10 + ratio * 65)),
            });
            mediaUrl = uploaded.publicUrl;
          } catch {
            const { error: fallbackErr } = await supabase.storage
              .from('posts')
              .upload(fileName, uploadFile, { upsert: false });
            if (fallbackErr) throw fallbackErr;
            mediaUrl = supabase.storage.from('posts').getPublicUrl(fileName).data.publicUrl;
          }
        } else {
          const { error: uploadError } = await supabase.storage
            .from('posts')
            .upload(fileName, uploadFile, { upsert: false });
          if (uploadError) throw uploadError;
          setUploadProgress(65);
          const { data: urlData } = supabase.storage.from('posts').getPublicUrl(fileName);
          mediaUrl = urlData.publicUrl;
        }

        if (poster) {
          const posterName = `${uploadOwnerId}/posters/${crypto.randomUUID()}.jpg`;
          const { error: posterError } = await supabase.storage
            .from('posts')
            .upload(posterName, poster, { contentType: 'image/jpeg', upsert: false });
          if (posterError) {
            throw new Error(t('studio_ai.uploader.err_poster_upload'));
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

      if (draftMode && !draftActive.current) throw Error(t('studio_ai.uploader.err_draft_closed'));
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
          file: uploadFile,
          sourceFile,
          caption,
          tagDraft,
          visibility,
          editorState,
          publishAttempt: attempt.current,
        });
        if (!draftActive.current) throw Error(t('studio_ai.uploader.err_draft_closed'));
      }

      if (receiptMode) {
        await acceptReceipt(await publicationAdapter.publish(attempt.current));
        return;
      }

      let createdPostId = null;

      if (isAdminOperation) {
        const { data: result, error } = await supabase.rpc('admin_create_user_post', {
          p_user_id: targetUserId,
          p_type: type,
          p_caption: postData.caption,
          p_media_url: mediaUrl,
          p_thumbnail_url: thumbnailUrl,
          p_visibility: visibility,
          p_is_public: postData.is_public,
          p_content_kind: effectiveContentKind,
          p_duration_seconds: effectiveDuration,
          p_audio_track_id: selectedTrack?.id || null,
          p_audio_volume: audioVolume,
          p_original_audio: mixOriginal,
          p_filter_preset: activeFilterForRpc,
          p_text_overlays: textOverlays,
          p_trim_start_sec: isTrimStartSet ? trimStart : null,
          p_trim_end_sec: isTrimEndSet ? trimEnd : null,
          p_hashtags: extractHashtags(caption),
        });
        if (error) throw error;
        if (!result?.success) throw new Error(t('studio_ai.uploader.err_admin_create_failed'));
        createdPostId = result?.post_id ?? null;

        toast({
          title: t('studio_ai.uploader.toast_admin_created'),
          className: 'bg-green-50 border-green-200 text-green-800',
        });
      } else {
        if (!requestIdRef.current) requestIdRef.current = newRequestId();
        const createRes = await createPost({
          type,
          contentKind: effectiveContentKind,
          caption: caption.trim(),
          mediaUrl,
          thumbnailUrl,
          visibility,
          durationSeconds: effectiveDuration,
          audioTrackId: selectedTrack?.id || null,
          audioVolume,
          originalAudio: mixOriginal,
          hashtags: extractHashtags(caption),
          language: resolveLanguageCode(i18n.language),
          countryCode,
          filterPreset: activeFilterForRpc,
          textOverlays,
          trimStartSec: isTrimStartSet ? trimStart : null,
          trimEndSec: isTrimEndSet ? trimEnd : null,
          requestId: requestIdRef.current,
        });

        if (!createRes.success) {
          throw new Error(createRes.error || t('studio_ai.uploader.err_publish_failed'));
        }
        createdPostId = createRes.postId;

        const toastKey =
          effectiveContentKind === 'story'
            ? 'studio_ai.uploader.toast_story_shared'
            : effectiveContentKind === 'moment'
              ? 'studio_ai.uploader.toast_moment_shared'
              : 'studio_ai.uploader.toast_post_shared';

        toast({
          title: t(toastKey),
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

      if (onPostCreated) {
        onPostCreated({ postId: createdPostId, contentKind: effectiveContentKind, type });
      }
    } catch (err) {
      console.error('[POST_ERROR]', err);
      const message = attempt.current
        ? t('studio_ai.uploader.err_confirmation_pending')
        : published.current
          ? t('studio_ai.uploader.err_draft_clear_failed')
          : err.studioPosterError
            ? err.message
            : qualityError(err, t('studio_ai.uploader.err_share_generic'));
      setSubmitError(message);
      toast({ title: t('studio_ai.uploader.before_share_title'), description: message, variant: 'destructive' });
    } finally {
      submitting.current = false;
      setUploading(false);
      setUploadProgress(0);
    }
  };

  if (qualityStatus?.enabled && !qualityStatus.complete) {
    return (
      <section className="space-y-3 rounded-2xl border border-rose-100 bg-rose-50 p-5" dir={isRtl ? 'rtl' : 'ltr'}>
        <h2 className="font-semibold text-slate-900">{t('studio_ai.uploader.before_share_title')}</h2>
        <p className="text-sm text-slate-600">{t('studio_ai.uploader.before_share_desc')}</p>
        <button
          type="button"
          onClick={requireQuality}
          className="min-h-12 rounded-xl bg-rose-600 px-5 text-white"
        >
          {t('studio_ai.uploader.complete_profile_btn')}
        </button>
      </section>
    );
  }

  const hasActiveEnhancements = Boolean(
    selectedTrack ||
      (filterPreset && filterPreset !== 'none') ||
      (bgPreset && bgPreset !== 'none') ||
      textOverlays.some((o) => o.text.trim()) ||
      trimStart > 0.05 ||
      (trimEnd != null && videoDuration > 0 && trimEnd < videoDuration - 0.05) ||
      coverBlob
  );
  const showInteractiveStudioPreview = enhanceOpen || hasActiveEnhancements;
  const captionLimit = draftMode ? 500 : MAX_CAPTION_LENGTH;

  const showTypeToggle =
    !momentLayout || effectiveContentKind === 'story' || type !== 'video';

  return (
    <>
    <form
      aria-label={t('studio_ai.uploader.form_aria')}
      dir={isRtl ? 'rtl' : 'ltr'}
      onSubmit={(event) => {
        event.preventDefault();
        return handleSubmit();
      }}
      className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
    >
      <fieldset disabled={uploading || draftTransition || attemptBlocked || bakingBg} className="min-w-0">
        {/* Type Toggle */}
        {showTypeToggle && (
          <div className="mb-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={receiptMode}
              aria-pressed={type === 'photo'}
              onClick={() => {
                setType('photo');
                setCameraStudioOpen(false);
                handleRemoveFile();
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition',
                type === 'photo'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              <Image className="h-4 w-4" />
              {t('studio_ai.uploader.type_photo')}
            </button>
            <button
              type="button"
              aria-pressed={type === 'video'}
              onClick={() => {
                setType('video');
                handleRemoveFile();
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition',
                type === 'video'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              <Video className="h-4 w-4" />
              {t('studio_ai.uploader.type_video')}
            </button>
            {effectiveContentKind !== 'story' && (
              <button
                type="button"
                disabled={receiptMode}
                aria-pressed={type === 'text'}
                onClick={() => {
                  setType('text');
                  setCameraStudioOpen(false);
                  handleRemoveFile();
                }}
                className={cn(
                  'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition',
                  type === 'text'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                )}
              >
                <span className="text-base" aria-hidden="true">✍️</span>
                {t('studio_ai.uploader.type_text')}
              </button>
            )}
          </div>
        )}

        {/* Custom Recorder Slot (used by AccountStudioDraft / MomentCaptureEntry) */}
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
              if (!validateVideoFileSize(next)) {
                throw Error(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
              }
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
              setEnhanceOpen(true);
              setEditorState(value);
              setFile(next);
              setSourceFile(next);
              setPreview(URL.createObjectURL(next));
            },
          })}

        {type === 'video' && !(draftMode && renderRecorder && !preview) && !isShortMode && (
          <p className="mb-2.5 text-xs text-gray-500">
            {t('studio_ai.uploader.video_limit_long', { maxMb: maxVideoMb, minutes: maxDurationMin })}
          </p>
        )}

        {/* Hidden file input always mounted when renderRecorder owns UI so externalTriggerUploadRef works */}
        {type === 'video' && !preview && Boolean(draftMode && renderRecorder) && (
          <input
            ref={fileInputRef}
            aria-label={t('studio_ai.uploader.upload_video_aria')}
            type="file"
            disabled={draftMode && !localDraftSaved}
            accept={effectiveContentKind === 'story' ? 'video/*,image/*' : 'video/*'}
            onChange={handleFileSelect}
            className="hidden"
          />
        )}

        {/* Standard Video Source Area: Live Camera Studio + Device Upload + AI Video Studio */}
        {type !== 'text' && !preview && !(draftMode && renderRecorder && type === 'video') && (
          type === 'video' ? (
            <div className="famo-studio-modern space-y-3">
              {!cameraStudioOpen && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={draftMode && !localDraftSaved}
                    onClick={() => setCameraStudioOpen(true)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-purple-100 py-3 px-3 text-sm font-semibold text-purple-800 transition hover:bg-purple-200"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>{t('studio_ai.uploader.record_video_btn')}</span>
                  </button>

                  <label className="cursor-pointer">
                    <input
                      ref={fileInputRef}
                      aria-label={t('studio_ai.uploader.upload_video_aria')}
                      type="file"
                      disabled={draftMode && !localDraftSaved}
                      accept="video/*"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <span className="flex h-full items-center justify-center gap-2 rounded-xl bg-gray-100 py-3 px-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-200">
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{t('studio_ai.uploader.upload_video_btn')}</span>
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={draftMode && !localDraftSaved}
                    onClick={() => setAiModalOpen(true)}
                    className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 py-2.5 px-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('studio_ai.uploader.generate_ai_video_btn')}</span>
                    <VipDiamondAiBadge compact />
                  </button>
                </div>
              )}

              {/* Native fallback capture input if browser lacks getUserMedia */}
              <input
                type="file"
                accept="video/*"
                capture="environment"
                ref={recordInputRef}
                aria-label={t('studio_ai.uploader.record_video_aria')}
                onChange={handleFileSelect}
                className="hidden"
              />

              {cameraStudioOpen && (
                <div className="pt-1">
                  <MusicRecorder
                    editorState={editorState}
                    draftSaved={localDraftSaved}
                    onRecorded={handleCameraRecorded}
                    onCancel={() => setCameraStudioOpen(false)}
                    reviewTools={false}
                    mixOnDevice
                    autoOpenCamera
                    compact={isShortMode}
                    lockAspectRatio={isShortMode}
                    maxDurationSec={maxDurationSec}
                    maxSizeBytes={draftMode ? RECORDING_STOP_BYTES : MAX_STANDARD_VIDEO_BYTES - 4 * 1024 * 1024}
                    defaultAspectRatio={isShortMode ? '9:16' : '16:9'}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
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
                  <p className="text-sm font-medium text-gray-600">{t('studio_ai.uploader.upload_photo_btn')}</p>
                  <p className="mt-1 text-xs text-gray-400">{t('studio_ai.uploader.upload_photo_hint')}</p>
                </div>
              </label>
            </div>
          )
        )}

        {/* COMPACT SIDE-BY-SIDE MOMENT / STORY STUDIO DOCK (No Up/Down Scrolling Needed) */}
        {isShortMode && (type === 'photo' || type === 'video') && preview ? (
          <div
            ref={momentPreviewRef}
            tabIndex={momentLayout ? -1 : undefined}
            aria-label={momentLayout ? t('studio_ai.uploader.saved_preview_aria') : undefined}
            className="famo-studio-modern mb-2.5 space-y-2"
          >
            <div className="flex items-stretch gap-2.5">
              {/* Strict 9:16 Mobile Screen Preview */}
              <div className="relative w-[138px] shrink-0 overflow-hidden rounded-2xl bg-black sm:w-[180px]">
                <StudioPreview
                  kind={type === 'video' ? 'video' : 'image'}
                  mediaUrl={preview}
                  videoRef={studioVideoRef}
                  filterPreset={filterPreset}
                  bgPreset={bgPreset}
                  customBgUrl={customBgUrl}
                  aspectClass="aspect-[9/16] w-full"
                  fit="cover"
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
                <span className="pointer-events-none absolute start-2 top-2 z-10 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                  9:16
                </span>
                <button
                  type="button"
                  aria-label={t('studio_ai.uploader.remove_media_aria')}
                  onClick={handleRemoveFile}
                  className="absolute end-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Right/End Column: Settings Buttons Directly Next to Video + Compact Caption */}
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (enhanceOpen && enhanceTab === 'filters') {
                        setEnhanceOpen(false);
                      } else {
                        setEnhanceTab('filters');
                        setEnhanceOpen(true);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'filters'
                        ? 'border-purple-600 bg-purple-600 text-white'
                        : filterPreset !== 'none'
                          ? 'border-purple-300 bg-purple-50 text-purple-800'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.tab_filters')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (enhanceOpen && enhanceTab === 'bg') {
                        setEnhanceOpen(false);
                      } else {
                        setEnhanceTab('bg');
                        setEnhanceOpen(true);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'bg'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : bgPreset !== 'none'
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.tab_backgrounds')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAudioSheetOpen(true)}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                      selectedTrack
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {selectedTrack
                        ? preferArMeta && selectedTrack.title_ar
                          ? selectedTrack.title_ar
                          : selectedTrack.title
                        : t('studio_ai.uploader.tab_music')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (enhanceOpen && enhanceTab === 'text') {
                        setEnhanceOpen(false);
                      } else {
                        setEnhanceTab('text');
                        setEnhanceOpen(true);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'text'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : textOverlays.length > 0
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                    )}
                  >
                    <Type className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.tab_overlays')}</span>
                  </button>

                  {type === 'video' && videoDuration > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (enhanceOpen && enhanceTab === 'trim') {
                            setEnhanceOpen(false);
                          } else {
                            setEnhanceTab('trim');
                            setEnhanceOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                          enhanceOpen && enhanceTab === 'trim'
                            ? 'border-gray-900 bg-gray-900 text-white'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                        )}
                      >
                        <Scissors className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('studio_ai.uploader.tab_trim')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (enhanceOpen && enhanceTab === 'cover') {
                            setEnhanceOpen(false);
                          } else {
                            setEnhanceTab('cover');
                            setEnhanceOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition',
                          enhanceOpen && enhanceTab === 'cover'
                            ? 'border-gray-900 bg-gray-900 text-white'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                        )}
                      >
                        <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('studio_ai.uploader.tab_cover')}</span>
                      </button>
                    </>
                  )}
                </div>

                {selectedTrack && (
                  <div className="flex items-center justify-between gap-1 rounded-lg border border-rose-100 bg-rose-50/70 px-2 py-1 text-[11px] text-rose-900">
                    <span className="truncate font-medium">
                      🎵 {preferArMeta && selectedTrack.title_ar ? selectedTrack.title_ar : selectedTrack.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTrack(null)}
                      className="shrink-0 text-rose-500 hover:text-rose-700"
                      aria-label={t('studio_ai.uploader.remove_music_aria')}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {/* Compact Caption Input Right Next to Preview */}
                <div className="space-y-1">
                  <textarea
                    id={draftMode ? 'local-post-caption' : undefined}
                    aria-label={t('studio_ai.uploader.caption_aria')}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder={
                      draftMode
                        ? t('studio_ai.uploader.caption_placeholder_draft')
                        : t('studio_ai.uploader.caption_placeholder')
                    }
                    maxLength={captionLimit}
                    rows={2}
                    dir="auto"
                    className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      id="post-hashtags"
                      value={tagDraft}
                      onChange={(e) => {
                        setTagDraft(e.target.value);
                        setTagError('');
                      }}
                      placeholder="#hashtags"
                      maxLength={200}
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px]"
                    />
                    {tagDraft.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            setCaption(addHashtags(caption, tagDraft));
                            setTagDraft('');
                            setTagError('');
                          } catch (e) {
                            setTagError(e.message);
                          }
                        }}
                        className="shrink-0 rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white"
                      >
                        +
                      </button>
                    )}
                  </div>
                  {tagError && <p role="alert" className="text-[11px] text-red-600">{tagError}</p>}
                </div>
              </div>
            </div>

            {/* Compact Docked Active Tool Panel Right Below Preview */}
            {enhanceOpen && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2">
                {enhanceTab === 'filters' && (
                  <FilterPicker compact value={filterPreset} onChange={setFilterPreset} />
                )}

                {enhanceTab === 'bg' && (
                  <div className="space-y-1.5">
                    <VirtualBackgroundPicker
                      compact
                      value={bgPreset}
                      onChange={setBgPreset}
                      customBgUrl={customBgUrl}
                      onCustomBgChange={handleCustomBgChange}
                      canBake={type === 'video'}
                      onBakeToVideo={handleBakeBackground}
                      baking={bakingBg}
                    />
                    {bakingBg && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                          <div
                            className="h-full bg-indigo-600 transition-all"
                            style={{ width: `${Math.round(bakingProgress * 100)}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-indigo-700">
                          {t('studio_ai.uploader.baking_progress', { percent: Math.round(bakingProgress * 100) })}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {enhanceTab === 'text' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {QUICK_EMOJI_STICKERS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleAddQuickOverlay(emoji, { size: 0.11, bg: false })}
                          className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 text-sm hover:bg-indigo-50"
                          aria-label={`${t('studio_ai.uploader.add_sticker_aria')} ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          handleAddQuickOverlay(t('studio_ai.uploader.badge_mood_default'), {
                            size: 0.055,
                            color: '#fbbf24',
                            bg: true,
                            y: 0.18,
                          })
                        }
                        className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      >
                        {t('studio_ai.uploader.badge_mood_btn')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAddQuickOverlay(t('studio_ai.uploader.badge_location_default'), {
                            size: 0.05,
                            color: '#34d399',
                            bg: true,
                            y: 0.78,
                          })
                        }
                        className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                      >
                        {t('studio_ai.uploader.badge_location_btn')}
                      </button>
                    </div>
                    <TextOverlayEditor
                      overlays={textOverlays}
                      selectedId={selectedOverlayId}
                      onSelect={setSelectedOverlayId}
                      onChange={setTextOverlays}
                    />
                  </div>
                )}

                {enhanceTab === 'trim' && type === 'video' && videoDuration > 0 && (
                  <div className="space-y-1.5">
                    {videoDuration > maxDurationSec && (
                      <p className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                        {t('studio_ai.uploader.auto_trimmed_notice', { minutes: maxDurationMin })}
                      </p>
                    )}
                    <StudioTimeline
                      duration={videoDuration}
                      start={trimStart}
                      end={trimEnd ?? videoDuration}
                      onChange={(s, e) => {
                        setTrimStart(s);
                        setTrimEnd(Math.min(e, s + maxDurationSec));
                      }}
                      onScrub={(sec) => {
                        if (studioVideoRef.current) studioVideoRef.current.currentTime = sec;
                      }}
                      isRtl={isRtl}
                    />
                  </div>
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
          </div>
        ) : (
          <>
            {/* Standard Media Preview + Live AI Virtual Background Compositing */}
            {type !== 'text' && preview && (
              <div
                ref={momentPreviewRef}
                tabIndex={momentLayout ? -1 : undefined}
                aria-label={momentLayout ? t('studio_ai.uploader.saved_preview_aria') : undefined}
                className={cn(
                  'relative mb-3 overflow-hidden rounded-2xl transition-all',
                  momentLayout && 'moment-preview'
                )}
              >
                <div className="relative z-[1]">
                  {showInteractiveStudioPreview ? (
                    <StudioPreview
                      kind={type === 'video' ? 'video' : 'image'}
                      mediaUrl={preview}
                      videoRef={studioVideoRef}
                      filterPreset={filterPreset}
                      bgPreset={bgPreset}
                      customBgUrl={customBgUrl}
                      aspectClass={isShortMode ? 'aspect-[9/16] max-w-[320px]' : 'aspect-video max-w-[560px]'}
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
                    <img src={preview} alt={t('studio_ai.uploader.media_preview_alt')} className="max-h-72 w-full object-cover" />
                  ) : (
                    <video
                      src={preview}
                      className={momentLayout ? 'w-full object-contain' : 'max-h-72 w-full object-cover'}
                      controls
                      playsInline
                    />
                  )}
                </div>

                <button
                  type="button"
                  aria-label={t('studio_ai.uploader.remove_media_aria')}
                  onClick={handleRemoveFile}
                  className="absolute end-2.5 top-2.5 z-10 rounded-full bg-black/65 p-1.5 text-white hover:bg-black/85"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Pro Visual Editor Toolbar — Standard Post Mode */}
            {(type === 'photo' || type === 'video') && preview && (
              <div className="mb-3 rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50/60 via-white to-indigo-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setEnhanceOpen((v) => !v)}
                    aria-expanded={enhanceOpen}
                    className="inline-flex items-center gap-2 text-start text-xs font-bold text-gray-800 hover:text-rose-600 focus-visible:outline-none"
                  >
                    <Sparkles className="h-4 w-4 text-rose-500" aria-hidden="true" />
                    <span>{t('studio_ai.uploader.pro_editor_title')}</span>
                    <ChevronDown
                      className={cn('h-4 w-4 text-gray-500 transition-transform', enhanceOpen && 'rotate-180')}
                      aria-hidden="true"
                    />
                  </button>

                  {!enhanceOpen && (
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
                          ? preferArMeta && selectedTrack.title_ar
                            ? selectedTrack.title_ar
                            : selectedTrack.title
                          : t('studio_ai.uploader.choose_music_btn')}
                      </span>
                    </button>
                  )}
                </div>

                {selectedTrack && !enhanceOpen && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-white/80 px-2.5 py-1.5 text-xs text-gray-700">
                    <span className="truncate font-medium">
                      🎵 {preferArMeta && selectedTrack.title_ar ? selectedTrack.title_ar : selectedTrack.title} ·{' '}
                      {licenseLabel(selectedTrack.license_type)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTrack(null)}
                      className="text-gray-400 hover:text-rose-600"
                      aria-label={t('studio_ai.uploader.remove_music_aria')}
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
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio_ai.uploader.tab_filters')}
                        {filterPreset !== 'none' ? ' •' : ''}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEnhanceTab('bg')}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          enhanceTab === 'bg'
                            ? 'bg-gray-900 text-white'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio_ai.uploader.tab_backgrounds')}
                        {bgPreset !== 'none' ? ' •' : ''}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEnhanceTab('text')}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          enhanceTab === 'text'
                            ? 'bg-gray-900 text-white'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <Type className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio_ai.uploader.tab_overlays')}
                        {textOverlays.length > 0 ? ` (${textOverlays.length})` : ''}
                      </button>

                      <button
                        type="button"
                        onClick={() => setAudioSheetOpen(true)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          selectedTrack
                            ? 'bg-rose-600 text-white'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        )}
                      >
                        <Music className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio_ai.uploader.tab_music')}
                        {selectedTrack ? ' •' : ''}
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
                                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                            )}
                          >
                            <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('studio_ai.uploader.tab_trim')}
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
                                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                            )}
                          >
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('studio_ai.uploader.tab_cover')}
                          </button>
                        </>
                      )}
                    </div>

                    {enhanceTab === 'filters' && (
                      <FilterPicker value={filterPreset} onChange={setFilterPreset} />
                    )}

                    {enhanceTab === 'bg' && (
                      <div className="space-y-2">
                        <VirtualBackgroundPicker
                          value={bgPreset}
                          onChange={setBgPreset}
                          customBgUrl={customBgUrl}
                          onCustomBgChange={handleCustomBgChange}
                          canBake={type === 'video'}
                          onBakeToVideo={handleBakeBackground}
                          baking={bakingBg}
                        />
                        {bakingBg && (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                              <div
                                className="h-full bg-indigo-600 transition-all"
                                style={{ width: `${Math.round(bakingProgress * 100)}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-indigo-700">
                              {t('studio_ai.uploader.baking_progress', { percent: Math.round(bakingProgress * 100) })}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {enhanceTab === 'text' && (
                      <div className="space-y-3">
                        <div className="rounded-xl border border-indigo-100 bg-white/90 p-2.5">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
                            <Sticker className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                            <span>{t('studio_ai.uploader.quick_stickers_label')}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_EMOJI_STICKERS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleAddQuickOverlay(emoji, { size: 0.11, bg: false })}
                                className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-base transition hover:scale-105 hover:bg-indigo-50"
                                aria-label={`${t('studio_ai.uploader.add_sticker_aria')} ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                handleAddQuickOverlay(t('studio_ai.uploader.badge_mood_default'), {
                                  size: 0.055,
                                  color: '#fbbf24',
                                  bg: true,
                                  y: 0.18,
                                })
                              }
                              className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                            >
                              {t('studio_ai.uploader.badge_mood_btn')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddQuickOverlay(t('studio_ai.uploader.badge_poll_default'), {
                                  size: 0.05,
                                  color: '#38bdf8',
                                  bg: true,
                                  y: 0.28,
                                })
                              }
                              className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 transition hover:bg-sky-100"
                            >
                              {t('studio_ai.uploader.badge_poll_btn')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddQuickOverlay(t('studio_ai.uploader.badge_location_default'), {
                                  size: 0.05,
                                  color: '#34d399',
                                  bg: true,
                                  y: 0.78,
                                })
                              }
                              className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              {t('studio_ai.uploader.badge_location_btn')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddQuickOverlay(t('studio_ai.uploader.badge_banner_default'), {
                                  size: 0.058,
                                  color: '#ffffff',
                                  bg: true,
                                  y: 0.84,
                                })
                              }
                              className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-800 transition hover:bg-purple-100"
                            >
                              {t('studio_ai.uploader.badge_banner_btn')}
                            </button>
                          </div>
                        </div>

                        <TextOverlayEditor
                          overlays={textOverlays}
                          selectedId={selectedOverlayId}
                          onSelect={setSelectedOverlayId}
                          onChange={setTextOverlays}
                        />
                      </div>
                    )}

                    {enhanceTab === 'trim' && type === 'video' && videoDuration > 0 && (
                      <div className="space-y-2">
                        {videoDuration > maxDurationSec && (
                          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                            {t('studio_ai.uploader.auto_trimmed_notice', { minutes: maxDurationMin })}
                          </p>
                        )}
                        <StudioTimeline
                          duration={videoDuration}
                          start={trimStart}
                          end={trimEnd ?? videoDuration}
                          onChange={(s, e) => {
                            setTrimStart(s);
                            setTrimEnd(Math.min(e, s + maxDurationSec));
                          }}
                          onScrub={(sec) => {
                            if (studioVideoRef.current) studioVideoRef.current.currentTime = sec;
                          }}
                          isRtl={isRtl}
                        />
                      </div>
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
              </div>
            )}
          </>
        )}

        {/* Custom Media Editor Slot (e.g. RecordedVideoResult or optional DeviceCompositionEditor) */}
        {type === 'video' &&
          sourceFile &&
          renderMediaEditor?.({
            sourceFile,
            onCommit: async (next, value) => {
              if (!draftMode || !draftActive.current || attempt.current) {
                throw Error(t('studio_ai.uploader.err_draft_not_editable'));
              }
              if (!validateVideoFileSize(next)) {
                throw Error(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
              }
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
                  if (!onLocalDraftChange || !draftActive.current) {
                    throw Error(t('studio_ai.uploader.err_draft_save_unavailable'));
                  }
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
              if (!validateVideoFileSize(nextFile)) {
                setSubmitError(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
                return;
              }
              setFile(nextFile);
              setPreview(URL.createObjectURL(nextFile));
            },
          })}

        {draftMode && type === 'video' && file && file !== sourceFile && preview && (
          <a href={preview} download="famo-local-mixed.mp4" className="inline-block text-xs font-medium text-indigo-600 underline">
            {t('studio_ai.uploader.download_exported_link')}
          </a>
        )}

        {/* Standalone Caption & Hashtags (shown when NOT in compact short-mode preview dock) */}
        {!(isShortMode && (type === 'photo' || type === 'video') && preview) && (
          <>
            {draftMode && !momentLayout && (
              <label htmlFor="local-post-caption" className="mt-2 block text-sm font-medium text-gray-700">
                {t('studio_ai.uploader.caption_label')}{' '}
                <small id="local-caption-help" className="block text-xs font-normal text-gray-500">
                  {t('studio_ai.uploader.caption_help')}
                </small>
              </label>
            )}
            <textarea
              id={draftMode ? 'local-post-caption' : undefined}
              aria-describedby={draftMode && !momentLayout ? 'local-caption-help' : undefined}
              aria-label={t('studio_ai.uploader.caption_aria')}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={
                draftMode
                  ? t('studio_ai.uploader.caption_placeholder_draft')
                  : t('studio_ai.uploader.caption_placeholder')
              }
              maxLength={captionLimit}
              rows={2}
              dir="auto"
              className="mt-2 w-full resize-none rounded-xl bg-gray-50 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-300"
            />
            <p className="text-end text-[11px] text-gray-400">
              {caption.length}/{captionLimit}
            </p>

            <TagsContainer className="mb-2 mt-2">
              {momentLayout && <summary className="cursor-pointer text-xs font-semibold text-gray-600">{t('studio_ai.uploader.hashtags_optional_summary')}</summary>}
              <label className="text-sm font-medium" htmlFor="post-hashtags">
                {t('studio_ai.uploader.hashtags_label')}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="post-hashtags"
                  value={tagDraft}
                  onChange={(e) => {
                    setTagDraft(e.target.value);
                    setTagError('');
                  }}
                  placeholder={t('studio_ai.uploader.hashtags_placeholder')}
                  maxLength={500}
                  className="min-w-0 flex-1 rounded-xl border bg-transparent p-2 text-sm"
                />
                <button
                  type="button"
                  disabled={!tagDraft.trim()}
                  className="rounded-xl border px-3 text-xs font-semibold disabled:opacity-50"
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
                  {t('studio_ai.uploader.add_hashtags_btn')}
                </button>
              </div>
              <p className="mt-1 text-xs text-gray-500">{t('studio_ai.uploader.hashtags_hint')}</p>
              {tagError && <p role="alert" className="mt-1 text-xs text-red-600">{tagError}</p>}
            </TagsContainer>
          </>
        )}

        {/* Visibility */}
        <div className={momentLayout ? 'moment-privacy' : 'mt-3 flex flex-wrap gap-2'} aria-label={t('studio_ai.uploader.audience_aria')}>
          {[
            { key: 'public', label: t('studio_ai.uploader.vis_public') },
            { key: 'followers', label: t('studio_ai.uploader.vis_followers') },
            { key: 'friends', label: t('studio_ai.uploader.vis_friends') },
            { key: 'private', label: t('studio_ai.uploader.vis_private') },
          ].map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={visibility === v.key}
              onClick={() => setVisibility(v.key)}
              className={cn(
                'flex-1 rounded-xl py-2 px-2 text-xs font-medium transition',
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
        <p role="status" className="mt-3 text-xs text-amber-800">
          {t('studio_ai.uploader.attempt_blocked_status')}
        </p>
      )}
      {submitError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {submitError}
        </p>
      )}
      {receiptStatus && (
        <p role="status" className="studio-publication-result mt-2 text-sm font-medium text-emerald-700">
          {receiptStatus}
        </p>
      )}
      {receiptMode && recoverableAttempt(attempt.current, targetUserId) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={localReview || uploading}
            onClick={() => recoverPublication(false)}
            className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
          >
            {t('studio_ai.uploader.check_pub_btn')}
          </button>
          {receiptStatus === t('studio_ai.uploader.receipt_not_confirmed') && (
            <button
              type="button"
              disabled={localReview || uploading}
              onClick={() => recoverPublication(true)}
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              {t('studio_ai.uploader.retry_pub_btn')}
            </button>
          )}
        </div>
      )}
      {localReview && <p className="mt-2 text-xs text-gray-500">{t('studio_ai.uploader.local_review_notice')}</p>}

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
          bakingBg ||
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
            <Loader2 className="h-4 w-4 animate-spin" /> {t('studio_ai.uploader.uploading_btn')}
          </>
        ) : effectiveContentKind === 'story' ? (
          <>
            <span aria-hidden="true">✨</span> {t('studio_ai.uploader.publish_story_btn')}
          </>
        ) : effectiveContentKind === 'moment' ? (
          <>
            <span aria-hidden="true">🎬</span> {t('studio_ai.uploader.publish_moment_btn')}
          </>
        ) : draftMode ? (
          <>
            <span aria-hidden="true">🚀</span> {t('studio_ai.uploader.publish_post_btn')}
          </>
        ) : (
          t('studio_ai.uploader.share_post_btn')
        )}
      </button>
    </form>

    {/* Audio Picker & AI Video Studio Modals (outside <form> so nested actions never submit post form) */}
    <AudioPickerSheet
      open={audioSheetOpen}
      onOpenChange={setAudioSheetOpen}
      selectedTrack={selectedTrack}
      onSelect={setSelectedTrack}
      onSelectTrack={setSelectedTrack}
      onLocalFileSelect={handleLocalAudioImport}
      volume={audioVolume}
      onVolume={setAudioVolume}
      mixOriginal={mixOriginal}
      onMixOriginal={setMixOriginal}
      hasVideo={type === 'video'}
      isBusiness={isBusiness}
    />

    <AiVideoGeneratorModal
      open={aiModalOpen}
      onOpenChange={setAiModalOpen}
      defaultAspectRatio={isShortMode ? '9:16' : '16:9'}
      lockAspectRatio={isShortMode}
      bypassVipGate={isAdminOperation}
      initialPrompt={initialAiPrompt}
      onGenerated={handleAiVideoGenerated}
    />
    </>
  );
}

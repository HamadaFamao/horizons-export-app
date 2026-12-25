import { receiptAttempt, recoverableAttempt } from '@/lib/audioStudio/publicationReceipt.mjs';
import { RECORDING_STOP_BYTES, VIDEO_MAX_BYTES, videoSizeAllowed } from '@/lib/audioStudio/videoLimits.mjs';
import { addHashtags } from '@/lib/postText';
import {
  buildQuickSchedulePresets,
  parseScheduleDateTimeInput,
  toLocalDateTimeInputValue,
} from '@/lib/scheduledPostsUtils';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityGate } from '@/contexts/QualityGateContext';
import { qualityError } from '@/lib/qualityGate';
import { generateVideoPoster } from '@/lib/videoPoster';
import {
  MAX_CAPTION_LENGTH,
  MAX_STANDARD_VIDEO_BYTES,
  clearDraft,
  createPost,
  extractHashtags,
  getMaxVideoDurationSeconds,
  getMyPostCapabilities,
  licenseLabel,
  materializeLicensedTrackFile,
  newRequestId,
  resolveLanguageCode,
  updateMomentCreativeMeta,
  uploadToPostBucket,
} from '@/lib/studioService';
import { composeOnDevice, deviceCompositionSupported } from '@/lib/audioStudio/deviceComposition.mjs';
import { getPublishMergeBlockReason } from '@/lib/studioMergeGuard';
import { addComment, managePostSeries } from '@/lib/postsService';
import {
  extensionForMime,
  formatDuration,
  probeVideo,
  resolveMimeType,
} from '@/lib/mediaProcessing';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import FaceEffectsPicker from '@/components/studio/FaceEffectsPicker';
import CompositionLayoutPicker from '@/components/studio/CompositionLayoutPicker';
import StudioOverlaysPanel from '@/components/studio/StudioOverlaysPanel';
import VoiceoverRecorderPanel from '@/components/studio/VoiceoverRecorderPanel';
import StudioTimeline from '@/components/studio/StudioTimeline';
import CoverFramePicker from '@/components/studio/CoverFramePicker';
import StudioPreview from '@/components/studio/StudioPreview';
import VirtualBackgroundPicker from '@/components/studio/VirtualBackgroundPicker';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from '@/components/studio/AiVideoGeneratorModal';
import MusicRecorder from '@/components/studio/MusicRecorder';
import DeviceCompositionEditor from '@/components/studio/DeviceCompositionEditor';
import BusinessIdentitySelector from '@/components/business/BusinessIdentitySelector';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';
import { bakeMediaWithStudioBackground } from '@/lib/aiVideoRenderer';
import { DEFAULT_AR_EFFECTS, hasActiveArEffects } from '@/lib/faceArEngine';
import {
  DEFAULT_COMPOSITION_CONFIG,
  buildCommentReplyOverlay,
  buildSourcePostOverlay,
} from '@/lib/videoComposition';
import {
  deriveTitleFromFileName,
  uploadAndRegisterAudioTrack,
} from '@/lib/audioLibraryClient';
import { recordTemplateUsage } from '@/lib/studioTemplates';
import { isProArStudioEnabled } from '@/lib/proArEngine';

// Keep legacy 2D primitive AR hidden on uploaded files even when DeepAR Pro AR is enabled in the live camera studio.
const SHOW_LEGACY_2D_AR_UPLOADER = false;
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Film,
  Gauge,
  Image,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Mic,
  Music,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

const QUICK_EMOJI_STICKERS = ['🔥', '✨', '💬', '📍', '❤️', '🎬'];

const DEFINITE_PUBLISH_REJECTION_RE =
  /\b(rate_limited|posting_banned|invalid_business_page|caption_too_long|audio_track_not_allowed|audio_not_commercial|audio_not_available|profile_quality_required|studio_invalid_payload|studio_auth_required|account_unavailable|invalid_media_url|invalid_thumbnail_url|invalid_type|moment_requires_video|story_requires_media|invalid_visibility|invalid_duration|invalid_trim)\b/i;

function isDefinitePublishRejection(err) {
  const text = `${err?.message || ''} ${err?.details || ''}`;
  if (DEFINITE_PUBLISH_REJECTION_RE.test(text)) return true;
  return ['42501', '22023', '23514', 'P0002'].includes(String(err?.code || ''));
}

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
  sourceVideoPost = null,
  replyToComment = null,
  externalTriggerUploadRef = null,
  externalResetProjectRef = null,
  onProjectReset = null,
  onPendingStateChange = null,
  defaultBusinessPageId = null,
  initialAudioTrackId = null,
  initialTemplateId = null,
  lockBusinessPage = false,
  defaultScheduleEnabled = false,
  allowSchedule = true,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const preferArMeta = String(i18n.language || '').startsWith('ar');
  const draftMode = localReview || Boolean(onLocalDraftChange);
  const { requireQuality, status: qualityStatus } = useQualityGate();
  const { toast } = useToast();

  const [type, setType] = useState(draftMode ? localDraft?.type || initialType : initialType); // 'photo' | 'video' | 'text'
  const isExplicitShortProp = Boolean(
    momentLayout || contentKind === 'moment' || contentKind === 'story'
  );
  const [videoFormatPreset, setVideoFormatPreset] = useState('short_9_16'); // 'short_9_16' | 'square_1_1' | 'episode_16_9'
  const userPickedFormatRef = useRef(false);

  const effectiveContentKind =
    contentKind ||
    (momentLayout
      ? 'moment'
      : type === 'video' && videoFormatPreset === 'episode_16_9'
      ? 'long_video'
      : null);
  const isShortMode = effectiveContentKind === 'moment' || effectiveContentKind === 'story';
  const maxDurationSec = getMaxVideoDurationSeconds(effectiveContentKind);
  const maxDurationMin = Math.max(1, Math.round(maxDurationSec / 60));

  const receiptMode = Boolean(
    publicationAdapter && draftMode && !adminManagement && (!userId || userId === user?.id)
  );
  const maxVideoBytes = draftMode || receiptMode ? VIDEO_MAX_BYTES : MAX_STANDARD_VIDEO_BYTES;
  const maxVideoMb = Math.round(maxVideoBytes / (1024 * 1024));

  const [file, setFile] = useState(draftMode ? localDraft?.file || null : null);
  const [sourceFile, setSourceFile] = useState(draftMode ? localDraft?.sourceFile || null : null);
  const [preview, setPreview] = useState(() =>
    draftMode && localDraft?.file ? URL.createObjectURL(localDraft.file) : null
  );
  const [caption, setCaption] = useState(draftMode ? localDraft?.caption || initialCaption || '' : initialCaption || '');
  const [tagDraft, setTagDraft] = useState(draftMode ? localDraft?.tagDraft || '' : '');
  const [tagError, setTagError] = useState('');
  const [visibility, setVisibility] = useState(draftMode ? localDraft?.visibility || 'public' : 'public');
  const [scheduleEnabled, setScheduleEnabled] = useState(Boolean(defaultScheduleEnabled));
  const [scheduledLocalInput, setScheduledLocalInput] = useState(() =>
    toLocalDateTimeInputValue(Date.now() + 60 * 60 * 1000)
  );
  const scheduleValidation = scheduleEnabled
    ? parseScheduleDateTimeInput(scheduledLocalInput)
    : { valid: true, iso: null, ms: null, error: null };
  const [editorState, setEditorState] = useState(draftMode ? localDraft?.editorState || null : null);
  const [draftTransition, setDraftTransition] = useState(false);

  // Live Camera Studio, Slideshow Studio & AI Video Generator state
  const [cameraStudioOpen, setCameraStudioOpen] = useState(Boolean(defaultOpenCamera));
  const [slideshowStudioOpen, setSlideshowStudioOpen] = useState(false);
  const [slideshowBusy, setSlideshowBusy] = useState(false);
  const [mergingPhotoAudio, setMergingPhotoAudio] = useState(false);
  const [photoAudioMergeProgress, setPhotoAudioMergeProgress] = useState(0);
  const photoAudioAbortRef = useRef(null);
  const [aiModalOpen, setAiModalOpen] = useState(Boolean(defaultOpenAiModal));
  const { keyboardHeight, viewportHeight, isKeyboardOpen } = useVisualViewportKeyboard();

  // Pro Visual Editor Toolbar & Fullscreen Studio Editor state
  const [fullscreenEditorOpen, setFullscreenEditorOpen] = useState(false);
  const [fullscreenTool, setFullscreenTool] = useState('none');
  const [fullscreenFit, setFullscreenFit] = useState('cover'); // 'cover' (9:16 fill) | 'contain' (original aspect)
  const [voiceoverRecordedFlag, setVoiceoverRecordedFlag] = useState(false);
  const [enhanceOpen, setEnhanceOpen] = useState(Boolean(momentLayout || isShortMode));
  const [enhanceTab, setEnhanceTab] = useState('filters'); // 'ar' | 'filters' | 'bg' | 'text' | 'composition' | 'trim' | 'cover'
  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const [mixOriginal, setMixOriginal] = useState(true);
  const [filterPreset, setFilterPreset] = useState('none');
  const [bgPreset, setBgPreset] = useState('none');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [arEffects, setArEffects] = useState(DEFAULT_AR_EFFECTS);
  const [compositionConfig, setCompositionConfig] = useState(DEFAULT_COMPOSITION_CONFIG);
  const [replyStickerPos, setReplyStickerPos] = useState({
    x: 0.5,
    y: 0.22,
    scale: 0.72,
    bakedInVideo: false,
  });
  const bakedVisualsRef = useRef(false);
  const [bakingBg, setBakingBg] = useState(false);
  const [bakingProgress, setBakingProgress] = useState(0);
  const [textOverlays, setTextOverlays] = useState([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState(null);
  const [imageLayers, setImageLayers] = useState([]);
  const [selectedImageId, setSelectedImageId] = useState(null);
  const [customVideoOverlay, setCustomVideoOverlay] = useState(null);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [importedVideoStatus, setImportedVideoStatus] = useState({
    playing: false,
    currentTime: 0,
    duration: 0,
  });
  const sourceControlRef = useRef(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(null);
  const [coverTime, setCoverTime] = useState(0);
  const [coverBlob, setCoverBlob] = useState(null);
  const [customCoverPreviewUrl, setCustomCoverPreviewUrl] = useState('');
  const [episodeCoverScrubOpen, setEpisodeCoverScrubOpen] = useState(false);
  const customCoverInputRef = useRef(null);
  const [isBusiness, setIsBusiness] = useState(false);
  const [selectedBusinessPageId, setSelectedBusinessPageId] = useState(defaultBusinessPageId || null);
  const [countryCode, setCountryCode] = useState(null);
  const [appliedTemplateId, setAppliedTemplateId] = useState(initialTemplateId || null);

  const [seriesOpen, setSeriesOpen] = useState(false);
  const [mySeriesList, setMySeriesList] = useState([]);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesLoaded, setSeriesLoaded] = useState(false);
  const [selectedSeriesId, setSelectedSeriesId] = useState(() =>
    draftMode ? localDraft?.selectedSeriesId || '' : ''
  );
  const [selectedSeriesPosition, setSelectedSeriesPosition] = useState(() =>
    draftMode && localDraft?.selectedSeriesPosition ? String(localDraft.selectedSeriesPosition) : ''
  );
  const [newSeriesMode, setNewSeriesMode] = useState(false);
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesDesc, setNewSeriesDesc] = useState('');
  const [seriesMutating, setSeriesMutating] = useState(false);
  const pendingSeriesRef = useRef({ seriesId: '', position: '' });
  pendingSeriesRef.current = { seriesId: selectedSeriesId, position: selectedSeriesPosition };

  const canAttachSeries = Boolean(
    !adminManagement &&
      effectiveContentKind !== 'story' &&
      user?.id &&
      (!userId || String(userId) === String(user.id))
  );

  const loadMySeries = useCallback(async () => {
    if (!canAttachSeries) return;
    setSeriesLoading(true);
    try {
      const res = await managePostSeries('list_mine');
      if (res?.success && Array.isArray(res.series)) {
        setMySeriesList(res.series);
        setSeriesLoaded(true);
      }
    } finally {
      setSeriesLoading(false);
    }
  }, [canAttachSeries]);

  useEffect(() => {
    if (canAttachSeries && (seriesOpen || selectedSeriesId) && !seriesLoaded && !seriesLoading) {
      void loadMySeries();
    }
  }, [canAttachSeries, seriesOpen, selectedSeriesId, seriesLoaded, seriesLoading, loadMySeries]);

  const handleCreateSeries = useCallback(async () => {
    const title = String(newSeriesTitle || '').trim();
    if (title.length < 2 || seriesMutating) return;
    setSeriesMutating(true);
    try {
      const res = await managePostSeries('create', {
        title,
        description: String(newSeriesDesc || '').trim() || null,
        is_public: true,
      });
      if (res?.success && res.series?.id) {
        const created = {
          ...res.series,
          items_count: 0,
          items: [],
        };
        setMySeriesList((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
        setSelectedSeriesId(created.id);
        setSelectedSeriesPosition('');
        setNewSeriesTitle('');
        setNewSeriesDesc('');
        setNewSeriesMode(false);
        setSeriesLoaded(true);
      } else {
        toast({
          variant: 'destructive',
          title: t('feed_moments.series.create_failed', { defaultValue: 'Could not create series' }),
          description: res?.message || '',
        });
      }
    } finally {
      setSeriesMutating(false);
    }
  }, [newSeriesTitle, newSeriesDesc, seriesMutating, toast, t]);

  const handleReorderSeriesEpisode = useCallback(
    async (seriesId, items, index, delta) => {
      const nextIdx = index + delta;
      if (seriesMutating || !seriesId || !Array.isArray(items) || nextIdx < 0 || nextIdx >= items.length) {
        return;
      }
      const nextItems = [...items];
      const [moved] = nextItems.splice(index, 1);
      nextItems.splice(nextIdx, 0, moved);
      const normalizedItems = nextItems.map((it, posIdx) => ({ ...it, position: posIdx + 1 }));
      setMySeriesList((prev) =>
        prev.map((s) => (s.id === seriesId ? { ...s, items: normalizedItems } : s))
      );
      setSeriesMutating(true);
      try {
        const res = await managePostSeries('reorder', {
          series_id: seriesId,
          post_ids: normalizedItems.map((it) => Number(it.post_id)),
        });
        if (res?.success && Array.isArray(res.series?.items)) {
          setMySeriesList((prev) =>
            prev.map((s) => (s.id === seriesId ? { ...s, items: res.series.items } : s))
          );
        }
      } finally {
        setSeriesMutating(false);
      }
    },
    [seriesMutating]
  );

  const attachSelectedSeries = useCallback(
    async (newPostId) => {
      const target = pendingSeriesRef.current;
      if (!newPostId || !target?.seriesId || !canAttachSeries) return;
      try {
        const res = await managePostSeries('add_post', {
          series_id: target.seriesId,
          post_id: Number(newPostId),
          ...(target.position ? { position: Number(target.position) } : {}),
        });
        if (!res?.success) {
          console.warn('[PostUploader] manage_post_series add_post warning:', res?.error);
        }
      } catch (seriesErr) {
        console.warn('[PostUploader] Failed to attach post to series:', seriesErr);
      }
    },
    [canAttachSeries]
  );

  useEffect(() => {
    if (defaultBusinessPageId) {
      setSelectedBusinessPageId(defaultBusinessPageId);
    }
  }, [defaultBusinessPageId]);

  const handleBusinessPageChange = useCallback((pageId) => {
    setSelectedBusinessPageId(pageId || null);
    if (pageId && selectedTrack && !selectedTrack.allowed_for_commercial) {
      setSelectedTrack(null);
      toast({
        title: t('phase6.studio.commercial_audio_reset_title', {
          defaultValue: 'Non-Commercial Audio Cleared',
        }),
        description: t('phase6.studio.commercial_audio_reset_desc', {
          defaultValue: 'Business Pages only allow commercially licensed tracks. Please choose a commercial track.',
        }),
      });
    }
  }, [selectedTrack, toast, t]);
  const studioVideoRef = useRef(null);
  const requestIdRef = useRef(null);
  const loadedInitialFileRef = useRef(null);

  const draftActive = useRef(true);
  useEffect(() => {
    draftActive.current = true;
    return () => {
      draftActive.current = false;
      photoAudioAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (defaultOpenCamera) {
      setType('video');
      setCameraStudioOpen(true);
    }
  }, [defaultOpenCamera]);

  useEffect(() => {
    if (!initialAudioTrackId) return undefined;
    let alive = true;
    supabase
      .from('platform_audio_tracks')
      .select(
        'id,title,title_ar,artist_name,original_source,category,track_kind,audio_url,cover_url,duration_sec,license_type,allowed_in_posts,allowed_for_commercial,uploaded_by,usage_count'
      )
      .eq('id', initialAudioTrackId)
      .eq('is_active', true)
      .eq('is_muted_dmca', false)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive || !data || !data.allowed_in_posts) return;
        setType('video');
        setSelectedTrack(data);
        setMixOriginal(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [initialAudioTrackId]);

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
        setCoverTime(0);
        let nextMaxDur = maxDurationSec;
        if (
          !isExplicitShortProp &&
          !userPickedFormatRef.current &&
          ((Number(info.width) > Number(info.height) + 20 && Number(info.width) > 0) || dur > 60)
        ) {
          setVideoFormatPreset('episode_16_9');
          setFullscreenFit('contain');
          if (!adminManagement && user?.id) {
            setSeriesOpen(true);
          }
          nextMaxDur = getMaxVideoDurationSeconds('long_video');
        }
        setTrimEnd(dur > nextMaxDur ? nextMaxDur : dur || null);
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

  // Lock body scroll while Fullscreen Video Studio Editor is open
  useEffect(() => {
    if (!fullscreenEditorOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreenEditorOpen]);

  const resetEnhancements = useCallback(({ keepFormat = false } = {}) => {
    setFullscreenEditorOpen(false);
    setFullscreenTool('none');
    if (!keepFormat) {
      setFullscreenFit('cover');
    }
    setVoiceoverRecordedFlag(false);
    setEnhanceOpen(Boolean(momentLayout || isShortMode));
    setEnhanceTab('filters');
    setAudioSheetOpen(false);
    setSelectedTrack(null);
    setAudioVolume(0.85);
    setMixOriginal(true);
    setFilterPreset('none');
    setBgPreset('none');
    setCustomBgUrl('');
    setArEffects(DEFAULT_AR_EFFECTS);
    setCompositionConfig(DEFAULT_COMPOSITION_CONFIG);
    setReplyStickerPos({ x: 0.5, y: 0.22, scale: 0.72, bakedInVideo: false });
    bakedVisualsRef.current = false;
    photoAudioAbortRef.current?.abort();
    photoAudioAbortRef.current = null;
    setMergingPhotoAudio(false);
    setPhotoAudioMergeProgress(0);
    setSlideshowBusy(false);
    setBakingBg(false);
    setBakingProgress(0);
    setTextOverlays([]);
    setSelectedOverlayId(null);
    setImageLayers((prev) => {
      prev.forEach((l) => {
        if (l?.url?.startsWith('blob:')) URL.revokeObjectURL(l.url);
      });
      return [];
    });
    setSelectedImageId(null);
    setCustomVideoOverlay((prev) => {
      if (prev?.url?.startsWith('blob:')) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPlaybackSpeed(1);
    setImportedVideoStatus({ playing: false, currentTime: 0, duration: 0 });
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(null);
    setCoverTime(0);
    setCoverBlob(null);
    setCustomCoverPreviewUrl((prevUrl) => {
      if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
      return '';
    });
    setEpisodeCoverScrubOpen(false);
    if (!keepFormat) {
      userPickedFormatRef.current = false;
      setVideoFormatPreset('short_9_16');
    }
    requestIdRef.current = null;
  }, [momentLayout, isShortMode]);

  const selectVideoFormatPreset = useCallback(
    (preset, explicit = true) => {
      if (explicit) userPickedFormatRef.current = true;
      setVideoFormatPreset(preset);
      if (preset === 'episode_16_9') {
        setFullscreenFit('contain');
        if (!adminManagement && contentKind !== 'story' && user?.id) {
          setSeriesOpen(true);
        }
      } else {
        setFullscreenFit('cover');
      }
    },
    [adminManagement, contentKind, user?.id]
  );

  const handleCustomCoverUpload = useCallback(
    (e) => {
      const imgFile = e.target.files?.[0];
      if (!imgFile) return;
      if (!imgFile.type.startsWith('image/')) {
        toast({
          title: preferArMeta ? 'اختر ملف صورة صالحاً للغلاف' : 'Please select an image file',
          variant: 'destructive',
        });
        return;
      }
      if (imgFile.size > 10 * 1024 * 1024) {
        toast({
          title: preferArMeta ? 'حجم صورة الغلاف يجب أن يكون أقل من 10 MB' : 'Cover image must be under 10 MB',
          variant: 'destructive',
        });
        return;
      }
      const nextUrl = URL.createObjectURL(imgFile);
      setCustomCoverPreviewUrl((prevUrl) => {
        if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
        return nextUrl;
      });
      setCoverBlob(imgFile);
      setEpisodeCoverScrubOpen(false);
    },
    [preferArMeta, toast]
  );

  // Accept externally injected File (e.g. from AI Video Studio on StoryWorld / CreatorStudio)
  useEffect(() => {
    if (!initialFile) {
      loadedInitialFileRef.current = null;
      return;
    }
    if (loadedInitialFileRef.current === initialFile) return;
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
    if (nextType === 'video') {
      setFullscreenEditorOpen(true);
    }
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
    resetEnhancements({ keepFormat: true });
    bakedVisualsRef.current = false;
    setEnhanceOpen(true);
    setCameraStudioOpen(false);
    requestIdRef.current = newRequestId();
    setFile(selected);
    setSourceFile(selected);
    setEditorState(null);
    setPreview(URL.createObjectURL(selected));
    if (targetType === 'video') {
      setFullscreenEditorOpen(true);
    }
  };

  const handleCameraRecorded = useCallback(
    async (recordedFile, nextEditorState) => {
      if (!validateVideoFileSize(recordedFile)) {
        const msg = t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb });
        setSubmitError(msg);
        throw new Error(msg);
      }
      setSubmitError('');
      resetEnhancements({ keepFormat: true });
      if (!isExplicitShortProp) {
        if (nextEditorState?.recordedAspectRatio === '16:9') {
          selectVideoFormatPreset('episode_16_9', true);
        } else if (nextEditorState?.recordedAspectRatio === '1:1') {
          selectVideoFormatPreset('square_1_1', true);
        } else if (nextEditorState?.recordedAspectRatio === '9:16') {
          selectVideoFormatPreset('short_9_16', true);
        }
      }
      bakedVisualsRef.current = Boolean(nextEditorState?.bakedVisuals);
      if (nextEditorState?.compositionConfig) {
        setCompositionConfig(nextEditorState.compositionConfig);
      }
      if (nextEditorState?.replyStickerBox) {
        setReplyStickerPos({
          ...nextEditorState.replyStickerBox,
          bakedInVideo: Boolean(nextEditorState.replyStickerBaked),
        });
      }
      if (Array.isArray(nextEditorState?.initialLayers?.textOverlays) && nextEditorState.initialLayers.textOverlays.length > 0) {
        setTextOverlays(nextEditorState.initialLayers.textOverlays);
      }
      setEnhanceOpen(true);
      setCameraStudioOpen(false);
      setSlideshowStudioOpen(false);
      requestIdRef.current = newRequestId();
      const mergedState = {
        ...(nextEditorState || {}),
        embeddedAudio: nextEditorState?.embeddedAudio !== false,
      };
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
      setFullscreenEditorOpen(true);
    },
    [
      validateVideoFileSize,
      maxVideoMb,
      t,
      resetEnhancements,
      isExplicitShortProp,
      selectVideoFormatPreset,
      draftMode,
      onLocalDraftChange,
      caption,
      tagDraft,
      visibility,
    ]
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
      setFullscreenEditorOpen(true);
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
          return res.track;
        }
        throw new Error(res?.error?.message || res?.error || t('studio_ai.uploader.err_share_generic'));
      } catch (err) {
        toast({
          title: t('studio_ai.uploader.before_share_title'),
          description: err?.message || String(err),
          variant: 'destructive',
        });
        return null;
      }
    },
    [t, toast]
  );

  const handleVoiceoverRecorded = useCallback(
    async (audioFile) => {
      const saved = await handleLocalAudioImport(audioFile);
      if (saved) {
        setVoiceoverRecordedFlag(true);
        setFullscreenTool('none');
      }
    },
    [handleLocalAudioImport]
  );

  const effectiveStudioAspect =
    isExplicitShortProp || effectiveContentKind === 'moment' || effectiveContentKind === 'story'
      ? '9:16'
      : videoFormatPreset === 'episode_16_9' || fullscreenFit === 'contain'
      ? '16:9'
      : videoFormatPreset === 'square_1_1'
      ? '1:1'
      : '9:16';

  const buildFinalOverlays = useCallback(() => {
    const cleanText = textOverlays.filter(
      (o) => o.visible !== false && o.kind !== 'source_post' && o.kind !== 'comment_reply'
    );
    const extra = [];
    if (sourceVideoPost?.id) {
      const srcOv = buildSourcePostOverlay(
        sourceVideoPost,
        compositionConfig,
        effectiveStudioAspect
      );
      if (srcOv) extra.push(srcOv);
    }
    if (replyToComment?.postId && replyToComment?.commentId) {
      const replyOv = buildCommentReplyOverlay(replyToComment, {
        ...replyStickerPos,
        bakedInVideo: true,
      });
      if (replyOv) extra.push(replyOv);
    }
    return [...cleanText, ...extra];
  }, [textOverlays, sourceVideoPost, compositionConfig, effectiveStudioAspect, replyToComment, replyStickerPos]);

  const linkPublishedVideoComment = useCallback(
    async (newPostId) => {
      if (!newPostId) return;
      try {
        if (sourceVideoPost?.id) {
          await addComment(
            sourceVideoPost.id,
            caption.trim() || '🎬 تعليق بفيديو',
            null,
            newPostId
          );
        } else if (replyToComment?.postId && replyToComment?.commentId) {
          await addComment(
            replyToComment.postId,
            caption.trim() || `📹 رد بفيديو على @${replyToComment.authorName || 'مستخدم'}`,
            replyToComment.parentId || replyToComment.commentId,
            newPostId
          );
        }
      } catch (linkErr) {
        console.warn('[PostUploader] Failed to link video comment:', linkErr);
      }
    },
    [sourceVideoPost, replyToComment, caption]
  );

  const handleBakeBackground = useCallback(async () => {
    const hasBg = Boolean(bgPreset && bgPreset !== 'none');
    const hasAr = hasActiveArEffects(arEffects);
    const hasImgLayers = imageLayers.some((l) => l.visible !== false);
    const hasCustomVid = Boolean(customVideoOverlay?.url && customVideoOverlay.visible !== false);
    const hasSpeed = type === 'video' && Math.abs(Number(playbackSpeed || 1) - 1) > 0.02;
    if (!file || (!hasBg && !hasAr && !hasImgLayers && !hasCustomVid && !hasSpeed) || bakingBg) return;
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
        arEffects,
        sourcePost: !bakedVisualsRef.current ? sourceVideoPost : null,
        compositionConfig,
        customVideoOverlay: hasCustomVid ? customVideoOverlay : null,
        imageLayers,
        replyCommentSticker:
          !bakedVisualsRef.current && replyToComment
            ? { ...replyToComment, ...replyStickerPos }
            : null,
        playbackSpeed,
        trimStart,
        trimEnd,
        aspectRatio: effectiveStudioAspect,
        onProgress: (p) => setBakingProgress(p),
      });
      if (!validateVideoFileSize(bakedFile) && type === 'video') {
        throw new Error(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
      }
      bakedVisualsRef.current = true;
      setFile(bakedFile);
      setSourceFile(bakedFile);
      setPreview(URL.createObjectURL(bakedFile));
      setBgPreset('none');
      setFilterPreset('none');
      setArEffects(DEFAULT_AR_EFFECTS);
      setImageLayers([]);
      setCustomVideoOverlay(null);
      setPlaybackSpeed(1);
      setTrimStart(0);
      setTrimEnd(null);
      if (replyToComment) {
        setReplyStickerPos((prev) => ({ ...prev, bakedInVideo: true }));
      }
      toast({ title: t('studio_ai.uploader.bg_baked_toast') });
    } catch (err) {
      setSubmitError(err?.message || t('studio_ai.uploader.err_bg_bake_failed'));
    } finally {
      setBakingBg(false);
      setBakingProgress(0);
    }
  }, [
    file,
    sourceFile,
    type,
    bgPreset,
    customBgUrl,
    filterPreset,
    arEffects,
    imageLayers,
    customVideoOverlay,
    playbackSpeed,
    trimStart,
    trimEnd,
    sourceVideoPost,
    compositionConfig,
    replyToComment,
    replyStickerPos,
    isShortMode,
    bakingBg,
    validateVideoFileSize,
    maxVideoMb,
    t,
    toast,
  ]);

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
          stylePreset: opts.stylePreset || (opts.bg ? 'classic' : 'neon'),
          visible: true,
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
    if (recordInputRef.current) recordInputRef.current.value = '';
  };

  const handleResetProject = useCallback(
    async ({ silent = false } = {}) => {
      studioVideoRef.current?.pause?.();
      if (preview && String(preview).startsWith('blob:')) {
        URL.revokeObjectURL(preview);
      }
      resetEnhancements();
      loadedInitialFileRef.current = null;
      setCameraStudioOpen(false);
      setSlideshowStudioOpen(false);
      setFile(null);
      setSourceFile(null);
      setPreview(null);
      setEditorState(null);
      setCaption('');
      setAppliedTemplateId(null);
      setTagDraft('');
      setTagError('');
      setSubmitError('');
      setSelectedSeriesId('');
      setSelectedSeriesPosition('');
      setNewSeriesMode(false);
      setNewSeriesTitle('');
      setNewSeriesDesc('');
      attempt.current = null;
      setAttemptBlocked(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (recordInputRef.current) recordInputRef.current.value = '';
      clearDraft(user?.id);

      if (draftMode && onLocalDraftChange) {
        await Promise.resolve(
          onLocalDraftChange({
            type: momentLayout ? 'video' : type,
            file: null,
            sourceFile: null,
            caption: '',
            tagDraft: '',
            visibility: 'public',
            editorState: null,
            publishAttempt: null,
          })
        ).catch(() => {});
      }

      onProjectReset?.();
      if (!silent) {
        toast({
          title: t('studio_ai.uploader.project_cleared_toast', {
            defaultValue: 'تم مسح المشروع السابق — يمكنك البدء بمشروع جديد الآن ✨',
          }),
        });
      }
    },
    [
      preview,
      resetEnhancements,
      user?.id,
      draftMode,
      onLocalDraftChange,
      momentLayout,
      type,
      onProjectReset,
      toast,
      t,
    ]
  );

  useEffect(() => {
    if (externalResetProjectRef) {
      externalResetProjectRef.current = handleResetProject;
    }
  }, [externalResetProjectRef, handleResetProject]);

  const handleMoveOverlay = useCallback((id, x, y) => {
    setTextOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, x, y } : o)));
  }, []);

  const handleScaleOverlay = useCallback((id, size) => {
    setTextOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, size } : o)));
  }, []);

  const handleMoveImageLayer = useCallback((id, x, y) => {
    setImageLayers((prev) => prev.map((l) => (l.id === id ? { ...l, x, y } : l)));
  }, []);

  const handleScaleImageLayer = useCallback((id, scale) => {
    setImageLayers((prev) => prev.map((l) => (l.id === id ? { ...l, scale } : l)));
  }, []);

  const handleScaleVideoOverlay = useCallback((scale) => {
    setCustomVideoOverlay((prev) => (prev ? { ...prev, scale } : prev));
    setCompositionConfig((prev) => ({ ...prev, scale }));
  }, []);

  const handleCoverChange = useCallback((sec, blob) => {
    setCoverTime(sec);
    setCoverBlob(blob);
    if (blob) {
      try {
        const url = URL.createObjectURL(blob);
        setCustomCoverPreviewUrl((prevUrl) => {
          if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
          return url;
        });
      } catch {
        // ignore
      }
    }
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
      const finalOverlays = buildFinalOverlays();
      const hasCreativeMeta =
        selectedTrack?.id ||
        (filterPreset && filterPreset !== 'none') ||
        finalOverlays.length > 0 ||
        effectiveDuration != null ||
        isTrimStartSet ||
        isTrimEndSet;
      if (hasCreativeMeta) {
        await updateMomentCreativeMeta({
          postId: result.post_id,
          audioTrackId: selectedTrack?.id || null,
          filterPreset,
          textOverlays: finalOverlays,
          durationSeconds: effectiveDuration,
          trimStartSec: isTrimStartSet ? trimStart : null,
          trimEndSec: isTrimEndSet ? trimEnd : null,
        }).catch(() => {});
      }
      await linkPublishedVideoComment(result.post_id);
      await attachSelectedSeries(result.post_id);
      if (appliedTemplateId) {
        await recordTemplateUsage(appliedTemplateId, result.post_id).catch(() => {});
      }
      if (selectedBusinessPageId) {
        const { data: bpAttach, error: bpAttachErr } = await supabase.rpc('attach_post_business_page', {
          p_post_id: Number(result.post_id),
          p_business_page_id: selectedBusinessPageId,
        });
        if (bpAttachErr || bpAttach?.success === false) {
          console.warn('[PostUploader] attach_post_business_page warning:', bpAttachErr || bpAttach?.error);
        }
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
    setSelectedSeriesId('');
    setSelectedSeriesPosition('');
    resetEnhancements();
    setReceiptStatus(
      publicationAdapter?.simulation
        ? t('studio_ai.uploader.receipt_simulated')
        : t('studio_ai.uploader.receipt_confirmed')
    );
    setSubmitError('');
    onPostCreated?.({ postId: result.post_id, contentKind: effectiveContentKind, type });
  }

  const formatPublishError = (err) => {
    const rawMsg = String(err?.message || err?.details || '');
    if (/\brate_limited\b/i.test(rawMsg)) {
      return t('studio_ai.uploader.err_rate_limited');
    }
    if (err?.studioPosterError) return err.message;
    return qualityError(err, t('studio_ai.uploader.err_share_generic'));
  };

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
    } catch (err) {
      if (draftActive.current) {
        if (retry && isDefinitePublishRejection(err)) {
          attempt.current = null;
          setAttemptBlocked(false);
          onLocalDraftChange?.({
            type,
            file,
            sourceFile,
            caption,
            tagDraft,
            visibility,
            editorState,
            publishAttempt: null,
          })?.catch?.(() => {});
          setReceiptStatus('');
          setSubmitError(formatPublishError(err));
        } else {
          setReceiptStatus('');
          setSubmitError(t('studio_ai.uploader.err_confirm_failed'));
        }
      }
    } finally {
      submitting.current = false;
      if (draftActive.current) setUploading(false);
    }
  }

  const handleMergePhotoWithAudio = useCallback(async () => {
    const basePhoto = sourceFile || file;
    if (type !== 'photo' || !basePhoto || !selectedTrack || mergingPhotoAudio) return;
    if (!deviceCompositionSupported()) {
      const msg = t('studio_ai.composition.unsupported_notice', {
        defaultValue: 'متصفحك لا يدعم دمج الفيديو محلياً.',
      });
      setSubmitError(msg);
      toast({ title: msg, variant: 'destructive' });
      return;
    }

    photoAudioAbortRef.current?.abort();
    const controller = new AbortController();
    photoAudioAbortRef.current = controller;
    setSubmitError('');
    setMergingPhotoAudio(true);
    setPhotoAudioMergeProgress(0.04);

    try {
      const soundFile = await materializeLicensedTrackFile(selectedTrack);
      if (!draftActive.current || controller.signal.aborted) return;

      const mergedVideo = await composeOnDevice({
        photos: [basePhoto],
        secondsPerPhoto: 10,
        soundFile,
        mix: { original: 0, added: audioVolume, offset: 0 },
        fitMode: 'contain_blur',
        signal: controller.signal,
        onProgress: (p) => setPhotoAudioMergeProgress(p),
      });

      if (!draftActive.current || controller.signal.aborted) return;
      if (!validateVideoFileSize(mergedVideo)) {
        throw new Error(t('studio_ai.uploader.err_video_size', { maxMb: maxVideoMb }));
      }

      const nextEditorState = {
        ...(editorState || {}),
        embeddedAudio: true,
        compositionAssembled: true,
      };
      if (draftMode && onLocalDraftChange) {
        await onLocalDraftChange({
          type: 'video',
          file: mergedVideo,
          sourceFile: mergedVideo,
          caption,
          tagDraft,
          visibility,
          editorState: nextEditorState,
          publishAttempt: attempt.current,
        });
      }
      if (!draftActive.current) return;

      setType('video');
      setFile(mergedVideo);
      setSourceFile(mergedVideo);
      setPreview(URL.createObjectURL(mergedVideo));
      setSelectedTrack(null);
      setEditorState(nextEditorState);
      toast({
        title: t('studio_ai.uploader.photo_audio_merged_toast', {
          defaultValue: 'تم دمج الصورة مع الصوت في فيديو واحد بنجاح — يمكنك النشر الآن',
        }),
      });
    } catch (err) {
      if (draftActive.current && !controller.signal.aborted) {
        const msg = err?.message || t('studio_ai.uploader.err_share_generic');
        setSubmitError(msg);
        toast({ title: msg, variant: 'destructive' });
      }
    } finally {
      if (photoAudioAbortRef.current === controller) {
        photoAudioAbortRef.current = null;
      }
      if (draftActive.current) {
        setMergingPhotoAudio(false);
        setPhotoAudioMergeProgress(0);
      }
    }
  }, [
    sourceFile,
    file,
    type,
    selectedTrack,
    mergingPhotoAudio,
    audioVolume,
    editorState,
    draftMode,
    onLocalDraftChange,
    caption,
    tagDraft,
    visibility,
    validateVideoFileSize,
    maxVideoMb,
    t,
    toast,
  ]);

  const publishMergeBlockReason = getPublishMergeBlockReason({
    type,
    selectedTrack,
    editorState,
    slideshowStudioOpen,
    slideshowBusy,
    mergingPhotoAudio,
    bakingBg,
    customVideoOverlay,
  });

  const handleSubmit = async () => {
    if (publishMergeBlockReason) {
      const errMsg =
        publishMergeBlockReason === 'unmerged_photo_audio'
          ? t('studio_ai.uploader.err_photo_audio_merge_required', {
              defaultValue: 'يجب دمج الصورة مع الصوت في فيديو واحد قبل النشر حتى لا يُنشرا منفصلين.',
            })
          : publishMergeBlockReason === 'merging_in_progress'
            ? t('studio_ai.uploader.err_merge_in_progress', {
                defaultValue: 'جاري دمج الفيديو حالياً — انتظر اكتمال الدمج قبل النشر.',
              })
            : t('studio_ai.uploader.err_prepare_music_video');
      setSubmitError(errMsg);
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
    const scheduledIso = allowSchedule && scheduleEnabled ? scheduleValidation.iso : null;
    if (allowSchedule && scheduleEnabled && !scheduleValidation.valid) {
      const msg =
        scheduleValidation.error === 'past'
          ? preferArMeta
            ? 'اختر موعد نشر في المستقبل (بعد دقيقة واحدة على الأقل).'
            : 'Choose a future publish time (at least 1 minute from now).'
          : scheduleValidation.error === 'too_far'
            ? preferArMeta
              ? 'الحد الأقصى للجدولة هو سنة واحدة (365 يوماً).'
              : 'Maximum schedule range is 365 days ahead.'
            : preferArMeta
              ? 'يرجى تحديد تاريخ ووقت صالحين للجدولة.'
              : 'Please pick a valid schedule date and time.';
      setSubmitError(msg);
      toast({ title: msg, variant: 'destructive' });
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
      // Automatically bake Virtual Background, Face AR, Image/Video Overlays, Speed, or unbaked Video Comment / Reply composition
      let uploadFile = file;
      let activeFilterForRpc = filterPreset;
      const hasImgLayers = imageLayers.some((l) => l.visible !== false);
      const hasCustomVid = Boolean(customVideoOverlay?.url && customVideoOverlay.visible !== false);
      const hasSpeed = type === 'video' && Math.abs(Number(playbackSpeed || 1) - 1) > 0.02;
      const needsCanvasBake =
        (type === 'photo' || type === 'video') &&
        uploadFile &&
        ((bgPreset && bgPreset !== 'none') ||
          hasActiveArEffects(arEffects) ||
          hasImgLayers ||
          hasCustomVid ||
          hasSpeed ||
          (!bakedVisualsRef.current && Boolean(sourceVideoPost || replyToComment)));

      if (needsCanvasBake) {
        uploadFile = await bakeMediaWithStudioBackground({
          file: uploadFile,
          kind: type === 'photo' ? 'photo' : 'video',
          bgPreset,
          customBgUrl,
          filterPreset,
          arEffects,
          sourcePost: !bakedVisualsRef.current ? sourceVideoPost : null,
          compositionConfig,
          customVideoOverlay: hasCustomVid ? customVideoOverlay : null,
          imageLayers,
          replyCommentSticker:
            !bakedVisualsRef.current && replyToComment
              ? { ...replyToComment, ...replyStickerPos }
              : null,
          playbackSpeed,
          trimStart,
          trimEnd,
          aspectRatio: effectiveStudioAspect,
          onProgress: (p) => setUploadProgress(Math.round(5 + p * 35)),
        });
        activeFilterForRpc = 'none';
      }

      const rpcTrimStart = needsCanvasBake ? null : isTrimStartSet ? trimStart : null;
      const rpcTrimEnd = needsCanvasBake ? null : isTrimEndSet ? trimEnd : null;
      const rpcDuration =
        effectiveDuration != null
          ? needsCanvasBake && hasSpeed
            ? Math.max(0.1, Number((effectiveDuration / Math.max(0.5, playbackSpeed)).toFixed(2)))
            : effectiveDuration
          : null;

      const finalOverlays = buildFinalOverlays();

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

      if (receiptMode && !scheduledIso) {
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
          p_duration_seconds: rpcDuration,
          p_audio_track_id: selectedTrack?.id || null,
          p_audio_volume: audioVolume,
          p_original_audio: mixOriginal,
          p_filter_preset: activeFilterForRpc,
          p_text_overlays: finalOverlays,
          p_trim_start_sec: rpcTrimStart,
          p_trim_end_sec: rpcTrimEnd,
          p_hashtags: extractHashtags(caption),
          p_scheduled_at: scheduledIso,
        });
        if (error) throw error;
        if (!result?.success) throw new Error(t('studio_ai.uploader.err_admin_create_failed'));
        createdPostId = result?.post_id ?? null;
        await attachSelectedSeries(createdPostId);
        if (appliedTemplateId && createdPostId) {
          await recordTemplateUsage(appliedTemplateId, createdPostId).catch(() => {});
        }

        toast({
          title: scheduledIso
            ? preferArMeta
              ? `📅 تمت جدولة المنشور للنشر في ${new Date(scheduledIso).toLocaleString(i18n.language)}`
              : `📅 Post scheduled for ${new Date(scheduledIso).toLocaleString(i18n.language)}`
            : t('studio_ai.uploader.toast_admin_created'),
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
          durationSeconds: rpcDuration,
          audioTrackId: selectedTrack?.id || null,
          audioVolume,
          originalAudio: mixOriginal,
          hashtags: extractHashtags(caption),
          language: resolveLanguageCode(i18n.language),
          countryCode,
          filterPreset: activeFilterForRpc,
          textOverlays: finalOverlays,
          trimStartSec: rpcTrimStart,
          trimEndSec: rpcTrimEnd,
          requestId: requestIdRef.current,
          businessPageId: selectedBusinessPageId || null,
          scheduledAt: scheduledIso,
        });

        if (!createRes.success) {
          throw new Error(createRes.error || t('studio_ai.uploader.err_publish_failed'));
        }
        createdPostId = createRes.postId;
        await linkPublishedVideoComment(createdPostId);
        await attachSelectedSeries(createdPostId);
        if (appliedTemplateId && createdPostId) {
          await recordTemplateUsage(appliedTemplateId, createdPostId).catch(() => {});
        }

        const toastKey =
          effectiveContentKind === 'story'
            ? 'studio_ai.uploader.toast_story_shared'
            : effectiveContentKind === 'moment'
              ? 'studio_ai.uploader.toast_moment_shared'
              : 'studio_ai.uploader.toast_post_shared';

        toast({
          title: scheduledIso
            ? preferArMeta
              ? `📅 تمت جدولة المنشور للنشر في ${new Date(scheduledIso).toLocaleString(i18n.language)}`
              : `📅 Post scheduled for ${new Date(scheduledIso).toLocaleString(i18n.language)}`
            : t(toastKey),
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
      setAppliedTemplateId(null);
      setTagDraft('');
      setTagError('');
      setSelectedSeriesId('');
      setSelectedSeriesPosition('');
      setScheduleEnabled(Boolean(defaultScheduleEnabled));
      setScheduledLocalInput(toLocalDateTimeInputValue(Date.now() + 60 * 60 * 1000));
      resetEnhancements();
      published.current = false;
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onPostCreated) {
        onPostCreated({
          postId: createdPostId,
          contentKind: effectiveContentKind,
          type,
          scheduledAt: scheduledIso,
        });
      }
    } catch (err) {
      console.error('[POST_ERROR]', err);
      let message;
      if (attempt.current && isDefinitePublishRejection(err)) {
        attempt.current = null;
        setAttemptBlocked(false);
        setReceiptStatus('');
        onLocalDraftChange?.({
          type,
          file,
          sourceFile,
          caption,
          tagDraft,
          visibility,
          editorState,
          publishAttempt: null,
        })?.catch?.(() => {});
        message = formatPublishError(err);
      } else {
        message = attempt.current
          ? t('studio_ai.uploader.err_confirmation_pending')
          : published.current
            ? t('studio_ai.uploader.err_draft_clear_failed')
            : formatPublishError(err);
      }
      setSubmitError(message);
      toast({ title: t('studio_ai.uploader.before_share_title'), description: message, variant: 'destructive' });
    } finally {
      submitting.current = false;
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const activeAr = hasActiveArEffects(arEffects);
  const totalOverlayCount =
    textOverlays.length + imageLayers.length + (customVideoOverlay?.url ? 1 : 0);
  const hasActiveSpeed = type === 'video' && Math.abs(Number(playbackSpeed || 1) - 1) > 0.02;
  const hasActiveEnhancements = Boolean(
    selectedTrack ||
      activeAr ||
      Boolean(sourceVideoPost?.id) ||
      Boolean(replyToComment?.commentId) ||
      (filterPreset && filterPreset !== 'none') ||
      (bgPreset && bgPreset !== 'none') ||
      textOverlays.some((o) => o.text.trim()) ||
      imageLayers.some((l) => l.visible !== false) ||
      Boolean(customVideoOverlay?.url && customVideoOverlay.visible !== false) ||
      hasActiveSpeed ||
      trimStart > 0.05 ||
      (trimEnd != null && videoDuration > 0 && trimEnd < videoDuration - 0.05) ||
      coverBlob
  );
  const showInteractiveStudioPreview = enhanceOpen || hasActiveEnhancements;
  const hasPendingComposition = Boolean(
    editorState?.composition?.photos?.length ||
      editorState?.composition?.sound ||
      editorState?.composition?.textOverlays?.length ||
      editorState?.composition?.imageLayers?.length ||
      editorState?.composition?.customVideoOverlay
  );
  const hasPendingProject = Boolean(
    file ||
      preview ||
      hasPendingComposition ||
      editorState?.sound ||
      hasActiveEnhancements ||
      caption.trim() ||
      tagDraft.trim()
  );
  useEffect(() => {
    onPendingStateChange?.(hasPendingProject);
  }, [hasPendingProject, onPendingStateChange]);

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

  const captionLimit = draftMode ? 500 : MAX_CAPTION_LENGTH;
  const useCompactStudioDock = Boolean(
    (isShortMode || type === 'video') && (type === 'photo' || type === 'video') && preview
  );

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
      className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
    >
      <fieldset disabled={uploading || draftTransition || attemptBlocked || bakingBg || mergingPhotoAudio} className="min-w-0">
        {/* Video Comment / Creator Video Reply Context Banner */}
        {sourceVideoPost?.id && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-fuchsia-200 bg-gradient-to-r from-fuchsia-50 via-purple-50 to-indigo-50 px-3 py-2 text-xs text-purple-950">
            <div className="min-w-0">
              <p className="font-bold text-fuchsia-800">
                🎬 {t('studio_ai.uploader.video_comment_banner_title', { defaultValue: 'وضع التعليق بفيديو (Composition)' })}
              </p>
              <p className="truncate text-[11px] text-purple-700">
                {t('studio_ai.uploader.video_comment_banner_desc', {
                  author: sourceVideoPost.author?.name || 'Famo',
                  defaultValue: `رد مرئي على فيديو @${sourceVideoPost.author?.name || 'Famo'} — اختر مكان وحجم الفيديو من أداة التنسيق`,
                })}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-fuchsia-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
              {compositionConfig.layout} · {compositionConfig.size}
            </span>
          </div>
        )}

        {replyToComment?.commentId && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-gradient-to-r from-amber-50 via-sky-50 to-indigo-50 px-3 py-2 text-xs text-slate-900 dark:border-sky-500/30 dark:from-slate-800 dark:via-slate-800 dark:to-indigo-950/60 dark:text-slate-100">
            <div className="min-w-0">
              <p className="font-bold text-indigo-800 dark:text-indigo-200">
                📹 {t('studio_ai.uploader.reply_comment_banner_title', {
                  author: replyToComment.authorName || 'مستخدم',
                  defaultValue: `الرد بفيديو على تعليق @${replyToComment.authorName || 'مستخدم'}`,
                })}
              </p>
              <p className="truncate text-[11px] text-slate-600">
                &ldquo;{replyToComment.commentText || ''}&rdquo;
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
              {t('studio_ai.uploader.draggable_sticker_badge', { defaultValue: 'ملصق تفاعلي' })}
            </span>
          </div>
        )}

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
                'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer',
                type === 'photo'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer',
                type === 'video'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                  'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer',
                  type === 'text'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
            hasPendingProject,
            onResetProject: handleResetProject,
            onBusyChange: setSlideshowBusy,
            compositionConfig,
            onCompositionChange: setCompositionConfig,
            replyStickerPos,
            onReplyStickerPosChange: setReplyStickerPos,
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
              bakedVisualsRef.current = Boolean(value?.bakedVisuals);
              if (value?.compositionConfig) {
                setCompositionConfig(value.compositionConfig);
              }
              if (value?.templateId) {
                setAppliedTemplateId(value.templateId);
              }
              if (value?.replyStickerBox) {
                setReplyStickerPos({
                  ...value.replyStickerBox,
                  bakedInVideo: Boolean(value.replyStickerBaked),
                });
              }
              if (Array.isArray(value?.initialLayers?.textOverlays) && value.initialLayers.textOverlays.length > 0) {
                setTextOverlays(value.initialLayers.textOverlays);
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
              setFullscreenEditorOpen(true);
            },
          })}

        {type === 'video' && !isExplicitShortProp && !(draftMode && renderRecorder && !preview) && (
          <div
            data-testid="video-format-selector"
            className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/90 p-2 dark:border-slate-700 dark:bg-slate-800/70"
          >
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 px-1.5">
              {preferArMeta ? 'نوع ومقاس الفيديو:' : 'Video Format:'}
            </span>
            {[
              {
                id: 'episode_16_9',
                label: preferArMeta ? 'حلقة عريضة 16:9 (حتى 30د)' : 'Episode 16:9 (30m)',
              },
              {
                id: 'short_9_16',
                label: preferArMeta ? 'قصير رأسي 9:16 (60ث)' : 'Short Reel 9:16 (60s)',
              },
              {
                id: 'square_1_1',
                label: preferArMeta ? 'مربع 1:1' : 'Square 1:1',
              },
            ].map((opt) => {
              const active = videoFormatPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`video-format-opt-${opt.id}`}
                  onClick={() => selectVideoFormatPreset(opt.id, true)}
                  className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer border',
                    active
                      ? opt.id === 'episode_16_9'
                        ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
                        : 'border-cyan-500 bg-cyan-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {type === 'video' && !(draftMode && renderRecorder && !preview) && effectiveContentKind === 'long_video' && (
          <div
            data-testid="long-video-mode-banner"
            className="mb-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100 space-y-0.5"
          >
            <div className="font-bold flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
              <span>
                {preferArMeta
                  ? `فيديو طويل / حلقة كاملة (حتى ${maxDurationMin} دقيقة · ${maxVideoMb} MB)`
                  : `Full Video / Episode Mode (up to ${maxDurationMin} min · ${maxVideoMb} MB)`}
              </span>
            </div>
            <p className="text-[11px] opacity-80">
              {preferArMeta
                ? 'مخصص للحلقات والمقاطع الطويلة مع رفع مجزّأ قابل للاستئناف، ويُعرض في مشغّل سينمائي. (أما اللحظات القصيرة 9:16 فتقتصر على 60 ثانية).'
                : 'Built for full episodes with resumable chunked upload & cinema player. (Short vertical Moments stay capped at 60s.)'}
            </p>
          </div>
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

        {/* Standard Posts: Pending Unfinished Project Notice + 1-Tap Clear vs Resume */}
        {!preview &&
          !(draftMode && renderRecorder && type === 'video') &&
          (hasPendingComposition || Boolean(editorState?.sound) || Boolean(caption.trim()) || Boolean(tagDraft.trim())) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/70 px-3 py-2.5 text-xs shadow-sm dark:border-amber-500/40 dark:from-amber-950/60 dark:via-orange-950/50 dark:to-rose-950/50 dark:text-amber-100">
              <div className="min-w-0">
                <p className="font-bold text-amber-950 dark:text-amber-100">
                  {t('studio_ai.uploader.pending_project_notice', {
                    defaultValue: 'لديك مشروع معلق غير مكتمل',
                  })}
                </p>
                {hasPendingComposition && (
                  <p className="truncate text-[11px] text-amber-800 dark:text-amber-200/90">
                    {editorState?.composition?.photos?.length
                      ? `${editorState.composition.photos.length} ${t('studio_ai.composition.slides_unit', { defaultValue: 'صور' })}`
                      : ''}
                    {editorState?.composition?.soundName ? ` · 🎵 ${editorState.composition.soundName}` : ''}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasPendingComposition && (
                  <button
                    type="button"
                    onClick={() => {
                      setType('video');
                      setSlideshowStudioOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-amber-700 cursor-pointer"
                  >
                    <span>▶</span>
                    <span>
                      {t('studio_ai.uploader.resume_pending_draft', {
                        defaultValue: 'استكمال المشروع',
                      })}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleResetProject()}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-rose-700 dark:border-rose-500/40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.clear_pending_draft', {
                      defaultValue: 'مسح المشروع والبدء من جديد',
                    })}
                  </span>
                </button>
              </div>
            </div>
          )}

        {/* Standard Video Source Area: Live Camera Studio + Device Upload + Photos+Music Slideshow + AI Video Studio */}
        {type !== 'text' && !preview && !(draftMode && renderRecorder && type === 'video') && (
          type === 'video' ? (
            <div className="famo-studio-modern space-y-3">
              {!cameraStudioOpen && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={draftMode && !localDraftSaved}
                    onClick={() => setCameraStudioOpen(true)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-purple-100 py-3 px-3 text-sm font-semibold text-purple-800 transition hover:bg-purple-200 dark:border dark:border-purple-500/40 dark:bg-purple-950/60 dark:text-purple-100 dark:hover:bg-purple-900/70 cursor-pointer"
                  >
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.record_video_btn')}</span>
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
                    <span className="flex h-full items-center justify-center gap-2 rounded-xl bg-gray-100 py-3 px-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-200 dark:border dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
                      <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t('studio_ai.uploader.upload_video_btn')}</span>
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={draftMode && !localDraftSaved}
                    onClick={() => setSlideshowStudioOpen(true)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 py-3 px-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/45 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/70 cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    <span className="truncate">
                      {t('studio_ai.moment_entry.photos_slideshow_btn', {
                        defaultValue: 'صور + موسيقى',
                      })}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={draftMode && !localDraftSaved}
                    onClick={() => setAiModalOpen(true)}
                    className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 py-2.5 px-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.generate_ai_video_btn')}</span>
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
                    onChange={changeEditorState}
                    onRecorded={handleCameraRecorded}
                    onCancel={() => setCameraStudioOpen(false)}
                    reviewTools={false}
                    mixOnDevice
                    autoOpenCamera
                    compact
                    lockAspectRatio={isShortMode}
                    maxDurationSec={maxDurationSec}
                    maxSizeBytes={draftMode ? RECORDING_STOP_BYTES : MAX_STANDARD_VIDEO_BYTES - 4 * 1024 * 1024}
                    defaultAspectRatio={effectiveStudioAspect}
                    sourceVideoPost={sourceVideoPost}
                    compositionConfig={compositionConfig}
                    onCompositionChange={setCompositionConfig}
                    replyToComment={replyToComment}
                    replyStickerPos={replyStickerPos}
                    onReplyStickerPosChange={setReplyStickerPos}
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
                <div className="rounded-xl border-2 border-dashed border-gray-200 p-8 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-indigo-400 dark:hover:bg-indigo-950/30">
                  <Upload className="mx-auto mb-2 h-8 w-8 text-gray-300 dark:text-slate-500" />
                  <p className="text-sm font-medium text-gray-600 dark:text-slate-200">{t('studio_ai.uploader.upload_photo_btn')}</p>
                  <p className="mt-1 text-xs text-gray-400 dark:text-slate-400">{t('studio_ai.uploader.upload_photo_hint')}</p>
                </div>
              </label>

              <button
                type="button"
                disabled={draftMode && !localDraftSaved}
                onClick={() => setSlideshowStudioOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 px-4 py-2.5 text-xs font-bold text-amber-900 shadow-sm transition hover:brightness-95 dark:border-amber-500/45 dark:from-amber-950/80 dark:via-orange-950/75 dark:to-rose-950/75 dark:text-amber-100 dark:hover:brightness-110 cursor-pointer"
              >
                <ImagePlus className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <span>
                  {t('studio_ai.uploader.photo_tab_slideshow_cta', {
                    defaultValue: 'أو اجمع عدة صور مع موسيقى في فيديو واحد (Photos + Music Slideshow)',
                  })}
                </span>
              </button>
            </div>
          )
        )}

        {/* UNIFIED VIDEO / MOMENT / STORY STUDIO DOCK + FULLSCREEN LAUNCHER */}
        {useCompactStudioDock ? (
          <div
            ref={momentPreviewRef}
            tabIndex={momentLayout ? -1 : undefined}
            aria-label={momentLayout ? t('studio_ai.uploader.saved_preview_aria') : undefined}
            className="famo-studio-modern mb-3 space-y-2.5"
          >
            {/* Current Video Project Header + 1-Tap Full Clear & Start Fresh */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/80">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {t('studio_ai.uploader.current_project_label', {
                  defaultValue: 'مشروع الفيديو الحالي',
                })}
              </span>
              <button
                type="button"
                onClick={() => void handleResetProject()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/70 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t('studio_ai.uploader.clear_pending_draft', {
                    defaultValue: 'مسح المشروع والبدء من جديد',
                  })}
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              {/* Responsive Preview Card matching chosen aspect (16:9 wide, 1:1 square, or 9:16 vertical) */}
              <div
                className={cn(
                  'relative mx-auto w-full shrink-0 overflow-hidden rounded-2xl bg-black shadow-md sm:mx-0',
                  effectiveStudioAspect === '16:9'
                    ? 'max-w-[520px] sm:w-[420px]'
                    : effectiveStudioAspect === '1:1'
                    ? 'max-w-[300px] sm:w-[270px]'
                    : 'max-w-[260px] sm:w-[240px]'
                )}
              >
                {fullscreenEditorOpen ? (
                  <div
                    className={cn(
                      'flex w-full flex-col items-center justify-center gap-3 bg-slate-950 p-4 text-center text-white',
                      effectiveStudioAspect === '16:9'
                        ? 'aspect-video'
                        : effectiveStudioAspect === '1:1'
                        ? 'aspect-square'
                        : 'aspect-[9/16]'
                    )}
                  >
                    <Sparkles className="h-8 w-8 text-fuchsia-400" aria-hidden="true" />
                    <p className="text-xs font-semibold text-white/90">
                      {t('studio_ai.uploader.fullscreen_active_hint', {
                        defaultValue: 'محرر الشاشة الكاملة مفتوح الآن',
                      })}
                    </p>
                  </div>
                ) : (
                  <StudioPreview
                    kind={type === 'video' ? 'video' : 'image'}
                    mediaUrl={preview}
                    videoRef={studioVideoRef}
                    filterPreset={filterPreset}
                    bgPreset={bgPreset}
                    customBgUrl={customBgUrl}
                    arEffects={arEffects}
                    aspectClass={
                      effectiveStudioAspect === '16:9'
                        ? 'aspect-video w-full'
                        : effectiveStudioAspect === '1:1'
                        ? 'aspect-square w-full'
                        : 'aspect-[9/16] w-full'
                    }
                    fit="cover"
                    overlays={textOverlays}
                    selectedOverlayId={selectedOverlayId}
                    onSelectOverlay={setSelectedOverlayId}
                    onMoveOverlay={handleMoveOverlay}
                    onScaleOverlay={handleScaleOverlay}
                    imageLayers={imageLayers}
                    selectedImageId={selectedImageId}
                    onMoveImageLayer={handleMoveImageLayer}
                    onSelectImageLayer={setSelectedImageId}
                    onScaleImageLayer={handleScaleImageLayer}
                    customVideoOverlay={customVideoOverlay}
                    onScaleVideoOverlay={handleScaleVideoOverlay}
                    onMoveCustomVideo={(nx, ny) =>
                      setCustomVideoOverlay((prev) =>
                        prev ? { ...prev, customX: nx, customY: ny } : prev
                      )
                    }
                    sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                    compositionConfig={compositionConfig}
                    onMoveComposition={(nx, ny) =>
                      setCompositionConfig((prev) => ({ ...prev, customX: nx, customY: ny }))
                    }
                    sourceControlRef={sourceControlRef}
                    onSourceStatusChange={setImportedVideoStatus}
                    replyCommentSticker={
                      !bakedVisualsRef.current && replyToComment
                        ? { ...replyToComment, ...replyStickerPos }
                        : null
                    }
                    onMoveReplySticker={(nx, ny) =>
                      setReplyStickerPos((prev) => ({ ...prev, x: nx, y: ny }))
                    }
                    playbackSpeed={playbackSpeed}
                    trimStart={trimStart}
                    trimEnd={trimEnd ?? (videoDuration || undefined)}
                    audioTrack={selectedTrack}
                    audioVolume={audioVolume}
                    mixOriginal={mixOriginal}
                  />
                )}
                <span
                  data-testid="studio-aspect-badge"
                  className="pointer-events-none absolute start-2 top-2 z-10 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm"
                >
                  {effectiveStudioAspect} HD
                </span>
                <button
                  type="button"
                  aria-label={t('studio_ai.uploader.remove_media_aria')}
                  onClick={handleRemoveFile}
                  className="absolute end-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenEditorOpen(true)}
                  className="absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600/95 via-purple-600/95 to-indigo-600/95 py-2 px-3 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:opacity-95"
                >
                  <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.open_fullscreen_editor', {
                      defaultValue: 'تحرير بشاشة كاملة',
                    })}
                  </span>
                </button>
              </div>

              {/* Right/End Column: Pro Tools + Caption */}
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {SHOW_LEGACY_2D_AR_UPLOADER && isProArStudioEnabled() && (
                    <button
                      type="button"
                      onClick={() => {
                        if (enhanceOpen && enhanceTab === 'ar') {
                          setEnhanceOpen(false);
                        } else {
                          setEnhanceTab('ar');
                          setEnhanceOpen(true);
                        }
                      }}
                      className={cn(
                        'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                        enhanceOpen && enhanceTab === 'ar'
                          ? 'border-fuchsia-600 bg-fuchsia-600 text-white'
                          : activeAr
                            ? 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-800 dark:border-fuchsia-500/50 dark:bg-fuchsia-950/60 dark:text-fuchsia-200'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                      )}
                    >
                      <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {t('studio_ai.uploader.tab_ar_effects', { defaultValue: 'AR Effects' })}
                      </span>
                    </button>
                  )}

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
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'filters'
                        ? 'border-purple-600 bg-purple-600 text-white'
                        : filterPreset !== 'none'
                          ? 'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-500/50 dark:bg-purple-950/60 dark:text-purple-200'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'bg'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : bgPreset !== 'none'
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/50 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    )}
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('studio_ai.uploader.tab_backgrounds')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAudioSheetOpen(true)}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                      selectedTrack
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                      'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                      enhanceOpen && enhanceTab === 'text'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : totalOverlayCount > 0
                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-200'
                          : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    )}
                  >
                    <Type className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {t('studio_ai.uploader.tab_layers', { defaultValue: 'طبقات ومقاطع' })}
                      {totalOverlayCount > 0 ? ` (${totalOverlayCount})` : ''}
                    </span>
                  </button>

                  {type === 'video' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (enhanceOpen && enhanceTab === 'voiceover') {
                            setEnhanceOpen(false);
                          } else {
                            setEnhanceTab('voiceover');
                            setEnhanceOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                            enhanceOpen && enhanceTab === 'voiceover'
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : voiceoverRecordedFlag
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/50 dark:bg-indigo-950/60 dark:text-indigo-200'
                                : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                        )}
                      >
                        <Mic className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
                        <span className="truncate">
                          {t('studio_ai.uploader.tab_voiceover', { defaultValue: 'تعليق صوتي 🎙' })}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (enhanceOpen && enhanceTab === 'speed') {
                            setEnhanceOpen(false);
                          } else {
                            setEnhanceTab('speed');
                            setEnhanceOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                          enhanceOpen && enhanceTab === 'speed'
                            ? 'border-cyan-600 bg-cyan-600 text-white'
                            : hasActiveSpeed
                              ? 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-500/50 dark:bg-cyan-950/60 dark:text-cyan-200'
                              : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                        )}
                      >
                        <Gauge className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {t('studio_ai.uploader.tab_speed', { defaultValue: 'السرعة' })}
                          {hasActiveSpeed ? ` (${playbackSpeed}x)` : ''}
                        </span>
                      </button>
                    </>
                  )}

                  {sourceVideoPost?.id && !bakedVisualsRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        if (enhanceOpen && enhanceTab === 'composition') {
                          setEnhanceOpen(false);
                        } else {
                          setEnhanceTab('composition');
                          setEnhanceOpen(true);
                        }
                      }}
                      className={cn(
                        'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                        enhanceOpen && enhanceTab === 'composition'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200'
                      )}
                    >
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {t('studio_ai.uploader.tab_composition', { defaultValue: 'التنسيق (PiP)' })}
                      </span>
                    </button>
                  )}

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
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                          enhanceOpen && enhanceTab === 'trim'
                            ? 'border-gray-900 bg-gray-900 text-white dark:border-indigo-500 dark:bg-indigo-600'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                          'inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition',
                          enhanceOpen && enhanceTab === 'cover'
                            ? 'border-gray-900 bg-gray-900 text-white dark:border-indigo-500 dark:bg-indigo-600'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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

                {/* Caption Input Next to Preview */}
                <div className="space-y-1.5">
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
                    rows={3}
                    dir="auto"
                    className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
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
                      className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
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
                        className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        +
                      </button>
                    )}
                  </div>
                  {tagError && <p role="alert" className="text-[11px] text-red-600">{tagError}</p>}
                </div>
              </div>
            </div>

            {/* Docked Active Tool Panel Below Preview */}
            {enhanceOpen && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                {SHOW_LEGACY_2D_AR_UPLOADER && enhanceTab === 'ar' && (
                  <FaceEffectsPicker compact value={arEffects} onChange={setArEffects} />
                )}

                {enhanceTab === 'filters' && (
                  <FilterPicker compact value={filterPreset} onChange={setFilterPreset} />
                )}

                {enhanceTab === 'composition' && sourceVideoPost?.id && (
                  <CompositionLayoutPicker
                    compact
                    value={compositionConfig}
                    onChange={setCompositionConfig}
                  />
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
                    <StudioOverlaysPanel
                      compact
                      imageLayers={imageLayers}
                      selectedImageId={selectedImageId}
                      onSelectImageId={setSelectedImageId}
                      onChangeImageLayers={setImageLayers}
                      allowVideoLayer={type === 'video'}
                      customVideoOverlay={customVideoOverlay}
                      onChangeCustomVideo={setCustomVideoOverlay}
                      sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                      compositionConfig={compositionConfig}
                      onChangeCompositionConfig={setCompositionConfig}
                      importedVideoStatus={importedVideoStatus}
                      onToggleImportedVideoPlay={() => sourceControlRef.current?.togglePlay?.()}
                      onRestartImportedVideo={() => sourceControlRef.current?.restart?.()}
                      onScrubImportedVideo={(sec) => sourceControlRef.current?.seek?.(sec)}
                      textOverlays={textOverlays}
                      selectedTextId={selectedOverlayId}
                      onSelectTextId={setSelectedOverlayId}
                      onChangeTextOverlays={setTextOverlays}
                    />
                  </div>
                )}

                {(enhanceTab === 'voiceover' || enhanceTab === 'speed' || enhanceTab === 'speed_voice') &&
                  type === 'video' && (
                    <VoiceoverRecorderPanel
                      compact
                      mode={
                        enhanceTab === 'voiceover'
                          ? 'voiceover'
                          : enhanceTab === 'speed'
                            ? 'speed'
                            : 'all'
                      }
                      videoRef={studioVideoRef}
                      trimStart={trimStart}
                      trimEnd={trimEnd ?? (videoDuration || null)}
                      playbackSpeed={playbackSpeed}
                      onPlaybackSpeedChange={setPlaybackSpeed}
                      onVoiceoverRecorded={handleVoiceoverRecorded}
                      mixOriginal={mixOriginal}
                      onMixOriginalChange={setMixOriginal}
                      audioVolume={audioVolume}
                      onAudioVolumeChange={setAudioVolume}
                    />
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
            {/* Standard Media Preview + Live AI Virtual Background & AR Compositing */}
            {type !== 'text' && preview && (
              <div
                ref={momentPreviewRef}
                tabIndex={momentLayout ? -1 : undefined}
                aria-label={momentLayout ? t('studio_ai.uploader.saved_preview_aria') : undefined}
                className={cn(
                  'relative mb-3 overflow-hidden rounded-2xl bg-black transition-all',
                  momentLayout && 'moment-preview'
                )}
              >
                <div className="relative z-[1]">
                  {fullscreenEditorOpen ? (
                    <div className="flex min-h-[220px] w-full flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-white">
                      <Sparkles className="h-8 w-8 text-fuchsia-400" aria-hidden="true" />
                      <p className="text-sm font-semibold text-white/90">
                        {t('studio_ai.uploader.fullscreen_active_hint', {
                          defaultValue: 'محرر الشاشة الكاملة مفتوح الآن',
                        })}
                      </p>
                    </div>
                  ) : showInteractiveStudioPreview ? (
                    <StudioPreview
                      kind={type === 'video' ? 'video' : 'image'}
                      mediaUrl={preview}
                      videoRef={studioVideoRef}
                      filterPreset={filterPreset}
                      bgPreset={bgPreset}
                      customBgUrl={customBgUrl}
                      arEffects={arEffects}
                      aspectClass={
                        effectiveStudioAspect === '16:9'
                          ? 'aspect-video max-w-[560px] mx-auto'
                          : effectiveStudioAspect === '1:1'
                          ? 'aspect-square max-w-[360px] mx-auto'
                          : 'aspect-[9/16] max-w-[320px] mx-auto'
                      }
                      fit="cover"
                      overlays={textOverlays}
                      selectedOverlayId={selectedOverlayId}
                      onSelectOverlay={setSelectedOverlayId}
                      onMoveOverlay={handleMoveOverlay}
                      onScaleOverlay={handleScaleOverlay}
                      imageLayers={imageLayers}
                      selectedImageId={selectedImageId}
                      onMoveImageLayer={handleMoveImageLayer}
                      onSelectImageLayer={setSelectedImageId}
                      onScaleImageLayer={handleScaleImageLayer}
                      customVideoOverlay={customVideoOverlay}
                      onScaleVideoOverlay={handleScaleVideoOverlay}
                      onMoveCustomVideo={(nx, ny) =>
                        setCustomVideoOverlay((prev) =>
                          prev ? { ...prev, customX: nx, customY: ny } : prev
                        )
                      }
                      sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                      compositionConfig={compositionConfig}
                      onMoveComposition={(nx, ny) =>
                        setCompositionConfig((prev) => ({ ...prev, customX: nx, customY: ny }))
                      }
                      sourceControlRef={sourceControlRef}
                      onSourceStatusChange={setImportedVideoStatus}
                      replyCommentSticker={
                        !bakedVisualsRef.current && replyToComment
                          ? { ...replyToComment, ...replyStickerPos }
                          : null
                      }
                      onMoveReplySticker={(nx, ny) =>
                        setReplyStickerPos((prev) => ({ ...prev, x: nx, y: ny }))
                      }
                      playbackSpeed={playbackSpeed}
                      trimStart={trimStart}
                      trimEnd={trimEnd ?? (videoDuration || undefined)}
                      audioTrack={selectedTrack}
                      audioVolume={audioVolume}
                      mixOriginal={mixOriginal}
                    />
                  ) : type === 'photo' ? (
                    <img src={preview} alt={t('studio_ai.uploader.media_preview_alt')} className="max-h-80 w-full object-contain" />
                  ) : (
                    <video
                      src={preview}
                      className="max-h-80 w-full object-contain"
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

                <button
                  type="button"
                  onClick={() => setFullscreenEditorOpen(true)}
                  className="absolute bottom-2.5 start-2.5 z-10 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600/95 via-purple-600/95 to-indigo-600/95 px-3.5 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:opacity-95"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.open_fullscreen_editor', {
                      defaultValue: 'فتح المحرر بشاشة كاملة',
                    })}
                  </span>
                </button>
              </div>
            )}

            {/* Pro Visual Editor Toolbar — Standard Post Mode */}
            {(type === 'photo' || type === 'video') && preview && (
              <div className="mb-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-sky-50/60 via-white to-indigo-50/40 p-3 dark:border-slate-700 dark:from-slate-800/90 dark:via-slate-900 dark:to-indigo-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setEnhanceOpen((v) => !v)}
                    aria-expanded={enhanceOpen}
                    className="inline-flex items-center gap-2 text-start text-xs font-bold text-gray-800 hover:text-indigo-600 focus-visible:outline-none dark:text-slate-100 dark:hover:text-indigo-300"
                  >
                    <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
                    <span>{t('studio_ai.uploader.pro_editor_title')}</span>
                    <ChevronDown
                      className={cn('h-4 w-4 text-gray-500 transition-transform dark:text-slate-400', enhanceOpen && 'rotate-180')}
                      aria-hidden="true"
                    />
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFullscreenEditorOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {t('studio_ai.uploader.open_fullscreen_editor', {
                          defaultValue: 'شاشة كاملة',
                        })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleResetProject()}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {t('studio_ai.uploader.new_project_btn', {
                          defaultValue: 'مشروع جديد',
                        })}
                      </span>
                    </button>

                    {!enhanceOpen && (
                      <button
                        type="button"
                        onClick={() => setAudioSheetOpen(true)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition',
                          selectedTrack
                            ? 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                            : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700'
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
                </div>

                    {selectedTrack && !enhanceOpen && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-white/80 px-2.5 py-1.5 text-xs text-gray-700 dark:border-indigo-500/35 dark:bg-slate-800/90 dark:text-slate-100">
                    <span className="truncate font-medium">
                      🎵 {preferArMeta && selectedTrack.title_ar ? selectedTrack.title_ar : selectedTrack.title} ·{' '}
                      {licenseLabel(selectedTrack.license_type)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTrack(null)}
                      className="text-gray-400 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                      aria-label={t('studio_ai.uploader.remove_music_aria')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {enhanceOpen && (
                  <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                    <div className="flex flex-wrap gap-1.5">
                      {SHOW_LEGACY_2D_AR_UPLOADER && isProArStudioEnabled() && (
                        <button
                          type="button"
                          onClick={() => setEnhanceTab('ar')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                            enhanceTab === 'ar'
                              ? 'bg-fuchsia-600 text-white'
                              : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          )}
                        >
                          <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('studio_ai.uploader.tab_ar_effects', { defaultValue: 'AR Effects' })}
                          {activeAr ? ' •' : ''}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setEnhanceTab('filters')}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          enhanceTab === 'filters'
                            ? 'bg-gray-900 text-white dark:bg-indigo-600'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                            ? 'bg-gray-900 text-white dark:bg-indigo-600'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                            ? 'bg-gray-900 text-white dark:bg-indigo-600'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                        )}
                      >
                        <Type className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('studio_ai.uploader.tab_layers', { defaultValue: 'طبقات ومقاطع' })}
                        {totalOverlayCount > 0 ? ` (${totalOverlayCount})` : ''}
                      </button>

                      {type === 'video' && (
                        <button
                          type="button"
                          onClick={() => setEnhanceTab('speed_voice')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                            enhanceTab === 'speed_voice'
                              ? 'bg-indigo-600 text-white'
                              : hasActiveSpeed
                                ? 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200'
                                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          )}
                        >
                          <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('studio_ai.uploader.tab_speed_voice', { defaultValue: 'سرعة وتعليق 🎙' })}
                          {hasActiveSpeed ? ` (${playbackSpeed}x)` : ''}
                        </button>
                      )}

                      {sourceVideoPost?.id && !bakedVisualsRef.current && (
                        <button
                          type="button"
                          onClick={() => setEnhanceTab('composition')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                            enhanceTab === 'composition'
                              ? 'bg-emerald-600 text-white'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200'
                          )}
                        >
                          <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('studio_ai.uploader.tab_composition', { defaultValue: 'التنسيق (PiP)' })}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setAudioSheetOpen(true)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                          selectedTrack
                            ? 'bg-rose-600 text-white'
                            : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                                ? 'bg-gray-900 text-white dark:bg-indigo-600'
                                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
                                ? 'bg-gray-900 text-white dark:bg-indigo-600'
                                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            )}
                          >
                            <Film className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('studio_ai.uploader.tab_cover')}
                          </button>
                        </>
                      )}
                    </div>

                    {SHOW_LEGACY_2D_AR_UPLOADER && enhanceTab === 'ar' && (
                      <FaceEffectsPicker value={arEffects} onChange={setArEffects} />
                    )}

                    {enhanceTab === 'filters' && (
                      <FilterPicker value={filterPreset} onChange={setFilterPreset} />
                    )}

                    {enhanceTab === 'composition' && sourceVideoPost?.id && (
                      <CompositionLayoutPicker
                        value={compositionConfig}
                        onChange={setCompositionConfig}
                      />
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
                                  stylePreset: 'banner',
                                })
                              }
                              className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-800 transition hover:bg-purple-100"
                            >
                              {t('studio_ai.uploader.badge_banner_btn')}
                            </button>
                          </div>
                        </div>

                        <StudioOverlaysPanel
                          imageLayers={imageLayers}
                          selectedImageId={selectedImageId}
                          onSelectImageId={setSelectedImageId}
                          onChangeImageLayers={setImageLayers}
                          allowVideoLayer={type === 'video'}
                          customVideoOverlay={customVideoOverlay}
                          onChangeCustomVideo={setCustomVideoOverlay}
                          sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                          compositionConfig={compositionConfig}
                          onChangeCompositionConfig={setCompositionConfig}
                          importedVideoStatus={importedVideoStatus}
                          onToggleImportedVideoPlay={() => sourceControlRef.current?.togglePlay?.()}
                          onRestartImportedVideo={() => sourceControlRef.current?.restart?.()}
                          onScrubImportedVideo={(sec) => sourceControlRef.current?.seek?.(sec)}
                          textOverlays={textOverlays}
                          selectedTextId={selectedOverlayId}
                          onSelectTextId={setSelectedOverlayId}
                          onChangeTextOverlays={setTextOverlays}
                        />
                      </div>
                    )}

                    {enhanceTab === 'speed_voice' && type === 'video' && (
                      <VoiceoverRecorderPanel
                        videoRef={studioVideoRef}
                        trimStart={trimStart}
                        trimEnd={trimEnd ?? (videoDuration || null)}
                        playbackSpeed={playbackSpeed}
                        onPlaybackSpeedChange={setPlaybackSpeed}
                        onVoiceoverRecorded={handleLocalAudioImport}
                        mixOriginal={mixOriginal}
                        onMixOriginalChange={setMixOriginal}
                        audioVolume={audioVolume}
                        onAudioVolumeChange={setAudioVolume}
                      />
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

        {/* Standalone Caption & Hashtags (shown when NOT in compact studio preview dock) */}
        {!useCompactStudioDock && (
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
              className="mt-2 w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
            <p className="text-end text-[11px] text-gray-400 dark:text-slate-400">
              {caption.length}/{captionLimit}
            </p>

            <TagsContainer className="mb-2 mt-2">
              {momentLayout && <summary className="cursor-pointer text-xs font-semibold text-gray-600 dark:text-slate-300">{t('studio_ai.uploader.hashtags_optional_summary')}</summary>}
              <label className="text-sm font-medium text-slate-800 dark:text-slate-200" htmlFor="post-hashtags">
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
                  className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-transparent p-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                />
                <button
                  type="button"
                  disabled={!tagDraft.trim()}
                  className="rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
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

        {type === 'video' && preview && !isShortMode && (
          <div
            data-testid="episode-cover-picker"
            className="mt-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 p-3 text-slate-900 dark:border-amber-500/30 dark:bg-slate-800/80 dark:text-slate-100 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-300">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-bold">
                    {preferArMeta ? 'غلاف وصورة مصغرة للحلقة (اختياري)' : 'Episode Cover Thumbnail (Optional)'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {preferArMeta
                      ? 'ارفع صورة مخصصة أو التقط لقطة من الفيديو لتظهر كغلاف عريض 16:9.'
                      : 'Upload a custom image or capture a frame from the video.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={customCoverInputRef}
                  data-testid="episode-cover-upload-input"
                  type="file"
                  accept="image/*"
                  onChange={handleCustomCoverUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => customCoverInputRef.current?.click()}
                  className="rounded-lg border border-amber-400/60 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-50 dark:bg-slate-900 dark:text-amber-200 cursor-pointer"
                >
                  {preferArMeta ? 'رفع صورة غلاف' : 'Upload Cover'}
                </button>
                {videoDuration > 0 && (
                  <button
                    type="button"
                    data-testid="episode-cover-scrubber"
                    onClick={() => setEpisodeCoverScrubOpen((v) => !v)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                  >
                    {preferArMeta
                      ? episodeCoverScrubOpen
                        ? 'إخفاء أداة اللقطة'
                        : 'تحديد لقطة من الفيديو'
                      : 'Pick Video Frame'}
                  </button>
                )}
                {coverBlob && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverBlob(null);
                      setCustomCoverPreviewUrl((prevUrl) => {
                        if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
                        return '';
                      });
                    }}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300"
                  >
                    {preferArMeta ? 'إزالة الغلاف' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            {customCoverPreviewUrl && (
              <div className="aspect-video max-w-[240px] overflow-hidden rounded-xl border border-amber-300/60 bg-black">
                <img src={customCoverPreviewUrl} alt="" className="h-full w-full object-cover" />
              </div>
            )}

            {episodeCoverScrubOpen && videoDuration > 0 && (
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

        {canAttachSeries && (() => {
          const selectedSeriesObj = mySeriesList.find((s) => String(s.id) === String(selectedSeriesId)) || null;
          const existingItems = Array.isArray(selectedSeriesObj?.items) ? selectedSeriesObj.items : [];
          const nextEpisodeNumber = existingItems.length + 1;
          return (
            <div
              data-testid="episode-series-picker"
              className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            >
              <button
                type="button"
                onClick={() => setSeriesOpen((prev) => !prev)}
                aria-expanded={seriesOpen}
                className="flex w-full items-center justify-between gap-2 text-start"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200">
                    <Layers className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">
                      {preferArMeta
                        ? 'ألبوم / سلسلة الحلقات المتصلة (اختياري)'
                        : t('feed_moments.series.uploader_title', {
                            defaultValue: 'Connected Series / Episode Album (Optional)',
                          })}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400" dir="auto">
                      {selectedSeriesObj
                        ? t('feed_moments.series.uploader_selected_summary', {
                            title: selectedSeriesObj.title,
                            part: selectedSeriesPosition || nextEpisodeNumber,
                            defaultValue: `${selectedSeriesObj.title} · Part ${selectedSeriesPosition || nextEpisodeNumber}`,
                          })
                        : t('feed_moments.series.none_selected', {
                            defaultValue: 'Standalone post (no series)',
                          })}
                    </p>
                  </div>
                </div>
                {seriesOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                )}
              </button>

              {seriesOpen && (
                <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
                  {seriesLoading ? (
                    <div className="flex items-center gap-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>{t('feed_moments.post_card.loading', { defaultValue: 'Loading…' })}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSeriesId('');
                            setSelectedSeriesPosition('');
                          }}
                          className={cn(
                            'rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                            !selectedSeriesId
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700'
                          )}
                        >
                          {t('feed_moments.series.none_btn', { defaultValue: 'None' })}
                        </button>
                        {mySeriesList.map((series) => {
                          const active = String(series.id) === String(selectedSeriesId);
                          return (
                            <button
                              key={series.id}
                              type="button"
                              onClick={() => {
                                setSelectedSeriesId(series.id);
                                setSelectedSeriesPosition('');
                              }}
                              className={cn(
                                'inline-flex max-w-[200px] items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                                active
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700'
                              )}
                            >
                              <span className="truncate" dir="auto">{series.title}</span>
                              <span className="opacity-75 tabular-nums">({series.items_count ?? (series.items?.length || 0)})</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setNewSeriesMode((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-full border border-dashed border-indigo-400 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 dark:border-indigo-400/60 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('feed_moments.series.new_btn', { defaultValue: 'New Series' })}</span>
                        </button>
                      </div>

                      {newSeriesMode && (
                        <div className="space-y-2 rounded-xl border border-indigo-200 bg-white p-2.5 dark:border-indigo-500/40 dark:bg-slate-900">
                          <input
                            type="text"
                            maxLength={120}
                            value={newSeriesTitle}
                            onChange={(e) => setNewSeriesTitle(e.target.value)}
                            dir="auto"
                            placeholder={t('feed_moments.series.title_placeholder', {
                              defaultValue: 'Series title (min 2 chars)…',
                            })}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            maxLength={600}
                            value={newSeriesDesc}
                            onChange={(e) => setNewSeriesDesc(e.target.value)}
                            dir="auto"
                            placeholder={t('feed_moments.series.desc_placeholder', {
                              defaultValue: 'Short description (optional)…',
                            })}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setNewSeriesMode(false);
                                setNewSeriesTitle('');
                                setNewSeriesDesc('');
                              }}
                              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {t('feed_moments.post_card.cancel', { defaultValue: 'Cancel' })}
                            </button>
                            <button
                              type="button"
                              disabled={newSeriesTitle.trim().length < 2 || seriesMutating}
                              onClick={() => void handleCreateSeries()}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-45"
                            >
                              {seriesMutating && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                              <span>{t('feed_moments.series.create_btn', { defaultValue: 'Create' })}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {selectedSeriesObj && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {t('feed_moments.series.order_label', {
                                defaultValue: 'Episode order in series',
                              })}
                            </label>
                            <select
                              value={selectedSeriesPosition}
                              onChange={(e) => setSelectedSeriesPosition(e.target.value)}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <option value="">
                                {t('feed_moments.series.append_end', {
                                  part: nextEpisodeNumber,
                                  defaultValue: `End of series (Part ${nextEpisodeNumber})`,
                                })}
                              </option>
                              {Array.from({ length: nextEpisodeNumber }, (_, idx) => idx + 1).map((pos) => (
                                <option key={pos} value={String(pos)}>
                                  {t('feed_moments.series.part_number', {
                                    part: pos,
                                    defaultValue: `Part ${pos}`,
                                  })}
                                </option>
                              ))}
                            </select>
                          </div>

                          {existingItems.length > 0 && (
                            <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
                              {existingItems.map((ep, idx) => (
                                <div
                                  key={String(ep.post_id)}
                                  className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2 py-1 text-xs dark:border-slate-800 dark:bg-slate-800/70"
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200">
                                    {ep.position || idx + 1}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate" dir="auto">
                                    {ep.caption?.trim() ||
                                      t('feed_moments.series.episode_fallback', {
                                        position: ep.position || idx + 1,
                                        defaultValue: `Episode ${ep.position || idx + 1}`,
                                      })}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={seriesMutating || idx === 0}
                                    onClick={() =>
                                      void handleReorderSeriesEpisode(selectedSeriesObj.id, existingItems, idx, -1)
                                    }
                                    aria-label={t('feed_moments.series.move_up_aria', {
                                      defaultValue: 'Move episode up',
                                    })}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                                  >
                                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={seriesMutating || idx === existingItems.length - 1}
                                    onClick={() =>
                                      void handleReorderSeriesEpisode(selectedSeriesObj.id, existingItems, idx, 1)
                                    }
                                    aria-label={t('feed_moments.series.move_down_aria', {
                                      defaultValue: 'Move episode down',
                                    })}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                                  >
                                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {!lockBusinessPage && (
          <BusinessIdentitySelector
            value={selectedBusinessPageId}
            onChange={handleBusinessPageChange}
            compact={useCompactStudioDock}
            className="mt-3 mb-2"
          />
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
                'flex-1 rounded-xl py-2 px-2 text-xs font-medium transition cursor-pointer',
                visibility === v.key
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              )}
            >
              {v.label}
            </button>
          ))}
        </div>

        {/* Publish Timing / Schedule Post */}
        {allowSchedule && (
          <div
            data-testid="post-schedule-section"
            className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5 dark:border-slate-700 dark:bg-slate-800/50"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>{preferArMeta ? 'وقت النشر' : 'Publish Time'}</span>
              </span>
              <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setScheduleEnabled(false)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 transition cursor-pointer',
                    !scheduleEnabled
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  )}
                >
                  {preferArMeta ? 'نشر الآن' : 'Publish Now'}
                </button>
                <button
                  type="button"
                  data-testid="post-schedule-toggle-btn"
                  onClick={() => {
                    if (!scheduleEnabled && !scheduledLocalInput) {
                      setScheduledLocalInput(toLocalDateTimeInputValue(Date.now() + 60 * 60 * 1000));
                    }
                    setScheduleEnabled(true);
                  }}
                  className={cn(
                    'rounded-lg px-2.5 py-1 transition cursor-pointer',
                    scheduleEnabled
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  )}
                >
                  {preferArMeta ? 'جدولة بتاريخ ووقت' : 'Schedule'}
                </button>
              </div>
            </div>

            {scheduleEnabled && (
              <div className="space-y-2">
                <input
                  type="datetime-local"
                  data-testid="post-schedule-datetime-input"
                  value={scheduledLocalInput}
                  min={toLocalDateTimeInputValue(Date.now() + 60 * 1000)}
                  onChange={(e) => setScheduledLocalInput(e.target.value)}
                  className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-amber-500/40 dark:bg-slate-950 dark:text-slate-100"
                  dir="ltr"
                />
                <div className="flex flex-wrap gap-1.5">
                  {buildQuickSchedulePresets(Date.now(), preferArMeta).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setScheduledLocalInput(preset.localValue)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer',
                        scheduledLocalInput === preset.localValue
                          ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {!scheduleValidation.valid ? (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    {scheduleValidation.error === 'past'
                      ? preferArMeta
                        ? 'اختر وقتاً في المستقبل (بعد دقيقة واحدة على الأقل).'
                        : 'Pick a time at least 1 minute in the future.'
                      : scheduleValidation.error === 'too_far'
                        ? preferArMeta
                          ? 'الحد الأقصى للجدولة سنة واحدة (365 يوماً).'
                          : 'Maximum schedule horizon is 365 days.'
                        : preferArMeta
                          ? 'يرجى تحديد تاريخ ووقت صالحين.'
                          : 'Please pick a valid date and time.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-800 dark:text-amber-200">
                    {preferArMeta
                      ? `سيبقى المنشور مخفياً عن المستخدمين ويظهر تلقائياً في: ${new Date(scheduleValidation.iso).toLocaleString(i18n.language)}`
                      : `Hidden from users and auto-visible at: ${new Date(scheduleValidation.iso).toLocaleString(i18n.language)}`}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </fieldset>

      {/* Merge Lock & Interactive Photo+Audio Video Merge Banner (FAMO-000028) */}
      {publishMergeBlockReason && (
        <div
          role="status"
          className="mt-3 space-y-2.5 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 p-3.5 text-xs shadow-sm dark:border-amber-500/50 dark:from-amber-950/75 dark:via-orange-950/70 dark:to-rose-950/70 dark:text-amber-100"
        >
          {publishMergeBlockReason === 'merging_in_progress' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-bold text-amber-950 dark:text-amber-100">
                  <Loader2 className="h-4 w-4 animate-spin text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <span>
                    {mergingPhotoAudio
                      ? t('studio_ai.uploader.merging_photo_audio_pct', {
                          percent: Math.round(photoAudioMergeProgress * 100),
                          defaultValue: `جاري دمج الصورة مع الصوت في فيديو واحد (${Math.round(photoAudioMergeProgress * 100)}%)... النشر متوقف لحين الاكتمال`,
                        })
                      : t('studio_ai.uploader.err_merge_in_progress', {
                          defaultValue: 'جاري دمج الفيديو حالياً — انتظر اكتمال الدمج قبل النشر.',
                        })}
                  </span>
                </span>
                {mergingPhotoAudio && (
                  <button
                    type="button"
                    onClick={() => photoAudioAbortRef.current?.abort()}
                    className="rounded-xl border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/70"
                  >
                    {t('studio_ai.uploader.stop_merge_btn', { defaultValue: 'إيقاف' })}
                  </button>
                )}
              </div>
              {mergingPhotoAudio && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 via-rose-500 to-indigo-600 transition-all duration-150"
                    style={{ width: `${Math.max(5, Math.round(photoAudioMergeProgress * 100))}%` }}
                  />
                </div>
              )}
            </div>
          ) : publishMergeBlockReason === 'unmerged_photo_audio' ? (
            <div className="space-y-2">
              <div>
                <p className="font-bold text-amber-950 dark:text-amber-100">
                  🎬{' '}
                  {t('studio_ai.uploader.merge_photo_audio_title', {
                    defaultValue: 'يجب دمج الصورة مع الصوت كفيديو قبل النشر',
                  })}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-900/90 dark:text-amber-200/90">
                  {t('studio_ai.uploader.merge_photo_audio_desc', {
                    defaultValue:
                      'تم إيقاف النشر مؤقتاً حتى يتم دمج الصورة والموسيقى معاً في فيديو واحد ولا يظهرا منفصلين.',
                  })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleMergePhotoWithAudio()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110 cursor-pointer"
                >
                  <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.merge_photo_audio_cta', {
                      defaultValue: 'دمج الصورة مع الصوت الآن',
                    })}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTrack(null)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t('studio_ai.uploader.remove_audio_publish_photo_btn', {
                    defaultValue: 'إزالة الصوت والنشر كصورة فقط',
                  })}
                </button>
              </div>
            </div>
          ) : publishMergeBlockReason === 'unmerged_photo_video' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-950 dark:text-amber-100">
                {t('studio_ai.uploader.err_merge_before_publish', {
                  defaultValue: 'أكمل دمج الوسائط قبل النشر حتى لا يتم نشر العناصر منفصلة.',
                })}
              </span>
              <button
                type="button"
                onClick={() => void handleBakeBackground()}
                className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 cursor-pointer"
              >
                {t('studio_ai.uploader.merge_photo_audio_cta', {
                  defaultValue: 'دمج وتجهيز الفيديو الآن',
                })}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-950 dark:text-amber-100">
                {t('studio_ai.uploader.err_prepare_music_video')}
              </span>
              <button
                type="button"
                onClick={() => setSlideshowStudioOpen(true)}
                className="rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
              >
                {t('studio_ai.uploader.resume_pending_draft', {
                  defaultValue: 'استكمال المشروع',
                })}
              </button>
            </div>
          )}
        </div>
      )}

      {attemptBlocked && (
        <p role="status" className="mt-3 text-xs text-amber-800 dark:text-amber-300">
          {t('studio_ai.uploader.attempt_blocked_status')}
        </p>
      )}
      {submitError && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-rose-400">
          {submitError}
        </p>
      )}
      {receiptStatus && (
        <p role="status" className="studio-publication-result mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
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
          Boolean(publishMergeBlockReason) ||
          attemptBlocked ||
          localReview ||
          bakingBg ||
          mergingPhotoAudio ||
          (draftMode && (!localDraftSaved || draftTransition)) ||
          (allowSchedule && scheduleEnabled && !scheduleValidation.valid) ||
          (type !== 'text' && !file) ||
          uploading ||
          (type === 'text' && !caption.trim())
        }
        className={cn(
          scheduleEnabled && allowSchedule
            ? 'mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-3 text-sm font-bold text-slate-950 transition hover:opacity-95 disabled:opacity-50'
            : 'mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50',
          momentLayout && 'moment-publish'
        )}
      >
        {uploading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t('studio_ai.uploader.uploading_btn')}
          </>
        ) : allowSchedule && scheduleEnabled ? (
          <>
            <CalendarClock className="h-4 w-4" />
            {preferArMeta ? 'جدولة المنشور' : 'Schedule Post'}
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

    {/* FULLSCREEN IMMERSIVE VIDEO STUDIO EDITOR PORTAL */}
    {fullscreenEditorOpen &&
      preview &&
      (type === 'video' || type === 'photo') &&
      typeof document !== 'undefined' &&
      createPortal(
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-label={t('studio_ai.uploader.fullscreen_studio_aria', {
            defaultValue: 'محرر الفيديو بشاشة كاملة',
          })}
          className="fixed inset-0 z-[85] flex flex-col bg-black text-white select-none"
        >
          {/* Fullscreen Live Video/Image Canvas Matching Final Viewer Display */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
            <div
              className={cn(
                'relative overflow-hidden flex items-center justify-center',
                isShortMode || effectiveStudioAspect === '9:16'
                  ? 'h-full w-full mx-auto max-w-[520px]'
                  : effectiveStudioAspect === '1:1'
                  ? 'w-full max-w-[680px] aspect-square max-h-[84dvh] mx-auto'
                  : 'w-full max-w-5xl aspect-video max-h-[84dvh] mx-auto'
              )}
            >
              <StudioPreview
                fullscreen
                kind={type === 'video' ? 'video' : 'image'}
                mediaUrl={preview}
                videoRef={studioVideoRef}
                filterPreset={filterPreset}
                bgPreset={bgPreset}
                customBgUrl={customBgUrl}
                arEffects={arEffects}
                aspectClass={
                  isShortMode || effectiveStudioAspect === '9:16'
                    ? 'aspect-[9/16] max-w-[320px]'
                    : effectiveStudioAspect === '1:1'
                    ? 'aspect-square w-full'
                    : 'aspect-video w-full'
                }
                fit="cover"
                overlays={textOverlays}
                selectedOverlayId={selectedOverlayId}
                onSelectOverlay={setSelectedOverlayId}
                onMoveOverlay={handleMoveOverlay}
                onScaleOverlay={handleScaleOverlay}
                imageLayers={imageLayers}
                selectedImageId={selectedImageId}
                onMoveImageLayer={handleMoveImageLayer}
                onSelectImageLayer={setSelectedImageId}
                onScaleImageLayer={handleScaleImageLayer}
                customVideoOverlay={customVideoOverlay}
                onScaleVideoOverlay={handleScaleVideoOverlay}
                onMoveCustomVideo={(nx, ny) =>
                  setCustomVideoOverlay((prev) =>
                    prev ? { ...prev, customX: nx, customY: ny } : prev
                  )
                }
                sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                compositionConfig={compositionConfig}
                onMoveComposition={(nx, ny) =>
                  setCompositionConfig((prev) => ({ ...prev, customX: nx, customY: ny }))
                }
                sourceControlRef={sourceControlRef}
                onSourceStatusChange={setImportedVideoStatus}
                replyCommentSticker={
                  !bakedVisualsRef.current && replyToComment
                    ? { ...replyToComment, ...replyStickerPos }
                    : null
                }
                onMoveReplySticker={(nx, ny) =>
                  setReplyStickerPos((prev) => ({ ...prev, x: nx, y: ny }))
                }
                playbackSpeed={playbackSpeed}
                trimStart={trimStart}
                trimEnd={trimEnd ?? (videoDuration || undefined)}
                audioTrack={selectedTrack}
                audioVolume={audioVolume}
                mixOriginal={mixOriginal}
              />
            </div>

            {/* Top Floating Studio Header */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent px-3 pb-6 pt-[max(0.85rem,env(safe-area-inset-top))]">
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenTool('none');
                    setFullscreenEditorOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-black/80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.minimize_fullscreen_btn', {
                      defaultValue: 'تصغير لإعدادات النشر',
                    })}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleResetProject()}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-rose-600/85 px-2.5 py-2 text-[11px] font-bold text-white shadow-sm backdrop-blur-md transition hover:bg-rose-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t('studio_ai.uploader.new_project_btn', {
                      defaultValue: 'مشروع جديد',
                    })}
                  </span>
                </button>
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                {selectedTrack && (
                  <button
                    type="button"
                    onClick={() => setAudioSheetOpen(true)}
                    className="inline-flex max-w-[160px] items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-600/80 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-md"
                  >
                    <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {preferArMeta && selectedTrack.title_ar
                        ? selectedTrack.title_ar
                        : selectedTrack.title}
                    </span>
                  </button>
                )}
                {isShortMode ? (
                  <span className="rounded-full border border-white/20 bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white/90 backdrop-blur-md">
                    9:16
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (videoFormatPreset === 'episode_16_9') {
                        selectVideoFormatPreset('short_9_16', true);
                      } else if (videoFormatPreset === 'short_9_16') {
                        selectVideoFormatPreset('square_1_1', true);
                      } else {
                        selectVideoFormatPreset('episode_16_9', true);
                      }
                    }}
                    className="rounded-full border border-white/25 bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white/95 backdrop-blur-md transition hover:bg-black/85 cursor-pointer"
                    title={t('studio_ai.uploader.toggle_fit_hint', {
                      defaultValue: 'تبديل مقاس الشاشة (16:9 / 9:16 / 1:1)',
                    })}
                  >
                    {effectiveStudioAspect === '16:9'
                      ? '16:9 عريض (حلقة)'
                      : effectiveStudioAspect === '1:1'
                      ? '1:1 مربع'
                      : '9:16 قصير'}
                  </button>
                )}
              </div>
            </div>

            {/* Floating Pro Studio Vertical Tool Rail */}
            <div className="pointer-events-auto absolute end-2.5 top-1/2 z-20 flex max-h-[74dvh] -translate-y-1/2 flex-col gap-1.5 overflow-y-auto py-1">
              {[
                ...(SHOW_LEGACY_2D_AR_UPLOADER && isProArStudioEnabled()
                  ? [
                      {
                        id: 'ar',
                        icon: Crown,
                        label: t('studio_ai.uploader.rail_ar', { defaultValue: 'AR Effects' }),
                        active: activeAr,
                      },
                    ]
                  : []),
                {
                  id: 'filters',
                  icon: Palette,
                  label: t('studio_ai.uploader.tab_filters'),
                  active: filterPreset !== 'none',
                },
                {
                  id: 'bg',
                  icon: Layers,
                  label: t('studio_ai.uploader.tab_backgrounds'),
                  active: bgPreset !== 'none',
                },
                {
                  id: 'music',
                  icon: Music,
                  label: t('studio_ai.uploader.tab_music'),
                  active: Boolean(selectedTrack),
                  onClick: () => setAudioSheetOpen(true),
                },
                ...(type === 'video'
                  ? [
                      {
                        id: 'voiceover',
                        icon: Mic,
                        label: t('studio_ai.uploader.rail_voiceover', {
                          defaultValue: 'تعليق صوتي',
                        }),
                        active: voiceoverRecordedFlag,
                      },
                    ]
                  : []),
                {
                  id: 'text',
                  icon: Type,
                  label: t('studio_ai.uploader.rail_layers', { defaultValue: 'طبقات' }),
                  active: totalOverlayCount > 0,
                },
                ...(type === 'video'
                  ? [
                      {
                        id: 'speed',
                        icon: Gauge,
                        label: t('studio_ai.uploader.rail_speed', {
                          defaultValue: 'السرعة',
                        }),
                        active: hasActiveSpeed,
                      },
                    ]
                  : []),
                ...(sourceVideoPost?.id && !bakedVisualsRef.current
                  ? [
                      {
                        id: 'composition',
                        icon: LayoutGrid,
                        label: t('studio_ai.uploader.rail_composition', { defaultValue: 'التنسيق' }),
                        active: true,
                      },
                    ]
                  : []),
                ...(type === 'video' && videoDuration > 0
                  ? [
                      {
                        id: 'trim',
                        icon: Scissors,
                        label: t('studio_ai.uploader.tab_trim'),
                        active:
                          trimStart > 0.05 ||
                          (trimEnd != null && trimEnd < videoDuration - 0.05),
                      },
                      {
                        id: 'cover',
                        icon: Film,
                        label: t('studio_ai.uploader.tab_cover'),
                        active: Boolean(coverBlob),
                      },
                    ]
                  : []),
              ].map((tool) => {
                const IconComp = tool.icon;
                const isOpen = fullscreenTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      if (tool.onClick) {
                        tool.onClick();
                        return;
                      }
                      setFullscreenTool((prev) => (prev === tool.id ? 'none' : tool.id));
                    }}
                    className={cn(
                      'flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl border px-1.5 py-1.5 text-[10px] font-bold backdrop-blur-md transition',
                      isOpen
                        ? 'border-fuchsia-400 bg-fuchsia-600/90 text-white shadow-lg shadow-fuchsia-900/50'
                        : tool.active
                          ? 'border-amber-300/60 bg-black/70 text-amber-200'
                          : 'border-white/15 bg-black/55 text-white/90 hover:bg-black/80'
                    )}
                  >
                    <IconComp className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="max-w-full truncate">{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Floating Dark-Glass Active Tool Drawer (Keyboard-Safe!) */}
            {fullscreenTool !== 'none' && (
              <div
                style={
                  isKeyboardOpen
                    ? {
                        bottom: `${keyboardHeight + 8}px`,
                        maxHeight: `${Math.max(175, viewportHeight - 66)}px`,
                      }
                    : undefined
                }
                className="pointer-events-auto absolute inset-x-2.5 bottom-20 z-30 mx-auto max-h-[48dvh] max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/94 p-3 text-white shadow-2xl backdrop-blur-xl transition-[bottom,max-height] duration-150"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-fuchsia-300">
                    {fullscreenTool === 'ar'
                      ? t('studio_ai.uploader.tab_ar_effects', { defaultValue: 'مكياج واكسسوارات ومؤثرات AR' })
                      : fullscreenTool === 'filters'
                        ? t('studio_ai.uploader.tab_filters')
                        : fullscreenTool === 'bg'
                          ? t('studio_ai.uploader.tab_backgrounds')
                          : fullscreenTool === 'composition'
                            ? t('studio_ai.uploader.tab_composition', { defaultValue: 'تنسيق الفيديو المستورد (Composition)' })
                            : fullscreenTool === 'text'
                              ? t('studio_ai.uploader.tab_layers', { defaultValue: 'طبقات الصور والفيديو والنصوص' })
                              : fullscreenTool === 'voiceover'
                                ? t('studio_ai.uploader.tab_voiceover', { defaultValue: 'تسجيل تعليق صوتي بالميكروفون 🎙' })
                                : fullscreenTool === 'speed' || fullscreenTool === 'speed_voice'
                                  ? t('studio_ai.uploader.tab_speed', { defaultValue: 'سرعة تشغيل الفيديو ⚡' })
                                  : fullscreenTool === 'trim'
                                    ? t('studio_ai.uploader.tab_trim')
                                    : t('studio_ai.uploader.tab_cover')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFullscreenTool('none')}
                    className="rounded-full bg-white/10 p-1 text-white/80 hover:bg-white/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {SHOW_LEGACY_2D_AR_UPLOADER && fullscreenTool === 'ar' && (
                  <FaceEffectsPicker dark compact value={arEffects} onChange={setArEffects} />
                )}

                {fullscreenTool === 'filters' && (
                  <div className="rounded-xl bg-white p-2 text-slate-900">
                    <FilterPicker compact value={filterPreset} onChange={setFilterPreset} />
                  </div>
                )}

                {fullscreenTool === 'composition' && sourceVideoPost?.id && (
                  <CompositionLayoutPicker
                    dark
                    compact
                    value={compositionConfig}
                    onChange={setCompositionConfig}
                  />
                )}

                {fullscreenTool === 'bg' && (
                  <div className="space-y-2 rounded-xl bg-white p-2.5 text-slate-900">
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
                        <p className="text-[11px] font-semibold text-indigo-700">
                          {t('studio_ai.uploader.baking_progress', { percent: Math.round(bakingProgress * 100) })}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {fullscreenTool === 'text' && (
                  <StudioOverlaysPanel
                    dark
                    compact
                    imageLayers={imageLayers}
                    selectedImageId={selectedImageId}
                    onSelectImageId={setSelectedImageId}
                    onChangeImageLayers={setImageLayers}
                    allowVideoLayer={type === 'video'}
                    customVideoOverlay={customVideoOverlay}
                    onChangeCustomVideo={setCustomVideoOverlay}
                    sourceVideoPost={!bakedVisualsRef.current ? sourceVideoPost : null}
                    compositionConfig={compositionConfig}
                    onChangeCompositionConfig={setCompositionConfig}
                    importedVideoStatus={importedVideoStatus}
                    onToggleImportedVideoPlay={() => sourceControlRef.current?.togglePlay?.()}
                    onRestartImportedVideo={() => sourceControlRef.current?.restart?.()}
                    onScrubImportedVideo={(sec) => sourceControlRef.current?.seek?.(sec)}
                    textOverlays={textOverlays}
                    selectedTextId={selectedOverlayId}
                    onSelectTextId={setSelectedOverlayId}
                    onChangeTextOverlays={setTextOverlays}
                  />
                )}

                {(fullscreenTool === 'voiceover' ||
                  fullscreenTool === 'speed' ||
                  fullscreenTool === 'speed_voice') &&
                  type === 'video' && (
                    <VoiceoverRecorderPanel
                      dark
                      compact
                      mode={
                        fullscreenTool === 'voiceover'
                          ? 'voiceover'
                          : fullscreenTool === 'speed'
                            ? 'speed'
                            : 'all'
                      }
                      videoRef={studioVideoRef}
                      trimStart={trimStart}
                      trimEnd={trimEnd ?? (videoDuration || null)}
                      playbackSpeed={playbackSpeed}
                      onPlaybackSpeedChange={setPlaybackSpeed}
                      onVoiceoverRecorded={handleVoiceoverRecorded}
                      mixOriginal={mixOriginal}
                      onMixOriginalChange={setMixOriginal}
                      audioVolume={audioVolume}
                      onAudioVolumeChange={setAudioVolume}
                    />
                  )}

                {fullscreenTool === 'trim' && type === 'video' && videoDuration > 0 && (
                  <div className="rounded-xl bg-white p-2.5 text-slate-900">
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

                {fullscreenTool === 'cover' && type === 'video' && videoDuration > 0 && (
                  <div className="rounded-xl bg-white p-2.5 text-slate-900">
                    <CoverFramePicker
                      videoUrl={preview}
                      trimStart={trimStart}
                      trimEnd={trimEnd ?? videoDuration}
                      coverTime={coverTime}
                      onChange={handleCoverChange}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Bottom Floating Caption + Done/Continue Bar (Keyboard-Safe!) */}
            <div
              style={
                isKeyboardOpen && fullscreenTool === 'none'
                  ? { bottom: `${keyboardHeight}px` }
                  : undefined
              }
              className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-5 transition-[bottom] duration-150"
            >
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={captionLimit}
                dir="auto"
                placeholder={t('studio_ai.uploader.caption_placeholder')}
                className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-xs text-white placeholder:text-white/60 backdrop-blur-md outline-none focus:border-fuchsia-400"
              />
              <button
                type="button"
                disabled={mergingPhotoAudio}
                onClick={() => {
                  if (publishMergeBlockReason === 'unmerged_photo_audio') {
                    void handleMergePhotoWithAudio().then(() => {
                      setFullscreenTool('none');
                    });
                    return;
                  }
                  setFullscreenTool('none');
                  setFullscreenEditorOpen(false);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition hover:opacity-95 disabled:opacity-60"
              >
                {mergingPhotoAudio ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{Math.round(photoAudioMergeProgress * 100)}%</span>
                  </>
                ) : publishMergeBlockReason === 'unmerged_photo_audio' ? (
                  <>
                    <Film className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {t('studio_ai.uploader.merge_photo_audio_cta', {
                        defaultValue: 'دمج الصورة مع الصوت',
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {t('studio_ai.uploader.done_fullscreen_btn', {
                        defaultValue: 'اعتماد ومتابعة النشر',
                      })}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    {/* Audio Picker, Slideshow Studio & AI Video Studio Modals (outside <form> so nested actions never submit post form) */}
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
      isBusiness={Boolean(isBusiness || selectedBusinessPageId)}
    />

    {slideshowStudioOpen && (
      <DeviceCompositionEditor
        initialEditorState={editorState}
        commitEditorState={changeEditorState}
        draftSaved={localDraftSaved}
        onBusyChange={setSlideshowBusy}
        onCancel={() => setSlideshowStudioOpen(false)}
        onCommit={handleCameraRecorded}
      />
    )}

    <AiVideoGeneratorModal
      open={aiModalOpen}
      onOpenChange={setAiModalOpen}
      defaultAspectRatio={effectiveStudioAspect}
      lockAspectRatio={isShortMode}
      bypassVipGate={isAdminOperation}
      initialPrompt={initialAiPrompt}
      onGenerated={handleAiVideoGenerated}
    />
    </>
  );
}

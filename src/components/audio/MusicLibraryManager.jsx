import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Bookmark,
  Check,
  Flag,
  Globe,
  Headphones,
  Loader2,
  Lock,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  AUDIO_CATEGORIES,
  AUDIO_FILE_ACCEPT,
  MAX_AUDIO_UPLOAD_MB,
  MAX_SHORT_CLIP_SECONDS,
  POST_AUDIO_CATEGORIES,
  SharedAudioPreview,
  categoryLabel,
  deleteMyAudioTrack,
  deriveTitleFromFileName,
  detectAudioFileDuration,
  fetchAudioLibrary,
  formatFileSizeMb,
  formatTrackDuration,
  licenseLabel,
  publishAudioTrackToGlobal,
  toggleSaveAudioTrack,
  trackDisplayTitle,
  uploadAndRegisterAudioTrack,
  validateAudioUploadFile,
} from '@/lib/audioLibraryClient';

export default function MusicLibraryManager({
  surface = 'all', // 'rooms' | 'live' | 'posts' | 'all'
  variant = 'dark', // 'dark' | 'light'
  isBusiness = false,
  canUsePrimaryAction = true,
  primaryActionLabel = null,
  primaryActiveLabel = null,
  activeTrackId = null,
  activeTrackUrl = null,
  isPrimaryPlaying = false,
  onPrimaryAction = null,
  onAddToQueue = null,
  queuedUrls = null,
  addingQueueUrl = null,
  onReportTrack = null,
  onTracksLoaded = null,
  onTrackUploaded = null,
  onUploadOpenChange = null,
  previewVolume = 0.85,
  onBeforePreview = null,
  defaultTab = 'global',
}) {
  const { t, i18n } = useTranslation();
  const isDark = variant !== 'light';
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const [scopeTab, setScopeTab] = useState(defaultTab === 'mine' ? 'mine' : 'global');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Preview state
  const [previewId, setPreviewId] = useState(null);
  const previewRef = useRef(null);
  const mountedRef = useRef(true);
  const reqCounterRef = useRef(0);

  // Per-track action busy states
  const [savingIds, setSavingIds] = useState(() => new Set());
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Publish-to-global inline drawer state
  const [publishTarget, setPublishTarget] = useState(null);
  const [publishSourceInput, setPublishSourceInput] = useState('');
  const [publishArtistInput, setPublishArtistInput] = useState('');
  const [publishingBusy, setPublishingBusy] = useState(false);

  // Upload drawer/modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState('');
  const [uploadDurationSec, setUploadDurationSec] = useState(0);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadOriginalSource, setUploadOriginalSource] = useState('');
  const [uploadCategory, setUploadCategory] = useState('community');
  const [uploadVisibility, setUploadVisibility] = useState('personal');
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  if (!previewRef.current) {
    previewRef.current = new SharedAudioPreview();
  }

  useEffect(() => {
    mountedRef.current = true;
    const preview = previewRef.current;
    const unsub = preview.subscribe((id) => {
      if (mountedRef.current) setPreviewId(id);
    });
    return () => {
      mountedRef.current = false;
      unsub();
      preview.destroy();
    };
  }, []);

  useEffect(() => {
    previewRef.current?.setVolume(previewVolume);
  }, [previewVolume]);

  useEffect(() => {
    return () => {
      if (uploadPreviewUrl) {
        try {
          URL.revokeObjectURL(uploadPreviewUrl);
        } catch {
          // Ignore revoke error
        }
      }
    };
  }, [uploadPreviewUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, search ? 240 : 0);
    return () => clearTimeout(timer);
  }, [search]);

  const categories = useMemo(
    () => (surface === 'posts' ? POST_AUDIO_CATEGORIES : AUDIO_CATEGORIES),
    [surface]
  );

  const onTracksLoadedRef = useRef(onTracksLoaded);
  onTracksLoadedRef.current = onTracksLoaded;
  const onUploadOpenChangeRef = useRef(onUploadOpenChange);
  onUploadOpenChangeRef.current = onUploadOpenChange;
  const tRef = useRef(t);
  tRef.current = t;

  const setUploadDrawerOpen = useCallback((nextVal) => {
    setUploadOpen((prev) => {
      const resolved = typeof nextVal === 'function' ? nextVal(prev) : Boolean(nextVal);
      if (resolved !== prev) {
        onUploadOpenChangeRef.current?.(resolved);
      }
      return resolved;
    });
  }, []);

  const loadTracks = useCallback(async () => {
    const reqId = ++reqCounterRef.current;
    setLoading(true);
    setErrorMsg('');

    const res = await fetchAudioLibrary({
      scope: scopeTab === 'mine' ? 'mine' : 'global',
      search: debouncedSearch,
      category,
      surface,
      commercialOnly: isBusiness && scopeTab !== 'mine',
      limit: 100,
      offset: 0,
    });

    if (!mountedRef.current || reqId !== reqCounterRef.current) return;

    if (res.error && (!res.tracks || res.tracks.length === 0)) {
      setErrorMsg(
        tRef.current('music_lib.errors.load_failed', {
          defaultValue: 'Could not load audio library right now.',
        })
      );
      setTracks([]);
    } else {
      const nextTracks = Array.isArray(res.tracks) ? res.tracks : [];
      setTracks(nextTracks);
      onTracksLoadedRef.current?.(nextTracks, scopeTab);
    }
    setLoading(false);
  }, [scopeTab, debouncedSearch, category, surface, isBusiness]);

  useEffect(() => {
    void loadTracks();
  }, [loadTracks]);

  const handleTogglePreview = async (track) => {
    setErrorMsg('');
    if (onBeforePreview) {
      await Promise.resolve(onBeforePreview()).catch(() => {});
    }
    await previewRef.current?.toggle(track, previewVolume);
  };

  const handlePrimaryClick = (track) => {
    previewRef.current?.stop();
    onPrimaryAction?.(track, tracks);
  };

  const handleToggleImport = async (track) => {
    if (!track?.id || track.isBuiltIn) return;
    setSavingIds((prev) => new Set(prev).add(track.id));
    setErrorMsg('');
    setNoticeMsg('');

    const res = await toggleSaveAudioTrack(track.id);
    if (!mountedRef.current) return;

    setSavingIds((prev) => {
      const next = new Set(prev);
      next.delete(track.id);
      return next;
    });

    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }

    if (scopeTab === 'mine' && !res.saved && !track.is_owned_by_me) {
      setTracks((prev) => prev.filter((item) => item.id !== track.id));
      setNoticeMsg(
        t('music_lib.notices.removed_from_mine', {
          defaultValue: 'Removed from My Library.',
        })
      );
      return;
    }

    setTracks((prev) =>
      prev.map((item) =>
        item.id === track.id
          ? { ...item, is_saved_by_me: res.saved, save_count: res.saveCount }
          : item
      )
    );

    setNoticeMsg(
      res.saved
        ? t('music_lib.notices.imported_to_mine', {
            defaultValue: 'Imported to My Library!',
          })
        : t('music_lib.notices.removed_from_mine', {
            defaultValue: 'Removed from My Library.',
          })
    );
  };

  const openPublishDrawer = (track) => {
    setPublishTarget(track);
    setPublishSourceInput(track.original_source || track.artist_name || '');
    setPublishArtistInput(track.artist_name || '');
    setErrorMsg('');
    setNoticeMsg('');
  };

  const handleConfirmPublishToGlobal = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (e?.stopPropagation) e.stopPropagation();
    if (!publishTarget?.id) return;
    setPublishingBusy(true);
    setErrorMsg('');

    const res = await publishAudioTrackToGlobal({
      trackId: publishTarget.id,
      originalSource: publishSourceInput.trim() || publishArtistInput.trim(),
      artistName: publishArtistInput.trim() || publishSourceInput.trim(),
    });

    if (!mountedRef.current) return;
    setPublishingBusy(false);

    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }

    setTracks((prev) =>
      prev.map((item) =>
        item.id === publishTarget.id
          ? {
              ...item,
              visibility: res.track?.visibility || (res.pending_review ? 'personal' : 'global'),
              global_review_status: res.global_review_status || (res.pending_review ? 'pending' : 'approved'),
              original_source:
                publishSourceInput.trim() || item.original_source,
              artist_name: publishArtistInput.trim() || item.artist_name,
            }
          : item
      )
    );
    setPublishTarget(null);
    setNoticeMsg(
      res.pending_review
        ? isRtl
          ? 'تم إرسال طلبك للإدارة لمراجعة حقوق الملكية قبل النشر العام.'
          : 'Your request was sent to Admin for copyright review before global publishing.'
        : t('music_lib.notices.published_to_global', {
            defaultValue: 'Shared to Global Library with your publisher credit!',
          })
    );
  };

  const handleDeleteOwnedTrack = async (track) => {
    if (!track?.id) return;
    setDeletingId(track.id);
    setErrorMsg('');
    previewRef.current?.stop();

    const res = await deleteMyAudioTrack(track.id);
    if (!mountedRef.current) return;
    setDeletingId(null);
    setConfirmDeleteId(null);

    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }

    setTracks((prev) => prev.filter((item) => item.id !== track.id));
    setNoticeMsg(
      t('music_lib.notices.track_deleted', {
        defaultValue: 'Audio track deleted.',
      })
    );
  };

  const resetUploadModal = useCallback(() => {
    if (uploadPreviewUrl) {
      try {
        URL.revokeObjectURL(uploadPreviewUrl);
      } catch {
        // Ignore
      }
    }
    setUploadFile(null);
    setUploadPreviewUrl('');
    setUploadDurationSec(0);
    setUploadTitle('');
    setUploadOriginalSource('');
    setUploadCategory(surface === 'posts' ? 'arabic' : 'community');
    setUploadVisibility('personal');
    setCopyrightConfirmed(false);
    setUploadProgress(0);
    setUploadError('');
    setDragActive(false);
  }, [uploadPreviewUrl, surface]);

  const handleFileChosen = async (file) => {
    if (!file) return;
    setUploadError('');
    const check = validateAudioUploadFile(file);
    if (!check.valid) {
      setUploadError(check.error);
      return;
    }

    if (uploadPreviewUrl) {
      try {
        URL.revokeObjectURL(uploadPreviewUrl);
      } catch {
        // Ignore
      }
    }

    let nextPreview = '';
    try {
      nextPreview = URL.createObjectURL(file);
    } catch {
      nextPreview = '';
    }

    setUploadFile(file);
    setUploadPreviewUrl(nextPreview);
    setCopyrightConfirmed(true);
    if (!uploadTitle.trim()) {
      setUploadTitle(deriveTitleFromFileName(file.name));
    }

    const dur = await detectAudioFileDuration(file, 30);
    if (mountedRef.current) {
      setUploadDurationSec(dur);
    }
  };

  const handleUploadSubmit = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (e?.stopPropagation) e.stopPropagation();
    if (!uploadFile) {
      setUploadError(
        t('music_lib.errors.select_file', {
          defaultValue: 'Please select an audio file to upload.',
        })
      );
      return;
    }
    if (uploadCategory !== 'podcast' && uploadDurationSec > MAX_SHORT_CLIP_SECONDS + 5) {
      setUploadError(
        isRtl
          ? 'الحد الأقصى لمقاطع الأغاني والصوتيات المرفوعة هو 60 ثانية فقط حمايةً لحقوق النشر. اختر فئة بودكاست للتسجيلات الأصلية أو قص المقطع.'
          : 'Uploaded music clips are capped at 60 seconds for copyright protection. Choose Podcast for original recordings or trim the clip.'
      );
      return;
    }
    if (!uploadTitle.trim()) {
      setUploadError(
        t('music_lib.errors.title_required', {
          defaultValue: 'Please enter a title for the song or sound.',
        })
      );
      return;
    }
    if (uploadVisibility === 'global' && !uploadOriginalSource.trim()) {
      setUploadError(
        t('music_lib.errors.source_required_for_global', {
          defaultValue: 'Please enter the Original Artist / Source when sharing to Global Library.',
        })
      );
      return;
    }
    if (!copyrightConfirmed) {
      setUploadError(
        t('music_lib.errors.confirm_rights', {
          defaultValue: 'Please confirm that you have the rights to upload this audio.',
        })
      );
      return;
    }

    setUploading(true);
    setUploadError('');
    setUploadProgress(0.04);
    previewRef.current?.stop();

    const res = await uploadAndRegisterAudioTrack({
      file: uploadFile,
      title: uploadTitle.trim(),
      artistName: uploadOriginalSource.trim(),
      originalSource: uploadOriginalSource.trim(),
      visibility: uploadVisibility,
      category: uploadCategory,
      onProgress: (p) => {
        if (mountedRef.current) setUploadProgress(p);
      },
    });

    if (!mountedRef.current) return;
    setUploading(false);

    if (!res.success || !res.track) {
      setUploadError(
        res.error ||
          t('music_lib.errors.upload_failed', {
            defaultValue: 'Failed to upload audio file.',
          })
      );
      return;
    }

    const createdTrack = res.track;
    resetUploadModal();
    setUploadDrawerOpen(false);
    setScopeTab('mine');
    setTracks((prev) => {
      const rest = prev.filter((item) => item.id !== createdTrack.id);
      const next = [createdTrack, ...rest];
      onTracksLoadedRef.current?.(next, 'mine');
      return next;
    });
    setNoticeMsg(
      createdTrack.visibility === 'global'
        ? t('music_lib.notices.uploaded_global', {
            defaultValue: 'Song uploaded to My Library & shared in Global Library!',
          })
        : t('music_lib.notices.uploaded_personal', {
            defaultValue: 'Song uploaded to My Library!',
          })
    );
    onTrackUploaded?.(createdTrack);
  };

  const defaultPrimaryText = useMemo(() => {
    if (primaryActionLabel) return primaryActionLabel;
    if (surface === 'posts') {
      return t('music_lib.actions.use_sound', { defaultValue: 'Use' });
    }
    if (surface === 'live') {
      return t('music_lib.actions.broadcast_play', { defaultValue: 'Play Live' });
    }
    return t('music_lib.actions.play', { defaultValue: 'Play' });
  }, [primaryActionLabel, surface, t]);

  const defaultPrimaryActiveText = useMemo(() => {
    if (primaryActiveLabel) return primaryActiveLabel;
    if (surface === 'posts') {
      return t('music_lib.actions.selected', { defaultValue: 'Selected' });
    }
    return isPrimaryPlaying
      ? t('music_lib.actions.pause', { defaultValue: 'Pause' })
      : t('music_lib.actions.play', { defaultValue: 'Play' });
  }, [primaryActiveLabel, surface, isPrimaryPlaying, t]);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex flex-col flex-1 min-h-0 w-full overflow-hidden"
    >
      {/* Top 2-Tier Tabs + Prominent Upload Button */}
      <div
        className={`px-3 pt-2 pb-2 flex items-center gap-1.5 shrink-0 border-b ${
          isDark ? 'border-white/10' : 'border-gray-200'
        }`}
      >
        <div
          className={`flex items-center p-0.5 rounded-xl flex-1 min-w-0 ${
            isDark ? 'bg-white/5 border border-white/10' : 'bg-gray-100 border border-gray-200'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setScopeTab('mine');
              setConfirmDeleteId(null);
              if (uploadOpen) setUploadDrawerOpen(false);
            }}
            className={`flex-1 min-w-0 py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
              !uploadOpen && scopeTab === 'mine'
                ? isDark
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'bg-rose-500 text-white shadow-sm'
                : isDark
                  ? 'text-white/75 hover:text-white'
                  : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {t('music_lib.tabs.my_library', { defaultValue: 'My Library' })}
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setScopeTab('global');
              setConfirmDeleteId(null);
              if (uploadOpen) setUploadDrawerOpen(false);
            }}
            className={`flex-1 min-w-0 py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
              !uploadOpen && scopeTab === 'global'
                ? isDark
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'bg-rose-500 text-white shadow-sm'
                : isDark
                  ? 'text-white/75 hover:text-white'
                  : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {t('music_lib.tabs.global_library', { defaultValue: 'Global Library' })}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setErrorMsg('');
            setNoticeMsg('');
            setPublishTarget(null);
            setUploadDrawerOpen((prev) => !prev);
          }}
          className={`py-1.5 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1 shrink-0 transition cursor-pointer shadow-sm ${
            uploadOpen
              ? isDark
                ? 'bg-white/20 text-white'
                : 'bg-gray-900 text-white'
              : isDark
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950'
                : 'bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600 text-white'
          }`}
        >
          {uploadOpen ? <X className="w-3.5 h-3.5 shrink-0" /> : <Upload className="w-3.5 h-3.5 shrink-0" />}
          <span className="whitespace-nowrap">
            {uploadOpen
              ? t('music_lib.common.close', { defaultValue: 'Close' })
              : surface === 'posts'
                ? t('music_lib.upload.open_btn_sound', { defaultValue: '+ Upload Sound' })
                : t('music_lib.upload.open_btn_song', { defaultValue: '+ Upload Song' })}
          </span>
        </button>
      </div>

      {/* Upload Song / Sound Dedicated Full-Panel View */}
      {uploadOpen ? (
        <div
          role="region"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target?.tagName === 'INPUT') {
              e.preventDefault();
              e.stopPropagation();
              if (!uploading && uploadFile) {
                void handleUploadSubmit(e);
              }
            }
          }}
          className={`flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 ${
            isDark ? 'bg-slate-950/90 text-white' : 'bg-gray-50/70 text-gray-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Upload
                className={`w-4 h-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-rose-500'}`}
              />
              <h5 className="text-xs font-bold truncate">
                {t('music_lib.upload.modal_title', {
                  defaultValue: 'Upload Song or Sound',
                })}
              </h5>
            </div>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                isDark ? 'bg-white/10 text-white/70' : 'bg-gray-200 text-gray-700'
              }`}
            >
              {t('music_lib.upload.max_size_badge', {
                defaultValue: 'Max {{maxMb}} MB',
                maxMb: MAX_AUDIO_UPLOAD_MB,
              })}
            </span>
          </div>

          <div
            data-testid="audio-copyright-policy-notice"
            className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
              isDark
                ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <strong className="block font-extrabold mb-0.5">
              {isRtl ? 'سياسة الأغاني وحقوق النشر:' : 'Audio & Copyright Policy:'}
            </strong>
            <span>
              {isRtl
                ? 'تُحفظ المقاطع المرفوعة في مكتبتك الخاصة بحد أقصى 60 ثانية للمقطع، ولا تُنشر للمكتبة العامة إلا بعد مراجعة واعتماد الإدارة. مكتبة فامو الرسمية متاحة بالكامل بدون حد مدة.'
                : 'User uploads stay private in My Library (max 60s per clip). Global publishing requires admin copyright review. Official Famo tracks are fully licensed.'}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept={AUDIO_FILE_ACCEPT}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileChosen(f);
              e.target.value = '';
            }}
          />

          {/* File Dropzone / Picker */}
          <div
            role="button"
            tabIndex={0}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = e.dataTransfer?.files?.[0];
              if (dropped) void handleFileChosen(dropped);
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!uploading) fileInputRef.current?.click();
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                e.preventDefault();
                e.stopPropagation();
                fileInputRef.current?.click();
              }
            }}
            className={`p-3 rounded-xl border-2 border-dashed text-center cursor-pointer transition ${
              dragActive
                ? isDark
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-rose-500 bg-rose-50'
                : isDark
                  ? 'border-white/20 hover:border-emerald-400/60 bg-white/5'
                  : 'border-gray-300 hover:border-rose-400 bg-white'
            }`}
          >
            {uploadFile ? (
              <div className="space-y-1">
                <p className="text-xs font-semibold truncate">{uploadFile.name}</p>
                <p className={`text-[11px] ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
                  {formatFileSizeMb(uploadFile.size)}
                  {uploadDurationSec > 0 ? ` • ${formatTrackDuration(uploadDurationSec)}` : ''}
                </p>
                {uploadCategory !== 'podcast' && uploadDurationSec > MAX_SHORT_CLIP_SECONDS + 5 && (
                  <p className="text-[11px] font-bold text-rose-500">
                    {isRtl
                      ? 'تجاوز الحد المسموح (60 ثانية) — يرجى قص المقطع قبل الرفع.'
                      : 'Exceeds 60s short-clip limit — please trim before uploading.'}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1 py-1">
                <p className="text-xs font-semibold">
                  {t('music_lib.upload.dropzone_prompt', {
                    defaultValue: 'Tap to choose an audio file or drag & drop here',
                  })}
                </p>
                <p className={`text-[10px] ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
                  {t('music_lib.upload.formats_hint', {
                    defaultValue: 'MP3, WAV, M4A, AAC, OGG, WebM (up to {{maxMb}} MB)',
                    maxMb: MAX_AUDIO_UPLOAD_MB,
                  })}
                </p>
              </div>
            )}
          </div>

          {/* In-Modal Audio Preview */}
          {uploadPreviewUrl && (
            <div onClick={(e) => e.stopPropagation()}>
              <audio
                controls
                preload="metadata"
                src={uploadPreviewUrl}
                className="w-full h-9 rounded-lg"
              />
            </div>
          )}

          {/* Title + Original Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${isDark ? 'text-white/80' : 'text-gray-700'}`}>
                {t('music_lib.upload.title_label', { defaultValue: 'Song / Sound Title *' })}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                disabled={uploading}
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder={t('music_lib.upload.title_placeholder', {
                  defaultValue: 'Enter track title...',
                })}
                className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                  isDark
                    ? 'bg-white/10 border-white/15 text-white placeholder:text-white/40 focus:border-emerald-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder:text-gray-400 focus:border-rose-500'
                }`}
              />
            </div>

            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${isDark ? 'text-white/80' : 'text-gray-700'}`}>
                {t('music_lib.upload.original_source_label', {
                  defaultValue: 'Original Artist / Source',
                })}
                {uploadVisibility === 'global' ? ' *' : ''}
              </label>
              <input
                type="text"
                maxLength={120}
                disabled={uploading}
                value={uploadOriginalSource}
                onChange={(e) => setUploadOriginalSource(e.target.value)}
                placeholder={t('music_lib.upload.original_source_placeholder', {
                  defaultValue: 'Artist name or original source...',
                })}
                className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                  isDark
                    ? 'bg-white/10 border-white/15 text-white placeholder:text-white/40 focus:border-emerald-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder:text-gray-400 focus:border-rose-500'
                }`}
              />
            </div>
          </div>

          {/* Category Selector */}
          <div className="space-y-1">
            <span className={`block text-[11px] font-semibold ${isDark ? 'text-white/80' : 'text-gray-700'}`}>
              {t('music_lib.upload.category_label', { defaultValue: 'Category' })}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {categories
                .filter((c) => c.id !== 'all')
                .map((cat) => {
                  const active = uploadCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={uploading}
                      onClick={() => setUploadCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-rose-500 text-white'
                          : isDark
                            ? 'bg-white/10 text-white/75 hover:bg-white/15'
                            : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {categoryLabel(cat.id)}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Visibility Toggle: Private in My Library vs Public in Global Library */}
          <div className="space-y-1.5">
            <span className={`block text-[11px] font-semibold ${isDark ? 'text-white/80' : 'text-gray-700'}`}>
              {t('music_lib.upload.visibility_label', { defaultValue: 'Library Visibility' })}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadVisibility('personal')}
                className={`p-2.5 rounded-xl border text-start flex items-start gap-2 transition cursor-pointer ${
                  uploadVisibility === 'personal'
                    ? isDark
                      ? 'bg-emerald-500/20 border-emerald-400 text-white'
                      : 'bg-rose-50 border-rose-500 text-gray-900'
                    : isDark
                      ? 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold">
                    {t('music_lib.upload.visibility_personal_title', {
                      defaultValue: 'Private in My Library',
                    })}
                  </div>
                  <div className={`text-[10px] ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
                    {t('music_lib.upload.visibility_personal_desc', {
                      defaultValue: 'Only visible to you for your rooms, live streams & videos',
                    })}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadVisibility('global')}
                className={`p-2.5 rounded-xl border text-start flex items-start gap-2 transition cursor-pointer ${
                  uploadVisibility === 'global'
                    ? isDark
                      ? 'bg-emerald-500/20 border-emerald-400 text-white'
                      : 'bg-rose-50 border-rose-500 text-gray-900'
                    : isDark
                      ? 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Globe className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold">
                    {t('music_lib.upload.visibility_global_title', {
                      defaultValue: 'Public in Global Library',
                    })}
                  </div>
                  <div className={`text-[10px] ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
                    {t('music_lib.upload.visibility_global_desc', {
                      defaultValue: 'Available to everyone with your Original Publisher credit',
                    })}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Copyright Responsibility Confirmation */}
          <label className="flex items-start gap-2 text-[11px] cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={uploading}
              checked={copyrightConfirmed}
              onChange={(e) => setCopyrightConfirmed(e.target.checked)}
              className="mt-0.5 rounded accent-emerald-500"
            />
            <span className={isDark ? 'text-white/75' : 'text-gray-700'}>
              {t('music_lib.upload.copyright_confirm', {
                defaultValue:
                  'I confirm that I own or hold valid permission to upload and use this audio on Famo.',
              })}
            </span>
          </label>

          {/* Upload Progress Bar */}
          {uploading && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span>
                  {t('music_lib.upload.uploading_progress', {
                    defaultValue: 'Uploading & registering audio...',
                  })}
                </span>
                <span className="tabular-nums font-bold">{Math.round(uploadProgress * 100)}%</span>
              </div>
              <div
                className={`w-full h-2 rounded-full overflow-hidden ${
                  isDark ? 'bg-white/10' : 'bg-gray-200'
                }`}
              >
                <div
                  className={`h-full transition-all duration-200 ${
                    isDark ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.max(5, Math.round(uploadProgress * 100))}%` }}
                />
              </div>
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-300 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span className={isDark ? 'text-rose-200' : 'text-rose-700'}>{uploadError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={uploading}
              onClick={(e) => {
                e.stopPropagation();
                resetUploadModal();
                setUploadDrawerOpen(false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                isDark
                  ? 'bg-white/10 hover:bg-white/15 text-white/80'
                  : 'bg-gray-200 hover:bg-gray-300 text-gray-800'
              }`}
            >
              {t('music_lib.common.cancel', { defaultValue: 'Cancel' })}
            </button>
            <button
              type="button"
              disabled={uploading || !uploadFile}
              onClick={(e) => void handleUploadSubmit(e)}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                isDark
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-rose-500 hover:bg-rose-600 text-white'
              }`}
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>
                {uploading
                  ? t('music_lib.upload.uploading_btn', { defaultValue: 'Uploading...' })
                  : t('music_lib.upload.submit_btn', { defaultValue: 'Save & Upload' })}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Share Private Track to Global Library Inline Drawer */}
          {publishTarget && (
            <div
              role="region"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target?.tagName === 'INPUT') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!publishingBusy) void handleConfirmPublishToGlobal(e);
                }
              }}
              className={`mx-3 mt-2 p-3 rounded-2xl border space-y-2.5 shrink-0 ${
                isDark
                  ? 'bg-slate-950 border-sky-400/40 text-white'
                  : 'bg-sky-50 border-sky-200 text-gray-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5 truncate">
                  <Globe className={`w-4 h-4 shrink-0 ${isDark ? 'text-sky-400' : 'text-sky-600'}`} />
                  <span className="truncate">
                    {t('music_lib.publish.title', {
                      defaultValue: 'Share to Global Library: {{title}}',
                      title: trackDisplayTitle(publishTarget, i18n.language),
                    })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setPublishTarget(null)}
                  className={isDark ? 'text-white/60 hover:text-white' : 'text-gray-500 hover:text-gray-900'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className={`text-[11px] ${isDark ? 'text-white/65' : 'text-gray-600'}`}>
                {t('music_lib.publish.description', {
                  defaultValue:
                    'Your name and @username will appear as Original Publisher alongside the Original Source credit.',
                })}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={publishSourceInput}
                  onChange={(e) => setPublishSourceInput(e.target.value)}
                  placeholder={t('music_lib.upload.original_source_placeholder', {
                    defaultValue: 'Original Artist / Source *',
                  })}
                  className={`px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                    isDark
                      ? 'bg-white/10 border-white/15 text-white placeholder:text-white/45'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                />
                <input
                  type="text"
                  value={publishArtistInput}
                  onChange={(e) => setPublishArtistInput(e.target.value)}
                  placeholder={t('music_lib.publish.artist_placeholder', {
                    defaultValue: 'Performer / Artist (optional)',
                  })}
                  className={`px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                    isDark
                      ? 'bg-white/10 border-white/15 text-white placeholder:text-white/45'
                      : 'bg-white border-gray-300 text-gray-900'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPublishTarget(null)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    isDark ? 'bg-white/10 text-white/80' : 'bg-gray-200 text-gray-800'
                  }`}
                >
                  {t('music_lib.common.cancel', { defaultValue: 'Cancel' })}
                </button>
                <button
                  type="button"
                  disabled={publishingBusy}
                  onClick={(e) => void handleConfirmPublishToGlobal(e)}
                  className="px-3.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {publishingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {t('music_lib.publish.confirm_btn', { defaultValue: 'Publish Globally' })}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Search & Category Filter Pills */}
          <div className="px-3 pt-2 pb-1.5 space-y-1.5 shrink-0">
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                  isDark ? 'text-white/40' : 'text-gray-400'
                }`}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  scopeTab === 'mine'
                    ? t('music_lib.search.placeholder_mine', {
                        defaultValue: 'Search your uploaded & imported tracks...',
                      })
                    : t('music_lib.search.placeholder_global', {
                        defaultValue: 'Search songs, artists, publishers, or moods...',
                      })
                }
                className={`w-full ps-8 pe-8 py-1.5 rounded-xl border text-xs focus:outline-none ${
                  isDark
                    ? 'bg-white/10 border-white/15 text-white placeholder:text-white/45 focus:border-emerald-400/60'
                    : 'bg-white border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-rose-400'
                }`}
              />
              {loading && tracks.length > 0 ? (
                <Loader2
                  className={`w-3.5 h-3.5 animate-spin absolute end-2.5 top-1/2 -translate-y-1/2 ${
                    isDark ? 'text-emerald-400' : 'text-rose-500'
                  }`}
                />
              ) : search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('music_lib.search.clear', { defaultValue: 'Clear search' })}
                  className={`absolute end-2.5 top-1/2 -translate-y-1/2 ${
                    isDark ? 'text-white/50 hover:text-white' : 'text-gray-400 hover:text-gray-700'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {categories.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? isDark
                          ? 'bg-emerald-500 text-slate-950 shadow-sm'
                          : 'bg-rose-500 text-white shadow-sm'
                        : isDark
                          ? 'bg-white/10 hover:bg-white/15 text-white/75'
                          : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                    }`}
                  >
                    {categoryLabel(cat.id)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notices & Errors */}
          {(errorMsg || noticeMsg) && (
            <div className="px-3 pb-1.5 space-y-1.5 shrink-0">
              {errorMsg && (
                <div
                  role="alert"
                  className={`px-3 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    isDark
                      ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  <span>{errorMsg}</span>
                  <button type="button" onClick={() => setErrorMsg('')}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {noticeMsg && (
                <div
                  className={`px-3 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    isDark
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <span>{noticeMsg}</span>
                  <button type="button" onClick={() => setNoticeMsg('')}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Track List (Stable Height, Zero Layout Thrashing) */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-3 space-y-1.5">
            {loading && tracks.length === 0 ? (
              <div
                className={`min-h-[220px] py-10 flex items-center justify-center gap-2 text-xs ${
                  isDark ? 'text-white/60' : 'text-gray-500'
                }`}
              >
                <Loader2
                  className={`w-5 h-5 animate-spin ${isDark ? 'text-emerald-400' : 'text-rose-500'}`}
                />
                <span>
                  {t('music_lib.common.loading_tracks', { defaultValue: 'Loading audio library...' })}
                </span>
              </div>
            ) : tracks.length === 0 ? (
              <div className="min-h-[220px] py-8 px-4 text-center flex flex-col items-center justify-center space-y-3">
                <Music
                  className={`w-8 h-8 mx-auto ${isDark ? 'text-white/25' : 'text-gray-300'}`}
                />
                <p className={`text-xs max-w-xs ${isDark ? 'text-white/55' : 'text-gray-500'}`}>
                  {scopeTab === 'mine'
                    ? t('music_lib.empty.my_library', {
                        defaultValue:
                          'Your Personal Library is empty. Upload your own songs or import tracks from the Global Library!',
                      })
                    : t('music_lib.empty.global_library', {
                        defaultValue: 'No tracks match your current search or category.',
                      })}
                </p>
                {scopeTab === 'mine' && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setUploadDrawerOpen(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-rose-500 hover:bg-rose-600 text-white'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {t('music_lib.upload.open_btn_song', { defaultValue: '+ Upload Song' })}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setScopeTab('global');
                      }}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'bg-white/10 hover:bg-white/15 text-white'
                          : 'bg-gray-100 hover:bg-gray-200 text-gray-800'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>
                        {t('music_lib.empty.browse_global_btn', {
                          defaultValue: 'Browse Global Library',
                        })}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              tracks.map((track) => {
                const trackUrl = track.audio_url || track.file_url;
                const trackKey = track.id || trackUrl;
                const isPreviewing = previewId === trackKey;
                const isActivePrimary =
                  (activeTrackId && track.id === activeTrackId) ||
                  (activeTrackUrl && trackUrl && activeTrackUrl === trackUrl);
                const isQueued = queuedUrls instanceof Set ? queuedUrls.has(trackUrl) : false;
                const isAddingQueue = addingQueueUrl && addingQueueUrl === trackUrl;
                const isSfx = track.track_kind === 'sfx' || track.category === 'sfx';
                const isCommunity = Boolean(
                  track.uploaded_by || track.publisher_name || track.publisher_username
                );
                const sourceText = track.original_source || track.artist_name || '';
                const savingImport = savingIds.has(track.id);

                return (
                  <div
                    key={trackKey}
                    className={`p-2.5 rounded-2xl border transition ${
                      isActivePrimary
                        ? isDark
                          ? 'bg-emerald-900/35 border-emerald-400/50'
                          : 'bg-rose-50/80 border-rose-400'
                        : isDark
                          ? 'bg-white/5 hover:bg-white/10 border-white/10'
                          : 'bg-white hover:bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {/* Preview Button */}
                      <button
                        type="button"
                        disabled={!trackUrl}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTogglePreview(track);
                        }}
                        title={
                          isPreviewing
                            ? t('music_lib.actions.stop_preview', { defaultValue: 'Stop preview' })
                            : t('music_lib.actions.preview', { defaultValue: 'Preview locally' })
                        }
                        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer ${
                          isPreviewing
                            ? isDark
                              ? 'bg-sky-400 text-slate-950 shadow'
                              : 'bg-rose-500 text-white shadow'
                            : isDark
                              ? 'bg-white/10 hover:bg-white/20 text-white/80 hover:text-white'
                              : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                        }`}
                      >
                        {isPreviewing ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : surface === 'live' ? (
                          <Headphones className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {/* Metadata Column */}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-xs font-bold truncate ${
                              isDark ? 'text-white' : 'text-gray-900'
                            }`}
                          >
                            {trackDisplayTitle(track, i18n.language)}
                          </span>

                          <span
                            className={`text-[10px] tabular-nums shrink-0 ${
                              isDark ? 'text-white/45' : 'text-gray-500'
                            }`}
                          >
                            {formatTrackDuration(track.duration_sec)}
                          </span>
                        </div>

                        {/* Compact Subline: Source + Badges */}
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          {sourceText && (
                            <span
                              className={`text-[11px] truncate max-w-[140px] sm:max-w-[220px] ${
                                isDark ? 'text-white/70' : 'text-gray-600'
                              }`}
                            >
                              {sourceText}
                            </span>
                          )}

                          {scopeTab === 'mine' && track.is_owned_by_me && (
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 shrink-0 ${
                                track.visibility === 'personal'
                                  ? isDark
                                    ? 'bg-amber-500/20 text-amber-200'
                                  : 'bg-amber-100 text-amber-800'
                                  : isDark
                                    ? 'bg-sky-500/20 text-sky-200'
                                    : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {track.visibility === 'personal' ? (
                                <>
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>
                                    {t('music_lib.badges.private', { defaultValue: 'Private' })}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Globe className="w-2.5 h-2.5" />
                                  <span>
                                    {t('music_lib.badges.global', { defaultValue: 'Global' })}
                                  </span>
                                </>
                              )}
                            </span>
                          )}

                          {scopeTab === 'mine' && !track.is_owned_by_me && track.is_saved_by_me && (
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                isDark
                                  ? 'bg-purple-500/20 text-purple-200'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {t('music_lib.badges.imported', { defaultValue: 'Imported' })}
                            </span>
                          )}

                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded shrink-0 ${
                              isSfx
                                ? isDark
                                  ? 'bg-amber-500/25 text-amber-200'
                                  : 'bg-amber-100 text-amber-800'
                                : isDark
                                  ? 'bg-emerald-500/20 text-emerald-200'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isSfx
                              ? t('music_lib.badges.sfx', { defaultValue: 'SFX' })
                              : licenseLabel(track.license_type)}
                          </span>
                        </div>

                        {/* Original Publisher Credit Line (Community Tracks) */}
                        {isCommunity && (
                          <div
                            className={`text-[10px] flex items-center gap-1 truncate ${
                              isDark ? 'text-emerald-200/85' : 'text-gray-700'
                            }`}
                          >
                            <span className={isDark ? 'text-white/50' : 'text-gray-500'}>
                              {t('music_lib.attribution.original_publisher', {
                                defaultValue: 'Publisher:',
                              })}
                            </span>
                            <span className="font-semibold truncate">
                              {track.publisher_name ||
                                t('music_lib.attribution.famo_creator', {
                                  defaultValue: 'Famo Member',
                                })}
                            </span>
                            {track.publisher_username && (
                              <span
                                className={`text-[10px] truncate ${
                                  isDark ? 'text-white/50' : 'text-gray-500'
                                }`}
                                dir="ltr"
                              >
                                @{String(track.publisher_username).replace(/^@/, '')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons (Always visible on mobile, no horizontal overflow) */}
                      <div className="flex items-center gap-1 shrink-0">
                        {/* Import to My Library button (Global tab) */}
                        {scopeTab === 'global' && !track.isBuiltIn && !track.is_owned_by_me && (
                          <button
                            type="button"
                            disabled={savingImport}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleImport(track);
                            }}
                            title={
                              track.is_saved_by_me
                                ? t('music_lib.actions.saved_in_mine', {
                                    defaultValue: 'Saved in My Library',
                                  })
                                : t('music_lib.actions.import_to_mine', {
                                    defaultValue: 'Import to My Library',
                                  })
                            }
                            className={`px-2 h-8 rounded-xl text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                              track.is_saved_by_me
                                ? isDark
                                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : isDark
                                  ? 'bg-white/10 hover:bg-white/20 text-white/85'
                                  : 'bg-gray-100 hover:bg-gray-200 text-gray-800'
                            }`}
                          >
                            {savingImport ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : track.is_saved_by_me ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Bookmark className="w-3 h-3" />
                            )}
                            <span className="hidden sm:inline">
                              {track.is_saved_by_me
                                ? t('music_lib.actions.saved_short', { defaultValue: 'Saved' })
                                : t('music_lib.actions.import_short', { defaultValue: 'Import' })}
                            </span>
                          </button>
                        )}

                        {/* Share Private Track to Global (My Library tab) */}
                        {scopeTab === 'mine' &&
                          track.is_owned_by_me &&
                          track.visibility === 'personal' &&
                          (track.global_review_status === 'pending' ? (
                            <span
                              className={`px-2 h-7 rounded-xl text-[10px] font-bold inline-flex items-center ${
                                isDark
                                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                                  : 'bg-amber-100 text-amber-900 border border-amber-300'
                              }`}
                            >
                              {isRtl ? 'قيد مراجعة الإدارة' : 'Pending Review'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openPublishDrawer(track);
                              }}
                              title={
                                isRtl
                                  ? 'إرسال طلب نشر للمكتبة العامة'
                                  : 'Request publishing to Global Library'
                              }
                              className={`px-2 h-8 rounded-xl text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                isDark
                                  ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200'
                                  : 'bg-sky-100 hover:bg-sky-200 text-sky-800'
                              }`}
                            >
                              <Globe className="w-3 h-3" />
                              <span className="hidden sm:inline">
                                {isRtl ? 'طلب نشر' : 'Request Publish'}
                              </span>
                            </button>
                          ))}

                        {/* Primary Action (Play in Room / Broadcast Live / Use in Post) */}
                        {canUsePrimaryAction && onPrimaryAction && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePrimaryClick(track);
                            }}
                            className={`px-3 h-8 rounded-xl text-xs font-bold flex items-center gap-1 whitespace-nowrap transition cursor-pointer shadow-sm ${
                              isActivePrimary
                                ? isDark
                                  ? 'bg-emerald-400 text-slate-950'
                                  : 'bg-rose-600 text-white'
                                : isDark
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  : 'bg-rose-500 hover:bg-rose-600 text-white'
                            }`}
                          >
                            {surface !== 'posts' &&
                              (isActivePrimary && isPrimaryPlaying ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              ))}
                            {surface === 'posts' && isActivePrimary && (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isActivePrimary ? defaultPrimaryActiveText : defaultPrimaryText}
                            </span>
                          </button>
                        )}

                        {/* Add to Room Playlist button (`+`) */}
                        {canUsePrimaryAction && onAddToQueue && !isSfx && (
                          <button
                            type="button"
                            disabled={isQueued || Boolean(isAddingQueue)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void onAddToQueue(track);
                            }}
                            title={
                              isQueued
                                ? t('music_lib.actions.in_playlist', {
                                    defaultValue: 'Already in Room Playlist',
                                  })
                                : t('music_lib.actions.add_to_playlist', {
                                    defaultValue: 'Add to Room Playlist',
                                  })
                            }
                            className={`w-8 h-8 rounded-xl flex items-center justify-center transition ${
                              isQueued
                                ? isDark
                                  ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                                  : 'bg-emerald-100 text-emerald-700 cursor-default'
                                : isDark
                                  ? 'bg-white/10 hover:bg-white/20 text-white cursor-pointer'
                                  : 'bg-gray-100 hover:bg-gray-200 text-gray-800 cursor-pointer'
                            }`}
                          >
                            {isAddingQueue ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isQueued ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        {/* Remove Imported Track from My Library */}
                        {scopeTab === 'mine' && !track.is_owned_by_me && track.is_saved_by_me && (
                          <button
                            type="button"
                            disabled={savingImport}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleImport(track);
                            }}
                            title={t('music_lib.actions.remove_from_mine', {
                              defaultValue: 'Remove from My Library',
                            })}
                            className={`w-7 h-7 rounded-xl flex items-center justify-center transition cursor-pointer ${
                              isDark
                                ? 'bg-white/10 hover:bg-rose-500/30 text-white/70 hover:text-rose-200'
                                : 'bg-gray-100 hover:bg-rose-100 text-gray-600 hover:text-rose-700'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Delete Owned Track (with 2-step inline confirm) */}
                        {scopeTab === 'mine' && track.is_owned_by_me && !track.isBuiltIn && (
                          <>
                            {confirmDeleteId === track.id ? (
                              <button
                                type="button"
                                disabled={deletingId === track.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteOwnedTrack(track);
                                }}
                                className="px-2 h-8 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                {deletingId === track.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3" />
                                )}
                                <span>
                                  {t('music_lib.actions.confirm_delete', { defaultValue: 'Delete' })}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(track.id);
                                }}
                                title={t('music_lib.actions.delete_track', {
                                  defaultValue: 'Delete track',
                                })}
                                className={`w-7 h-7 rounded-xl flex items-center justify-center transition cursor-pointer ${
                                  isDark
                                    ? 'bg-white/5 hover:bg-rose-500/30 text-white/55 hover:text-rose-200'
                                    : 'bg-gray-100 hover:bg-rose-100 text-gray-500 hover:text-rose-700'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}

                        {/* DMCA / Report Copyright (only on non-built-in, non-owned tracks) */}
                        {onReportTrack && !track.isBuiltIn && !track.is_owned_by_me && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onReportTrack(track);
                            }}
                            title={t('music_lib.dmca.report_btn_title', {
                              defaultValue: 'Report Copyright / DMCA',
                            })}
                            className={`w-7 h-7 rounded-xl flex items-center justify-center transition cursor-pointer ${
                              isDark
                                ? 'bg-white/5 hover:bg-amber-500/30 text-white/45 hover:text-amber-200'
                                : 'bg-gray-100 hover:bg-amber-100 text-gray-400 hover:text-amber-800'
                            }`}
                          >
                            <Flag className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}

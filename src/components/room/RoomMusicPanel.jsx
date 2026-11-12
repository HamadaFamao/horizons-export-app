import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  CheckCircle2,
  Flag,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  AUDIO_CATEGORIES,
  fetchLicensedAudioLibrary,
  formatTrackDuration,
  getLicensedTrackMeta,
  licenseLabel,
  submitAudioCopyrightReport,
} from '@/lib/audioLibraryClient';

export default function RoomMusicPanel({
  setShowMusicPanel,
  playlist = [],
  musicPlaying = false,
  currentSongIndex = null,
  activeTrack = null,
  canModerate = false,
  playSong,
  playLicensedTrack,
  pauseRoomMusic,
  resumeRoomMusic,
  stopMusic,
  musicProgress = 0,
  roomMusicPlayer,
  musicVolume = 0.8,
  changeMusicVolume,
  addLicensedTrackToPlaylist,
  addingTrackUrl = null,
  setMusicPlaying,
  moveSong,
  deleteSong,
  roomId = null,
  embedded = false,
  title = 'Room Music & SFX',
}) {
  const { i18n } = useTranslation();
  const lang = String(i18n?.language || 'en').toLowerCase();
  const isAr = lang.startsWith('ar');
  const isRTL = ['ar', 'ur', 'fa'].some((code) => lang.startsWith(code));

  const [tab, setTab] = useState(() => (playlist.length > 0 ? 'playlist' : 'library'));
  const [libraryTracks, setLibraryTracks] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // DMCA / Copyright Report dialog state
  const [reportTarget, setReportTarget] = useState(null);
  const [rightsHolder, setRightsHolder] = useState('');
  const [claimDetails, setClaimDetails] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const items = await fetchLicensedAudioLibrary({
        scope: 'rooms',
        category: category === 'all' ? null : category,
        search: search.trim() || null,
      });
      if (mountedRef.current) {
        setLibraryTracks(Array.isArray(items) ? items : []);
      }
    } catch {
      if (mountedRef.current) {
        const fallback = roomMusicPlayer?.getBuiltInTracks?.() || [];
        setLibraryTracks(Array.isArray(fallback) ? fallback : []);
      }
    } finally {
      if (mountedRef.current) {
        setLoadingLibrary(false);
      }
    }
  }, [category, search, roomMusicPlayer]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLibrary();
    }, search ? 180 : 0);
    return () => clearTimeout(timer);
  }, [loadLibrary, search]);

  const playlistUrls = useMemo(
    () =>
      new Set(
        playlist
          .map((item) => String(item?.file_url || item?.audio_url || '').trim())
          .filter(Boolean)
      ),
    [playlist]
  );

  const nowPlayingMeta = useMemo(() => {
    if (currentSongIndex !== null && playlist[currentSongIndex]) {
      return (
        getLicensedTrackMeta(playlist[currentSongIndex]) || {
          ...playlist[currentSongIndex],
          artist_name: 'Famo Studio',
          license_type: 'royalty_free',
          copyright_holder: 'Famo Media',
        }
      );
    }
    if (activeTrack) {
      return getLicensedTrackMeta(activeTrack) || activeTrack;
    }
    return null;
  }, [currentSongIndex, playlist, activeTrack]);

  const handleTogglePauseResume = () => {
    if (musicPlaying) {
      if (pauseRoomMusic) {
        pauseRoomMusic();
      } else {
        roomMusicPlayer?.pause?.();
        setMusicPlaying?.(false);
      }
    } else if (resumeRoomMusic) {
      void resumeRoomMusic();
    } else if (roomMusicPlayer?.resume) {
      Promise.resolve(roomMusicPlayer.resume())
        .then((ok) => setMusicPlaying?.(ok !== false))
        .catch(() => setMusicPlaying?.(false));
    }
  };

  const handleSubmitCopyrightReport = async (e) => {
    e.preventDefault();
    if (!rightsHolder.trim() || !claimDetails.trim()) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال اسم صاحب الحقوق وتفاصيل البلاغ.'
          : 'Please enter the rights holder name and claim details.'
      );
      return;
    }

    setSubmittingReport(true);
    setErrorMsg('');
    setNotice('');
    try {
      const res = await submitAudioCopyrightReport({
        rightsHolder: rightsHolder.trim(),
        details: claimDetails.trim(),
        trackId: reportTarget?.isBuiltIn ? null : reportTarget?.id || null,
        roomId: roomId || null,
        evidenceUrl: evidenceUrl.trim() || null,
      });
      if (!res.success) {
        throw res.error || new Error('Could not submit copyright report.');
      }
      if (mountedRef.current) {
        setNotice(
          isAr
            ? 'تم إرسال بلاغ حقوق الملكية بنجاح للمراجعة.'
            : 'Copyright report submitted for review.'
        );
        setReportTarget(null);
        setRightsHolder('');
        setClaimDetails('');
        setEvidenceUrl('');
      }
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(
          err?.message ||
            (isAr ? 'تعذر إرسال البلاغ حالياً.' : 'Failed to submit copyright report.')
        );
      }
    } finally {
      if (mountedRef.current) {
        setSubmittingReport(false);
      }
    }
  };

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      className={
        embedded
          ? 'room-music-panel relative'
          : 'room-music-panel fixed inset-0 z-[85]'
      }
      onClick={() => setShowMusicPanel?.(false)}
    >
      {!embedded && <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />}
      <div
        className={
          (embedded ? 'relative ' : 'absolute inset-x-0 bottom-0 sm:max-w-lg sm:mx-auto ') +
          'bg-slate-900 border-t sm:border border-white/10 rounded-t-3xl shadow-2xl max-h-[82vh] flex flex-col overflow-hidden text-white'
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Top Header */}
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-bold text-white text-sm truncate">
                {isAr && title === 'Room Music & SFX' ? 'موسيقى ومؤثرات الغرفة المرخصة' : title}
              </span>
            </div>
            <div className="text-[11px] text-emerald-300/80 flex items-center gap-1 mt-0.5">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {isAr
                  ? 'مكتبة فامو المرخصة 100% — محمية لحقوق الملكية'
                  : '100% Copyright-Safe Famo Licensed Audio'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMusicPanel?.(false)}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white transition shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Now Playing Bar */}
        {nowPlayingMeta && (
          <div className="px-4 py-3 bg-emerald-950/50 border-b border-emerald-500/25 shrink-0">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-emerald-400 font-bold">
                  🎵{' '}
                  {musicPlaying
                    ? isAr
                      ? 'يعمل الآن'
                      : 'Now Playing'
                    : isAr
                    ? 'متوقف مؤقتاً'
                    : 'Paused'}
                </div>
                <div className="text-sm text-white font-semibold truncate">
                  {isAr ? nowPlayingMeta.title_ar || nowPlayingMeta.title : nowPlayingMeta.title}
                </div>
                <div className="text-[11px] text-emerald-200/75 truncate">
                  {nowPlayingMeta.artist_name || 'Famo Studio'} •{' '}
                  {licenseLabel(nowPlayingMeta.license_type, isAr)}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canModerate && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const prevIndex = (currentSongIndex ?? 0) - 1;
                        if (prevIndex >= 0) playSong?.(prevIndex);
                      }}
                      disabled={currentSongIndex === null || currentSongIndex <= 0}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white disabled:opacity-30 transition"
                      title={isAr ? 'السابق' : 'Previous'}
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePauseResume}
                      className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center transition"
                      title={musicPlaying ? 'Pause' : 'Resume'}
                    >
                      {musicPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const nextIndex = (currentSongIndex ?? 0) + 1;
                        if (currentSongIndex !== null && nextIndex < playlist.length) {
                          playSong?.(nextIndex);
                        }
                      }}
                      disabled={
                        currentSongIndex === null || currentSongIndex >= playlist.length - 1
                      }
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white disabled:opacity-30 transition"
                      title={isAr ? 'التالي' : 'Next'}
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={stopMusic}
                      aria-label="Stop music"
                      className="w-8 h-8 rounded-full bg-rose-500/80 text-white flex items-center justify-center hover:bg-rose-500 transition"
                      title={isAr ? 'إيقاف' : 'Stop'}
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setNotice('');
                    setReportTarget(nowPlayingMeta);
                  }}
                  title={isAr ? 'الإبلاغ عن حقوق ملكية' : 'Report Copyright / DMCA'}
                  className="px-2 h-8 rounded-xl bg-white/10 hover:bg-amber-500/30 text-[10px] font-bold text-amber-200 flex items-center gap-1 transition"
                >
                  <Flag className="w-3 h-3" />
                  <span>DMCA</span>
                </button>
              </div>
            </div>

            {canModerate && roomMusicPlayer && (
              <input
                type="range"
                aria-label="Seek music"
                min="0"
                max="100"
                step="0.2"
                value={musicProgress}
                onChange={(e) => {
                  const percent = Number(e.target.value) / 100;
                  const duration = roomMusicPlayer.getDuration?.() || 0;
                  if (duration > 0) {
                    roomMusicPlayer.seekTo(percent * duration);
                  }
                }}
                className="mt-2 w-full accent-emerald-400 cursor-pointer"
                style={{ height: '4px' }}
              />
            )}
          </div>
        )}

        {/* Volume Slider */}
        {changeMusicVolume && (
          <div className="px-4 py-2 flex items-center gap-3 border-b border-white/10 shrink-0">
            <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <input
              type="range"
              aria-label="Music volume"
              min="0"
              max="1"
              step="0.05"
              value={musicVolume}
              onChange={(e) => changeMusicVolume(Number(e.target.value))}
              className="flex-1 accent-emerald-400 cursor-pointer"
            />
            <span className="text-xs text-white/65 tabular-nums w-9 text-end">
              {Math.round((Number(musicVolume) || 0) * 100)}%
            </span>
          </div>
        )}

        {/* View Switcher Tabs: Room Playlist vs Licensed Audio Library */}
        <div className="px-4 pt-2.5 pb-2 flex items-center gap-2 border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              tab === 'library'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'bg-white/10 hover:bg-white/15 text-white/75'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>{isAr ? 'المكتبة المرخصة' : 'Licensed Library'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('playlist')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              tab === 'playlist'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'bg-white/10 hover:bg-white/15 text-white/75'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>
              {isAr ? 'قائمة الغرفة' : 'Room Playlist'} ({playlist.length})
            </span>
          </button>
        </div>

        {/* Status / Error Alerts */}
        {(errorMsg || notice) && (
          <div className="px-4 pt-2 shrink-0">
            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-200 flex items-center justify-between gap-2"
              >
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg('')}
                  className="text-rose-200/70 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {notice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs text-emerald-200 flex items-center justify-between gap-2">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice('')}
                  className="text-emerald-200/70 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: LICENSED LIBRARY BROWSER */}
        {tab === 'library' ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="px-4 pt-2.5 pb-2 space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-white/40 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isAr
                      ? 'ابحث عن موسيقى أو مؤثر صوتي مرخص...'
                      : 'Search licensed music, moods, or SFX...'
                  }
                  className="w-full ps-8 pe-8 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-emerald-400/60"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {AUDIO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                      category === cat.id
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white/10 hover:bg-white/15 text-white/75'
                    }`}
                  >
                    {isAr ? cat.labelAr : cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3 space-y-2">
              {loadingLibrary ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/55">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                  <span>{isAr ? 'جاري التحميل...' : 'Loading licensed tracks...'}</span>
                </div>
              ) : libraryTracks.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/45">
                  {isAr
                    ? 'لا توجد مقاطع مطابقة لخيارات البحث.'
                    : 'No licensed tracks match your search.'}
                </div>
              ) : (
                libraryTracks.map((track) => {
                  const trackUrl = track.audio_url || track.file_url;
                  const alreadyInPlaylist = playlistUrls.has(trackUrl);
                  const isAdding = addingTrackUrl === trackUrl;
                  const isCurrentPlaying =
                    musicPlaying &&
                    nowPlayingMeta &&
                    (nowPlayingMeta.audio_url === trackUrl ||
                      nowPlayingMeta.file_url === trackUrl);
                  const isSfx = track.track_kind === 'sfx' || track.category === 'sfx';
                  const badge = isSfx ? 'SFX' : licenseLabel(track.license_type, isAr);

                  return (
                    <div
                      key={track.id || trackUrl}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 transition ${
                        isCurrentPlaying
                          ? 'bg-emerald-900/35 border-emerald-400/50'
                          : 'bg-white/5 hover:bg-white/10 border-white/10'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {isAr ? track.title_ar || track.title : track.title}
                          </span>
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                              isSfx
                                ? 'bg-amber-500/25 text-amber-200'
                                : 'bg-emerald-500/20 text-emerald-200'
                            }`}
                          >
                            {badge}
                          </span>
                          <span className="text-[10px] text-white/45 tabular-nums">
                            {formatTrackDuration(track.duration_sec)}
                          </span>
                        </div>

                        <div className="text-[11px] text-white/65 truncate mt-0.5">
                          {track.artist_name || 'Famo Studio'} • ©{' '}
                          {track.copyright_holder || 'Famo Media'}
                        </div>

                        {track.attribution_text && (
                          <div className="text-[10px] text-white/45 truncate mt-0.5">
                            {track.attribution_text}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canModerate && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (isCurrentPlaying) {
                                  handleTogglePauseResume();
                                } else if (playLicensedTrack) {
                                  void playLicensedTrack(track);
                                } else {
                                  const existingIdx = playlist.findIndex(
                                    (s) => (s.file_url || s.audio_url) === trackUrl
                                  );
                                  if (existingIdx >= 0) playSong?.(existingIdx);
                                }
                              }}
                              className={`px-2.5 h-8 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                                isCurrentPlaying
                                  ? 'bg-emerald-400 text-slate-950'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                              title={isCurrentPlaying ? 'Pause' : 'Play in Room'}
                            >
                              {isCurrentPlaying ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isCurrentPlaying
                                  ? isAr
                                    ? 'إيقاف'
                                    : 'Pause'
                                  : isAr
                                  ? 'تشغيل'
                                  : 'Play'}
                              </span>
                            </button>

                            {addLicensedTrackToPlaylist && !isSfx && (
                              <button
                                type="button"
                                disabled={alreadyInPlaylist || isAdding}
                                onClick={() => void addLicensedTrackToPlaylist(track)}
                                title={
                                  alreadyInPlaylist
                                    ? isAr
                                      ? 'موجود في قائمة الغرفة'
                                      : 'Already in Room Playlist'
                                    : isAr
                                    ? 'إضافة لقائمة الغرفة'
                                    : 'Add to Room Playlist'
                                }
                                className={`w-8 h-8 rounded-xl flex items-center justify-center transition ${
                                  alreadyInPlaylist
                                    ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                                    : 'bg-white/10 hover:bg-white/20 text-white cursor-pointer'
                                }`}
                              >
                                {isAdding ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : alreadyInPlaylist ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg('');
                            setNotice('');
                            setReportTarget(track);
                          }}
                          title={isAr ? 'الإبلاغ عن حقوق ملكية' : 'Report Copyright Issue'}
                          className="w-8 h-8 rounded-xl bg-white/10 hover:bg-amber-500/30 text-white/65 hover:text-amber-200 flex items-center justify-center transition cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          /* TAB 2: ROOM PLAYLIST */
          <div className="flex-1 min-h-0 overflow-y-auto">
            {playlist.length === 0 ? (
              <div className="text-center py-10 px-4 space-y-3">
                <p className="text-white/45 text-sm">
                  {isAr
                    ? 'قائمة تشغيل الغرفة فارغة حالياً.'
                    : 'No licensed tracks in room playlist yet.'}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('library')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {isAr ? 'استعرض المكتبة المرخصة' : 'Browse Famo Licensed Library'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="p-3 space-y-1.5">
                {playlist.map((song, index) => {
                  const meta = getLicensedTrackMeta(song);
                  const artist = meta?.artist_name || 'Famo Studio';
                  const licLabel = licenseLabel(meta?.license_type || 'royalty_free', isAr);
                  const isCurrent = currentSongIndex === index;

                  return (
                    <div
                      key={song.id || `${song.file_url}-${index}`}
                      className={`flex items-center gap-3 p-3 rounded-2xl border transition ${
                        isCurrent
                          ? 'bg-emerald-900/40 border-emerald-500/40'
                          : 'bg-white/5 hover:bg-white/10 border-white/10'
                      }`}
                    >
                      <div className="shrink-0 w-6 text-center">
                        {isCurrent && musicPlaying ? (
                          <span className="text-emerald-400 animate-pulse font-bold">♪</span>
                        ) : (
                          <span className="text-white/35 text-xs">{index + 1}</span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div
                          className={`text-xs font-bold truncate ${
                            isCurrent ? 'text-emerald-300' : 'text-white'
                          }`}
                        >
                          {song.title}
                        </div>
                        <div className="text-[11px] text-white/60 truncate mt-0.5 flex items-center gap-1.5">
                          <span>{artist}</span>
                          <span>•</span>
                          <span className="text-emerald-300/85">{licLabel}</span>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1">
                        {canModerate && (
                          <>
                            <button
                              type="button"
                              aria-label={
                                (isCurrent && musicPlaying ? 'Pause ' : 'Play ') + song.title
                              }
                              onClick={() => {
                                if (isCurrent && musicPlaying) {
                                  handleTogglePauseResume();
                                } else if (isCurrent && !musicPlaying) {
                                  handleTogglePauseResume();
                                } else {
                                  playSong?.(index);
                                }
                              }}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-sm transition bg-white/10 hover:bg-emerald-500/80 text-white cursor-pointer"
                            >
                              {isCurrent && musicPlaying ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {moveSong && index > 0 && (
                              <button
                                type="button"
                                aria-label={'Move up ' + song.title}
                                onClick={() => moveSong(index, 'up')}
                                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/60 hover:text-white transition"
                              >
                                ↑
                              </button>
                            )}

                            {moveSong && index < playlist.length - 1 && (
                              <button
                                type="button"
                                aria-label={'Move down ' + song.title}
                                onClick={() => moveSong(index, 'down')}
                                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/60 hover:text-white transition"
                              >
                                ↓
                              </button>
                            )}

                            {deleteSong && (
                              <button
                                type="button"
                                aria-label={'Delete ' + song.title}
                                onClick={() => deleteSong(song.id)}
                                className="w-7 h-7 rounded-full bg-white/5 hover:bg-rose-500/80 flex items-center justify-center text-xs text-white/40 hover:text-white transition"
                              >
                                ✕
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg('');
                            setNotice('');
                            setReportTarget(meta || song);
                          }}
                          title={isAr ? 'الإبلاغ عن حقوق ملكية' : 'Report Copyright Issue'}
                          className="w-7 h-7 rounded-full bg-white/5 hover:bg-amber-500/30 flex items-center justify-center text-white/55 hover:text-amber-200 transition"
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DMCA / Copyright Report Form Drawer */}
        {reportTarget && (
          <form
            onSubmit={handleSubmitCopyrightReport}
            className="mx-4 mb-3 p-3.5 rounded-2xl bg-slate-950 border border-amber-400/40 space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5 truncate">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isAr
                    ? `بلاغ حقوق ملكية: ${reportTarget.title_ar || reportTarget.title}`
                    : `Report Copyright Issue: ${reportTarget.title}`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="text-white/60 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={rightsHolder}
              onChange={(e) => setRightsHolder(e.target.value)}
              placeholder={
                isAr
                  ? 'اسم صاحب الحقوق / الجهة المالكة'
                  : 'Rights holder or organization name'
              }
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />

            <textarea
              rows={2}
              required
              value={claimDetails}
              onChange={(e) => setClaimDetails(e.target.value)}
              placeholder={
                isAr
                  ? 'تفاصيل المطالبة أو سبب الإبلاغ...'
                  : 'Describe the copyright claim...'
              }
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none resize-none"
            />

            <input
              type="url"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder={
                isAr
                  ? 'رابط إثبات الملكية (https://... اختياري)'
                  : 'Reference / evidence URL (https://... optional)'
              }
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white/85"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {submittingReport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isAr ? 'إرسال البلاغ' : 'Submit Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

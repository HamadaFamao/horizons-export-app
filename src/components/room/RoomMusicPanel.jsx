import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Flag,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Square,
  User,
  Volume2,
  X,
} from 'lucide-react';
import MusicLibraryManager from '@/components/audio/MusicLibraryManager';
import {
  fetchAudioLibrary,
  getLicensedTrackMeta,
  licenseLabel,
  submitAudioCopyrightReport,
  trackDisplayTitle,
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
  seekRoomMusic = null,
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
  title = null,
}) {
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const [tab, setTab] = useState(() => (playlist.length > 0 ? 'playlist' : 'library'));
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [musicAutoplayBlocked, setMusicAutoplayBlocked] = useState(() =>
    Boolean(roomMusicPlayer?.autoplayBlocked)
  );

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

  useEffect(() => {
    if (!roomMusicPlayer || typeof roomMusicPlayer.subscribe !== 'function') {
      setMusicAutoplayBlocked(Boolean(roomMusicPlayer?.autoplayBlocked));
      return undefined;
    }
    return roomMusicPlayer.subscribe((snap) => {
      if (mountedRef.current) {
        setMusicAutoplayBlocked(Boolean(snap?.autoplayBlocked));
      }
    });
  }, [roomMusicPlayer]);

  // Hydrate track metadata registry when opening directly into a populated Room Playlist
  useEffect(() => {
    if (playlist.length === 0) return;
    let cancelled = false;
    void fetchAudioLibrary({ scope: 'global', surface: 'rooms', limit: 100 }).then(() => {
      if (!cancelled && mountedRef.current) {
        setCatalogVersion((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [playlist.length]);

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
      const item = playlist[currentSongIndex];
      return (
        getLicensedTrackMeta(item) || {
          ...item,
          artist_name: t('music_lib.common.famo_studio', { defaultValue: 'Famo Studio' }),
          original_source: t('music_lib.common.famo_studio', { defaultValue: 'Famo Studio' }),
          license_type: 'royalty_free',
        }
      );
    }
    if (activeTrack) {
      return getLicensedTrackMeta(activeTrack) || activeTrack;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSongIndex, playlist, activeTrack, catalogVersion, t]);

  const resolvedPanelTitle =
    !title || title === 'Room Music & SFX'
      ? t('music_lib.room.panel_title', { defaultValue: 'Room Music & Sound Library' })
      : title;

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

  const handlePlayTrackInRoom = (track) => {
    if (!canModerate || !track) return;
    const trackUrl = track.audio_url || track.file_url;
    const nowUrl = nowPlayingMeta?.audio_url || nowPlayingMeta?.file_url;

    if (nowUrl && trackUrl && nowUrl === trackUrl) {
      handleTogglePauseResume();
      return;
    }

    if (playLicensedTrack) {
      void playLicensedTrack(track);
      return;
    }

    const existingIdx = playlist.findIndex((s) => (s.file_url || s.audio_url) === trackUrl);
    if (existingIdx >= 0) {
      playSong?.(existingIdx);
    } else if (addLicensedTrackToPlaylist) {
      void addLicensedTrackToPlaylist(track);
    }
  };

  const handleSubmitCopyrightReport = async (e) => {
    e.preventDefault();
    if (!rightsHolder.trim() || !claimDetails.trim()) {
      setErrorMsg(
        t('music_lib.dmca.error_required', {
          defaultValue: 'Please enter the rights holder name and claim details.',
        })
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
        throw (
          res.error ||
          new Error(
            t('music_lib.dmca.error_submit', {
              defaultValue: 'Failed to submit copyright report.',
            })
          )
        );
      }
      if (mountedRef.current) {
        setNotice(
          t('music_lib.dmca.submitted_notice', {
            defaultValue: 'Copyright report submitted for review.',
          })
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
            t('music_lib.dmca.error_submit', {
              defaultValue: 'Failed to submit copyright report.',
            })
        );
      }
    } finally {
      if (mountedRef.current) {
        setSubmittingReport(false);
      }
    }
  };

  const handleTracksLoaded = useCallback(() => {
    setCatalogVersion((v) => v + 1);
  }, []);

  const handleUploadOpenChange = useCallback((isOpen) => {
    if (isOpen) {
      setReportTarget(null);
    }
  }, []);

  const handleReportTrack = useCallback((track) => {
    setErrorMsg('');
    setNotice('');
    setReportTarget(track);
  }, []);

  const nowPlayingSource =
    nowPlayingMeta?.original_source ||
    nowPlayingMeta?.artist_name ||
    t('music_lib.common.famo_studio', { defaultValue: 'Famo Studio' });

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        embedded ? 'room-music-panel relative' : 'room-music-panel fixed inset-0 z-[92]'
      }
      onClick={() => setShowMusicPanel?.(false)}
    >
      {!embedded && <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />}
      <div
        className={
          (embedded ? 'relative ' : 'absolute inset-x-0 bottom-0 sm:max-w-lg sm:mx-auto ') +
          'bg-slate-900 border-t sm:border border-white/10 rounded-t-3xl shadow-2xl max-h-[min(85dvh,calc(100dvh-2rem))] flex flex-col overflow-hidden text-white'
        }
        style={embedded ? undefined : { paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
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
                {resolvedPanelTitle}
              </span>
            </div>
            <div className="text-[11px] text-emerald-300/80 flex items-center gap-1 mt-0.5">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {t('music_lib.room.panel_subtitle', {
                  defaultValue: 'My Library • Global Library • Synced Room Playback',
                })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMusicPanel?.(false)}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white transition shrink-0"
            aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Autoplay Blocked Prompt (Listener Tap-to-Hear) */}
        {musicAutoplayBlocked && (
          <div className="px-4 py-2.5 bg-amber-500/20 border-b border-amber-400/30 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-amber-100">
              {t('s2.roomCore.tapToHearRoomMusic', {
                defaultValue: 'Tap to hear room music',
              })}
            </span>
            <button
              type="button"
              onClick={async () => {
                const unlocked = await roomMusicPlayer?.unlockAutoplay?.();
                if (mountedRef.current && unlocked) {
                  setMusicAutoplayBlocked(false);
                  setMusicPlaying?.(true);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shrink-0 transition cursor-pointer"
            >
              {t('s2.roomCore.enableMusic', { defaultValue: 'Enable Music' })}
            </button>
          </div>
        )}

        {/* Now Playing Bar */}
        {nowPlayingMeta && (
          <div className="px-4 py-3 bg-emerald-950/50 border-b border-emerald-500/25 shrink-0">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[11px] text-emerald-400 font-bold">
                  🎵{' '}
                  {musicPlaying
                    ? t('music_lib.room.now_playing', { defaultValue: 'Now Playing' })
                    : t('music_lib.room.paused', { defaultValue: 'Paused' })}
                </div>
                <div className="text-sm text-white font-semibold truncate">
                  {trackDisplayTitle(nowPlayingMeta, i18n.language)}
                </div>
                <div className="text-[11px] text-emerald-200/80 truncate">
                  <span className="text-emerald-200/60">
                    {t('music_lib.attribution.original_source', {
                      defaultValue: 'Original Source:',
                    })}
                  </span>{' '}
                  <span>{nowPlayingSource}</span> •{' '}
                  <span>{licenseLabel(nowPlayingMeta.license_type)}</span>
                </div>
                {(nowPlayingMeta.publisher_name || nowPlayingMeta.publisher_username) && (
                  <div className="text-[11px] text-emerald-300/90 flex items-center gap-1.5 truncate">
                    <span className="text-emerald-200/60">
                      {t('music_lib.attribution.original_publisher', {
                        defaultValue: 'Publisher:',
                      })}
                    </span>
                    {nowPlayingMeta.publisher_avatar ? (
                      <img
                        src={nowPlayingMeta.publisher_avatar}
                        alt=""
                        className="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <User className="w-3 h-3 shrink-0" />
                    )}
                    <span className="font-semibold truncate">
                      {nowPlayingMeta.publisher_name ||
                        t('music_lib.attribution.famo_creator', {
                          defaultValue: 'Famo Member',
                        })}
                    </span>
                    {nowPlayingMeta.publisher_username && (
                      <span className="text-[10px] text-emerald-200/65 truncate" dir="ltr">
                        @{String(nowPlayingMeta.publisher_username).replace(/^@/, '')}
                      </span>
                    )}
                  </div>
                )}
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
                      title={t('music_lib.controls.previous', { defaultValue: 'Previous' })}
                      aria-label={t('music_lib.controls.previous', { defaultValue: 'Previous' })}
                    >
                      <SkipBack className={`w-3.5 h-3.5 ${isRtl ? '-scale-x-100' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePauseResume}
                      className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center transition"
                      title={
                        musicPlaying
                          ? t('music_lib.controls.pause', { defaultValue: 'Pause' })
                          : t('music_lib.controls.resume', { defaultValue: 'Resume' })
                      }
                      aria-label={
                        musicPlaying
                          ? t('music_lib.controls.pause', { defaultValue: 'Pause' })
                          : t('music_lib.controls.resume', { defaultValue: 'Resume' })
                      }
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
                      title={t('music_lib.controls.next', { defaultValue: 'Next' })}
                      aria-label={t('music_lib.controls.next', { defaultValue: 'Next' })}
                    >
                      <SkipForward className={`w-3.5 h-3.5 ${isRtl ? '-scale-x-100' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={stopMusic}
                      aria-label={t('music_lib.controls.stop_music', {
                        defaultValue: 'Stop music',
                      })}
                      title={t('music_lib.controls.stop', { defaultValue: 'Stop' })}
                      className="w-8 h-8 rounded-full bg-rose-500/80 text-white flex items-center justify-center hover:bg-rose-500 transition"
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
                  title={t('music_lib.dmca.report_btn_title', {
                    defaultValue: 'Report Copyright / DMCA',
                  })}
                  className="px-2 h-8 rounded-xl bg-white/10 hover:bg-amber-500/30 text-[10px] font-bold text-amber-200 flex items-center gap-1 transition"
                >
                  <Flag className="w-3 h-3" />
                  <span>{t('music_lib.dmca.badge', { defaultValue: 'DMCA' })}</span>
                </button>
              </div>
            </div>

            {canModerate && roomMusicPlayer && (
              <input
                type="range"
                aria-label={t('music_lib.controls.seek_aria', { defaultValue: 'Seek music' })}
                min="0"
                max="100"
                step="0.2"
                value={musicProgress}
                onChange={(e) => {
                  const percent = Number(e.target.value) / 100;
                  const duration = roomMusicPlayer.getDuration?.() || 0;
                  if (duration > 0) {
                    const targetSec = percent * duration;
                    if (seekRoomMusic) {
                      void seekRoomMusic(targetSec);
                    } else {
                      roomMusicPlayer.seekTo(targetSec);
                    }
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
              aria-label={t('music_lib.controls.volume_aria', { defaultValue: 'Music volume' })}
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

        {/* View Switcher Tabs: Music Library vs Room Playlist */}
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
            <span>
              {t('music_lib.room.tab_library', { defaultValue: 'Music Library' })}
            </span>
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
              {t('music_lib.room.tab_playlist', {
                defaultValue: 'Room Playlist ({{count}})',
                count: playlist.length,
              })}
            </span>
          </button>
        </div>

        {/* Status / Error Alerts */}
        {(errorMsg || notice) && (
          <div className="px-4 pt-2 space-y-1.5 shrink-0">
            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-200 flex items-center justify-between gap-2"
              >
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg('')}
                  aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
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
                  aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
                  className="text-emerald-200/70 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: 2-TIER MUSIC LIBRARY (MY LIBRARY + GLOBAL LIBRARY + UPLOAD) */}
        {tab === 'library' ? (
          <MusicLibraryManager
            surface="rooms"
            variant="dark"
            canUsePrimaryAction={Boolean(canModerate)}
            primaryActionLabel={t('music_lib.actions.play', { defaultValue: 'Play' })}
            activeTrackId={nowPlayingMeta?.id || null}
            activeTrackUrl={nowPlayingMeta?.audio_url || nowPlayingMeta?.file_url || null}
            isPrimaryPlaying={Boolean(musicPlaying)}
            onPrimaryAction={handlePlayTrackInRoom}
            onAddToQueue={
              canModerate && addLicensedTrackToPlaylist
                ? (track) => addLicensedTrackToPlaylist(track)
                : null
            }
            queuedUrls={playlistUrls}
            addingQueueUrl={addingTrackUrl}
            previewVolume={musicVolume}
            onBeforePreview={async () => {
              if (musicPlaying) {
                if (pauseRoomMusic) {
                  await Promise.resolve(pauseRoomMusic()).catch(() => {});
                } else {
                  roomMusicPlayer?.pause?.();
                  setMusicPlaying?.(false);
                }
              }
            }}
            onTracksLoaded={handleTracksLoaded}
            onUploadOpenChange={handleUploadOpenChange}
            onTrackUploaded={async (createdTrack) => {
              setCatalogVersion((v) => v + 1);
              if (
                canModerate &&
                addLicensedTrackToPlaylist &&
                createdTrack?.track_kind !== 'sfx'
              ) {
                try {
                  const res = await addLicensedTrackToPlaylist(createdTrack);
                  if (res && (res.error || res.success === false)) {
                    throw res.error || new Error('playlist_add_failed');
                  }
                } catch (err) {
                  if (mountedRef.current) {
                    setErrorMsg(
                      err?.message ||
                        t('music_lib.room.add_playlist_failed', {
                          defaultValue: 'Uploaded to My Library, but could not add to room playlist.',
                        })
                    );
                  }
                }
              }
            }}
            onReportTrack={handleReportTrack}
          />
        ) : (
          /* TAB 2: ROOM PLAYLIST */
          <div className="flex-1 min-h-0 overflow-y-auto">
            {playlist.length === 0 ? (
              <div className="text-center py-10 px-4 space-y-3">
                <p className="text-white/45 text-sm">
                  {t('music_lib.room.playlist_empty', {
                    defaultValue: 'No tracks in the room playlist yet.',
                  })}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('library')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {t('music_lib.room.browse_library_btn', {
                      defaultValue: 'Browse My Library & Global Library',
                    })}
                  </span>
                </button>
              </div>
            ) : (
              <div className="p-3 space-y-1.5">
                {playlist.map((song, index) => {
                  const meta = getLicensedTrackMeta(song);
                  const sourceText =
                    meta?.original_source ||
                    meta?.artist_name ||
                    song.artist_name ||
                    t('music_lib.common.famo_studio', { defaultValue: 'Famo Studio' });
                  const licLabel = licenseLabel(meta?.license_type || 'royalty_free');
                  const isCurrent = currentSongIndex === index;
                  const displayTitle = trackDisplayTitle(meta || song, i18n.language);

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

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div
                          className={`text-xs font-bold truncate ${
                            isCurrent ? 'text-emerald-300' : 'text-white'
                          }`}
                        >
                          {displayTitle}
                        </div>
                        <div className="text-[11px] text-white/65 truncate flex items-center gap-1.5">
                          <span className="truncate">{sourceText}</span>
                          <span>•</span>
                          <span className="text-emerald-300/85 shrink-0">{licLabel}</span>
                        </div>
                        {(meta?.publisher_name || meta?.publisher_username) && (
                          <div className="text-[10px] text-emerald-200/80 flex items-center gap-1 truncate">
                            <span className="text-white/45">
                              {t('music_lib.attribution.original_publisher', {
                                defaultValue: 'Publisher:',
                              })}
                            </span>
                            <span className="font-medium truncate">
                              {meta.publisher_name ||
                                t('music_lib.attribution.famo_creator', {
                                  defaultValue: 'Famo Member',
                                })}
                            </span>
                            {meta.publisher_username && (
                              <span className="text-white/45 truncate" dir="ltr">
                                @{String(meta.publisher_username).replace(/^@/, '')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 flex items-center gap-1">
                        {canModerate && (
                          <>
                            <button
                              type="button"
                              aria-label={
                                isCurrent && musicPlaying
                                  ? t('music_lib.room.pause_song_aria', {
                                      defaultValue: 'Pause {{title}}',
                                      title: displayTitle,
                                    })
                                  : t('music_lib.room.play_song_aria', {
                                      defaultValue: 'Play {{title}}',
                                      title: displayTitle,
                                    })
                              }
                              onClick={() => {
                                if (isCurrent) {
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
                                aria-label={t('music_lib.room.move_up_aria', {
                                  defaultValue: 'Move up {{title}}',
                                  title: displayTitle,
                                })}
                                onClick={() => moveSong(index, 'up')}
                                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/60 hover:text-white transition"
                              >
                                ↑
                              </button>
                            )}

                            {moveSong && index < playlist.length - 1 && (
                              <button
                                type="button"
                                aria-label={t('music_lib.room.move_down_aria', {
                                  defaultValue: 'Move down {{title}}',
                                  title: displayTitle,
                                })}
                                onClick={() => moveSong(index, 'down')}
                                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/60 hover:text-white transition"
                              >
                                ↓
                              </button>
                            )}

                            {deleteSong && (
                              <button
                                type="button"
                                aria-label={t('music_lib.room.remove_song_aria', {
                                  defaultValue: 'Remove {{title}}',
                                  title: displayTitle,
                                })}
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
                          title={t('music_lib.dmca.report_btn_title', {
                            defaultValue: 'Report Copyright / DMCA',
                          })}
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
                  {t('music_lib.dmca.modal_title', {
                    defaultValue: 'Report Copyright Issue: {{title}}',
                    title: trackDisplayTitle(reportTarget, i18n.language),
                  })}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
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
              placeholder={t('music_lib.dmca.rights_holder_placeholder', {
                defaultValue: 'Rights holder or organization name',
              })}
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />

            <textarea
              rows={2}
              required
              value={claimDetails}
              onChange={(e) => setClaimDetails(e.target.value)}
              placeholder={t('music_lib.dmca.claim_details_placeholder', {
                defaultValue: 'Describe the copyright claim...',
              })}
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none resize-none"
            />

            <input
              type="url"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder={t('music_lib.dmca.evidence_url_placeholder', {
                defaultValue: 'Reference / evidence URL (https://... optional)',
              })}
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white/85"
              >
                {t('music_lib.common.cancel', { defaultValue: 'Cancel' })}
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {submittingReport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {t('music_lib.dmca.submit_btn', { defaultValue: 'Submit Report' })}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

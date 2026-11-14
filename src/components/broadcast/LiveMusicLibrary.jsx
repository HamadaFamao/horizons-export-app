import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Flag,
  Loader2,
  Music,
  Pause,
  Play,
  Radio,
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
  formatTrackDuration,
  getLicensedTrackMeta,
  licenseLabel,
  submitAudioCopyrightReport,
  trackDisplayTitle,
} from '@/lib/audioLibraryClient';

function toBroadcastSong(track, language, defaultStudioLabel, defaultTrackLabel) {
  const url = track.audio_url || track.file_url || track.url || '';
  const displayTitle = trackDisplayTitle(track, language) || defaultTrackLabel;
  const artist = track.artist_name || track.artist || defaultStudioLabel;
  const originalSource = track.original_source || artist;

  return {
    id: track.id || `track-${url}`,
    url,
    file_url: url,
    audio_url: url,
    title: displayTitle,
    raw_title: track.title || displayTitle,
    title_ar: track.title_ar || track.title || displayTitle,
    artist,
    artist_name: artist,
    original_source: originalSource,
    category: track.category || 'ambient',
    track_kind: track.track_kind || 'music',
    duration_sec: Number(track.duration_sec) || 30,
    license_type: track.license_type || 'royalty_free',
    copyright_holder: track.copyright_holder || artist,
    attribution_text: track.attribution_text || '',
    uploaded_by: track.uploaded_by || null,
    publisher_name: track.publisher_name || null,
    publisher_username: track.publisher_username || null,
    publisher_avatar: track.publisher_avatar || null,
    isBuiltIn: Boolean(track.isBuiltIn),
  };
}

export default function LiveMusicLibrary({ media, onClose }) {
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const [tracks, setTracks] = useState([]);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [volume, setVolume] = useState(0.8);
  const [playbackStats, setPlaybackStats] = useState({ currentTime: 0, duration: 0 });

  // DMCA / Copyright Report form state
  const [reportTrack, setReportTrack] = useState(null);
  const [rightsHolder, setRightsHolder] = useState('');
  const [claimDetails, setClaimDetails] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const lockRef = useRef(false);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!activeRef.current || !media?.musicPlaying) return;
      const s = media?.musicStatus?.();
      if (!s) return;
      const nextCurrent = Number(s.currentTime) || 0;
      const nextDuration = Number(s.duration) || 0;
      setPlaybackStats((prev) => {
        if (
          Math.abs(prev.currentTime - nextCurrent) < 0.25 &&
          Math.abs(prev.duration - nextDuration) < 0.25
        ) {
          return prev;
        }
        return { currentTime: nextCurrent, duration: nextDuration };
      });
    }, 500);
    return () => clearInterval(timer);
  }, [media]);

  const defaultStudioLabel = t('music_lib.common.famo_studio', {
    defaultValue: 'Famo Studio',
  });
  const defaultTrackLabel = t('music_lib.common.licensed_track', {
    defaultValue: 'Licensed Track',
  });

  const broadcastPlaylist = useMemo(
    () =>
      tracks.map((item) =>
        toBroadcastSong(item, i18n.language, defaultStudioLabel, defaultTrackLabel)
      ),
    [tracks, i18n.language, defaultStudioLabel, defaultTrackLabel]
  );

  const activeIndex = useMemo(
    () => broadcastPlaylist.findIndex((s) => s.id === media?.musicSongId),
    [broadcastPlaylist, media?.musicSongId]
  );

  const activeTrackMeta = useMemo(() => {
    if (!media?.musicSongId) return null;
    if (activeIndex >= 0) return broadcastPlaylist[activeIndex];
    const meta = getLicensedTrackMeta({ id: media.musicSongId, title: media.musicTitle });
    return meta
      ? toBroadcastSong(meta, i18n.language, defaultStudioLabel, defaultTrackLabel)
      : {
          id: media.musicSongId,
          title: media.musicTitle || defaultTrackLabel,
          artist: defaultStudioLabel,
          artist_name: defaultStudioLabel,
          original_source: defaultStudioLabel,
          license_type: 'royalty_free',
          duration_sec: 0,
        };
  }, [
    media?.musicSongId,
    media?.musicTitle,
    activeIndex,
    broadcastPlaylist,
    i18n.language,
    defaultStudioLabel,
    defaultTrackLabel,
  ]);

  const runAction = async (fn) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setError('');
    try {
      const ok = await fn();
      if (ok === false) {
        throw new Error(
          t('music_lib.live.error_stage_start', {
            defaultValue: 'Audio could not start on stage. Check audio permissions and retry.',
          })
        );
      }
    } catch (err) {
      if (activeRef.current) {
        setError(
          err?.message ||
            t('music_lib.common.please_retry', {
              defaultValue: 'Please try again.',
            })
        );
      }
    } finally {
      lockRef.current = false;
    }
  };

  const handleBroadcastSelect = useCallback(
    (rawTrack, currentList) => {
      if (!rawTrack || !media) return;
      const songItem = toBroadcastSong(
        rawTrack,
        i18n.language,
        defaultStudioLabel,
        defaultTrackLabel
      );
      const listToUse = Array.isArray(currentList) && currentList.length > 0
        ? currentList.map((item) =>
            toBroadcastSong(item, i18n.language, defaultStudioLabel, defaultTrackLabel)
          )
        : broadcastPlaylist;

      const isSameSong = media?.musicSongId === songItem.id;
      if (isSameSong) {
        void runAction(() =>
          media.musicControl?.(media.musicPlaying ? 'pause' : 'resume')
        );
        return;
      }

      void runAction(async () => {
        const started = media.playMusic
          ? await media.playMusic(songItem, listToUse)
          : await media.startBroadcastMusic?.(songItem, listToUse);
        if (started !== false) {
          await Promise.resolve(
            media.musicControl
              ? media.musicControl('volume', volume)
              : media.setBroadcastMusicVolume?.(volume)
          ).catch(() => {});
        }
        return started;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [media, i18n.language, defaultStudioLabel, defaultTrackLabel, broadcastPlaylist, volume]
  );

  const handleStopStageMusic = () => {
    if (media?.stopMusic) {
      media.stopMusic();
    } else {
      media?.stopBroadcastMusic?.();
    }
  };

  const handleVolumeChange = (val) => {
    const clamped = Math.max(0, Math.min(1, Number(val) || 0));
    setVolume(clamped);
    if (media?.musicControl) {
      void media.musicControl('volume', clamped);
    } else {
      void media?.setBroadcastMusicVolume?.(clamped);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!rightsHolder.trim() || !claimDetails.trim()) {
      setError(
        t('music_lib.dmca.error_required', {
          defaultValue: 'Rights holder name and claim details are required.',
        })
      );
      return;
    }

    setSubmittingReport(true);
    setError('');
    setStatusNotice('');
    try {
      const res = await submitAudioCopyrightReport({
        rightsHolder: rightsHolder.trim(),
        details: claimDetails.trim(),
        trackId: reportTrack?.isBuiltIn ? null : reportTrack?.id || null,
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
      if (activeRef.current) {
        setStatusNotice(
          t('music_lib.dmca.submitted_notice', {
            defaultValue: 'Copyright report submitted for review.',
          })
        );
        setReportTrack(null);
        setRightsHolder('');
        setClaimDetails('');
        setEvidenceUrl('');
      }
    } catch (err) {
      if (activeRef.current) {
        setError(
          err?.message ||
            t('music_lib.dmca.error_submit', {
              defaultValue: 'Could not submit copyright report.',
            })
        );
      }
    } finally {
      if (activeRef.current) {
        setSubmittingReport(false);
      }
    }
  };

  const progressPercent =
    playbackStats.duration > 0
      ? Math.min(100, Math.max(0, (playbackStats.currentTime / playbackStats.duration) * 100))
      : 0;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="room-music-panel relative bg-slate-900/95 rounded-2xl border border-white/10 shadow-2xl text-white flex flex-col max-h-[76vh] overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-start justify-between gap-2 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Music className="w-4 h-4 text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-white truncate">
              {t('music_lib.live.panel_title', {
                defaultValue: 'Live Broadcast Music Library',
              })}
            </h4>
          </div>
          <p className="text-[11px] text-emerald-300/85 mt-0.5 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {t('music_lib.live.panel_subtitle', {
                defaultValue: 'My Library • Global Library • LiveKit Stage Mix',
              })}
            </span>
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Active Stage Broadcast Bar */}
      {activeTrackMeta && (
        <div className="mx-3.5 mt-2.5 p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/30 shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                  {media?.musicPlaying
                    ? t('music_lib.live.on_air_badge', {
                        defaultValue: 'On Air • Live Stage',
                      })
                    : t('music_lib.live.stage_paused_badge', {
                        defaultValue: 'Stage Paused',
                      })}
                </span>
              </div>
              <div className="text-xs font-bold text-white truncate">
                {activeTrackMeta.title}
              </div>
              <div className="text-[10px] text-emerald-200/85 truncate">
                <span className="text-emerald-200/60">
                  {t('music_lib.attribution.original_source', {
                    defaultValue: 'Original Source:',
                  })}
                </span>{' '}
                <span>{activeTrackMeta.original_source || activeTrackMeta.artist}</span> •{' '}
                <span>{licenseLabel(activeTrackMeta.license_type)}</span>
              </div>
              {(activeTrackMeta.publisher_name || activeTrackMeta.publisher_username) && (
                <div className="text-[10px] text-emerald-300/90 flex items-center gap-1 truncate">
                  <span className="text-emerald-200/60">
                    {t('music_lib.attribution.original_publisher', {
                      defaultValue: 'Publisher:',
                    })}
                  </span>
                  {activeTrackMeta.publisher_avatar ? (
                    <img
                      src={activeTrackMeta.publisher_avatar}
                      alt=""
                      className="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <User className="w-3 h-3 shrink-0" />
                  )}
                  <span className="font-semibold truncate">
                    {activeTrackMeta.publisher_name ||
                      t('music_lib.attribution.famo_creator', {
                        defaultValue: 'Famo Member',
                      })}
                  </span>
                  {activeTrackMeta.publisher_username && (
                    <span className="text-emerald-200/65 truncate" dir="ltr">
                      @{String(activeTrackMeta.publisher_username).replace(/^@/, '')}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => {
                  if (activeIndex > 0) {
                    handleBroadcastSelect(broadcastPlaylist[activeIndex - 1], broadcastPlaylist);
                  }
                }}
                title={t('music_lib.controls.previous', { defaultValue: 'Previous' })}
                aria-label={t('music_lib.controls.previous', { defaultValue: 'Previous' })}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white transition"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  void runAction(() =>
                    media.musicControl?.(media.musicPlaying ? 'pause' : 'resume')
                  )
                }
                aria-label={
                  media?.musicPlaying
                    ? t('music_lib.live.pause_stage_aria', {
                        defaultValue: 'Pause stage music',
                      })
                    : t('music_lib.live.resume_stage_aria', {
                        defaultValue: 'Resume stage music',
                      })
                }
                className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center font-bold transition"
              >
                {media?.musicPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                disabled={activeIndex < 0 || activeIndex >= broadcastPlaylist.length - 1}
                onClick={() => {
                  if (activeIndex >= 0 && activeIndex < broadcastPlaylist.length - 1) {
                    handleBroadcastSelect(broadcastPlaylist[activeIndex + 1], broadcastPlaylist);
                  }
                }}
                title={t('music_lib.controls.next', { defaultValue: 'Next' })}
                aria-label={t('music_lib.controls.next', { defaultValue: 'Next' })}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white transition"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleStopStageMusic}
                aria-label={t('music_lib.controls.stop_music', { defaultValue: 'Stop music' })}
                title={t('music_lib.controls.stop', { defaultValue: 'Stop' })}
                className="w-7 h-7 rounded-full bg-rose-500/80 hover:bg-rose-500 text-white flex items-center justify-center transition"
              >
                <Square className="w-3 h-3" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusNotice('');
                  setReportTrack(activeTrackMeta);
                }}
                title={t('music_lib.dmca.report_btn_title', {
                  defaultValue: 'Report Copyright / DMCA',
                })}
                className="px-2 h-7 rounded-lg bg-white/10 hover:bg-amber-500/30 text-[10px] font-semibold text-amber-200 flex items-center gap-1 transition"
              >
                <Flag className="w-3 h-3" />
                <span>{t('music_lib.dmca.badge', { defaultValue: 'DMCA' })}</span>
              </button>
            </div>
          </div>

          {/* Seek Bar */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-white/60 tabular-nums w-8">
              {formatTrackDuration(playbackStats.currentTime)}
            </span>
            <input
              type="range"
              aria-label={t('music_lib.controls.seek_aria', { defaultValue: 'Seek music' })}
              min="0"
              max="100"
              step="0.5"
              value={progressPercent}
              onChange={(e) => {
                const dur = playbackStats.duration || activeTrackMeta.duration_sec || 0;
                if (dur > 0) {
                  const targetSec = (Number(e.target.value) / 100) * dur;
                  void media?.musicControl?.('seek', targetSec);
                }
              }}
              className="flex-1 accent-emerald-400 h-1 cursor-pointer"
            />
            <span className="text-[10px] text-white/60 tabular-nums w-8 text-end">
              {formatTrackDuration(playbackStats.duration || activeTrackMeta.duration_sec)}
            </span>
          </div>
        </div>
      )}

      {/* Live Mix Volume Slider */}
      <div className="px-3.5 py-2 flex items-center gap-2.5 border-b border-white/10 shrink-0">
        <Volume2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
        <input
          type="range"
          aria-label={t('music_lib.controls.volume_aria', { defaultValue: 'Music volume' })}
          min="0"
          max="1"
          step="0.05"
          value={volume}
          onChange={(e) => handleVolumeChange(e.target.value)}
          className="flex-1 accent-emerald-400 h-1.5 cursor-pointer"
        />
        <span className="text-[11px] text-white/70 tabular-nums w-9 text-end">
          {Math.round(volume * 100)}%
        </span>
      </div>

      {/* Stage Alerts */}
      {(error || statusNotice) && (
        <div className="px-3.5 pt-2 space-y-1.5 shrink-0">
          {error && (
            <div
              role="alert"
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-200 flex items-center justify-between gap-2"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError('')}
                aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {statusNotice && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice('')}
                aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
                className="text-emerald-200/70 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2-Tier Music Library (My Library + Global Library + Upload Song) */}
      <MusicLibraryManager
        surface="live"
        variant="dark"
        canUsePrimaryAction={true}
        primaryActionLabel={t('music_lib.actions.broadcast_play', {
          defaultValue: 'Play Live',
        })}
        activeTrackId={media?.musicSongId || null}
        isPrimaryPlaying={Boolean(media?.musicPlaying)}
        onPrimaryAction={handleBroadcastSelect}
        previewVolume={volume}
        onBeforePreview={async () => {
          if (media?.musicPlaying) {
            await media?.musicControl?.('pause');
          }
        }}
        onTracksLoaded={setTracks}
        onUploadOpenChange={(isOpen) => {
          if (isOpen) {
            setReportTrack(null);
          }
        }}
        onTrackUploaded={(createdTrack) => {
          setTracks((prev) => [createdTrack, ...prev.filter((item) => item.id !== createdTrack.id)]);
        }}
        onReportTrack={(track) => {
          setStatusNotice('');
          setReportTrack(track);
        }}
      />

      {/* Inline DMCA / Copyright Report Form */}
      {reportTrack && (
        <form
          onSubmit={handleSubmitReport}
          className="mx-3.5 mb-3 p-3 rounded-xl bg-slate-950 border border-amber-400/40 space-y-2 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5 truncate">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {t('music_lib.dmca.modal_title', {
                  defaultValue: 'Report Copyright Issue: {{title}}',
                  title: trackDisplayTitle(reportTrack, i18n.language),
                })}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setReportTrack(null)}
              aria-label={t('music_lib.common.close', { defaultValue: 'Close' })}
              className="text-white/55 hover:text-white"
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
            className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
          />

          <textarea
            rows={2}
            required
            value={claimDetails}
            onChange={(e) => setClaimDetails(e.target.value)}
            placeholder={t('music_lib.dmca.claim_details_placeholder', {
              defaultValue: 'Describe the copyright claim...',
            })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none resize-none"
          />

          <input
            type="url"
            value={evidenceUrl}
            onChange={(e) => setEvidenceUrl(e.target.value)}
            placeholder={t('music_lib.dmca.evidence_url_placeholder', {
              defaultValue: 'Reference / evidence URL (https://... optional)',
            })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportTrack(null)}
              className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white/80"
            >
              {t('music_lib.common.cancel', { defaultValue: 'Cancel' })}
            </button>
            <button
              type="submit"
              disabled={submittingReport}
              className="px-3.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
  );
}

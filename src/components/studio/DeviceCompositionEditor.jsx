import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PhotoTimeline from './PhotoTimeline';
import LiveMixPreview from './LiveMixPreview';
import {
  composeOnDevice,
  deviceCompositionSupported,
  validatePhotos,
} from '../../lib/audioStudio/deviceComposition.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import { materializeLicensedTrackFile, licenseLabel } from '@/lib/studioService';

function ObjectPreview({ file, kind = 'image', nodeRef, downloadLabel, ...props }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  if (kind === 'download') {
    return (
      <a href={url || undefined} download={file.name}>
        {downloadLabel}
      </a>
    );
  }
  if (kind === 'image') return <img src={url || undefined} alt={props.alt || ''} {...props} />;
  if (kind === 'audio') return <audio ref={nodeRef} src={url || undefined} {...props} />;
  return <video src={url || undefined} {...props} />;
}

export default function DeviceCompositionEditor({
  sourceFile,
  initialEditorState,
  commitEditorState,
  onCommit,
  draftSaved = true,
  onBusyChange = () => {},
}) {
  const { t } = useTranslation();
  const initial = initialEditorState?.composition;
  const [photos, setPhotos] = useState(initial?.photos || []);
  const [seconds, setSeconds] = useState(initial?.seconds || 3);
  const [sound, setSound] = useState(initial?.sound || initialEditorState?.sound?.originalBlob || null);
  const [mix, setMix] = useState(
    initial?.mix || { original: sourceFile ? 0.8 : 0, added: 0.5, offset: initialEditorState?.mix?.offset || 0 }
  );
  const [duration, setDuration] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState(true);

  const [licensedOpen, setLicensedOpen] = useState(false);
  const [selectedLicensed, setSelectedLicensed] = useState(null);
  const [loadingLicensed, setLoadingLicensed] = useState(false);
  const [segments, setSegments] = useState(initial?.segments || []);
  const [previewPhoto, setPreviewPhoto] = useState(null);
  const [separate, setSeparate] = useState(
    initial?.separate ?? Boolean(initial?.segments?.some((item) => item.audioStart !== undefined))
  );

  const segmentEnd = useRef(null);
  const liveStop = useRef();
  const controller = useRef();
  const alive = useRef(true);
  const lock = useRef(false);
  const audio = useRef();
  const photosInput = useRef();
  const soundInput = useRef();

  const timeline = () => {
    let cursor = 0;
    return photos.map((_, i) => {
      const item = {
        duration: segments[i]?.duration ?? seconds,
        audioStart: segments[i]?.audioStart ?? mix.offset + cursor,
      };
      cursor += item.duration;
      return item;
    });
  };

  const change = (callback) => {
    setResult(null);
    setError('');
    audio.current?.pause();
    segmentEnd.current = null;
    setPreviewPhoto(null);
    liveStop.current?.();
    callback();
  };

  const updateSegment = (index, field, value) =>
    change(() =>
      setSegments(
        timeline().map((item, i) => ({
          duration: item.duration,
          audioStart: item.audioStart,
          ...(i === index ? { [field]: value } : {}),
        }))
      )
    );

  const snapshot = () => ({
    ...initialEditorState,
    composition: { photos, seconds, sound, mix, segments, separate },
    pendingJob: null,
  });

  const persist = useRef(commitEditorState);
  persist.current = commitEditorState;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!persist.current) {
      setSaved(true);
      return undefined;
    }
    setSaved(false);
    let active = true;
    Promise.resolve(persist.current(snapshot()))
      .then(() => {
        if (active) setSaved(true);
      })
      .catch(() => {
        if (active) setError(t('studio_ai.composition.err_save_settings'));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, seconds, sound, mix, segments, separate]);

  useEffect(() => {
    if (!busy) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  async function handleLicensedSelect(track) {
    if (!track) {
      setSelectedLicensed(null);
      return;
    }
    setSelectedLicensed(track);
    setLoadingLicensed(true);
    setError('');
    try {
      const rawFile = await materializeLicensedTrackFile(track);
      if (!alive.current) return;
      const file = new File(
        [rawFile],
        `${track.title || 'Famo'} — ${track.artist_name || 'Famo'} (${licenseLabel(track.license_type)})`,
        { type: rawFile.type }
      );
      change(() => {
        setSound(file);
        setDuration(0);
        setMix((m) => ({ ...m, offset: 0 }));
      });
    } catch {
      if (alive.current) setError(t('studio_ai.composition.err_prepare_licensed'));
    } finally {
      if (alive.current) setLoadingLicensed(false);
    }
  }

  async function prepare() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setError('');
    setResult(null);
    setProgress(0);
    audio.current?.pause();
    liveStop.current?.();
    controller.current = new AbortController();
    try {
      if (persist.current) await persist.current(snapshot());
      if (!alive.current) return;
      const output = await composeOnDevice({
        videoFile: sourceFile,
        photos,
        photoSegments: separate ? segments : segments.map((item) => ({ duration: item.duration })),
        secondsPerPhoto: seconds,
        soundFile: sound,
        mix,
        signal: controller.current.signal,
        onProgress: (p) => {
          if (alive.current) setProgress(p);
        },
      });
      if (alive.current) setResult(output);
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      lock.current = false;
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  async function save() {
    if (!result || lock.current) return;
    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    try {
      await onCommit(result, {
        ...snapshot(),
        embeddedAudio: true,
        composition: undefined,
        mix: { original: 1, added: 0, offset: 0, sound: false },
        pendingJob: null,
      });
    } catch {
      if (alive.current) setError(t('studio_ai.composition.err_save_prepared'));
    } finally {
      lock.current = false;
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  function selectPhotos(files) {
    try {
      const next = [...files];
      validatePhotos(next, seconds);
      change(() => {
        setPhotos(next);
        setSegments([]);
        setSeparate(false);
      });
    } catch (e) {
      setError(e.message);
    }
  }

  const supported = deviceCompositionSupported();

  return (
    <section
      className="audio-draft panel device-composition"
      aria-label={
        sourceFile
          ? t('studio_ai.composition.aria_video_music')
          : t('studio_ai.composition.aria_photos_music')
      }
    >
      <h2>
        {sourceFile
          ? `🎵 ${t('studio_ai.composition.heading_video_music')}`
          : `🖼️ ${t('studio_ai.composition.heading_photos_music')}`}
      </h2>
      <p>{t('studio_ai.composition.subtitle')}</p>
      {!supported && <p role="alert">{t('studio_ai.composition.unsupported_browser')}</p>}

      <fieldset disabled={busy || loadingLicensed}>
        {sourceFile && (
          <button
            type="button"
            disabled={!draftSaved}
            onClick={() =>
              onCommit(sourceFile, {
                embeddedAudio: true,
                mix: { original: 1, added: 0, offset: 0, sound: false },
              }).catch(() => setError(t('studio_ai.composition.err_save_original')))
            }
          >
            {t('studio_ai.composition.use_original_btn')}
          </button>
        )}

        {!sourceFile && (
          <>
            <button type="button" onClick={() => photosInput.current.click()}>
              🖼️ {t('studio_ai.composition.choose_photos_btn')}
            </button>
            <input
              ref={photosInput}
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              aria-label={t('studio_ai.composition.choose_photos_aria')}
              onChange={(e) => {
                selectPhotos(e.target.files);
                e.target.value = '';
              }}
            />
            {separate && (
              <button
                type="button"
                onClick={() =>
                  change(() => {
                    setSeparate(false);
                    setSegments(photos.map((_, i) => ({ duration: segments[i]?.duration ?? seconds })));
                  })
                }
              >
                🎞 {t('studio_ai.composition.continuous_track_btn')}
              </button>
            )}
            {!separate && (
              <PhotoTimeline
                photos={photos}
                segments={segments}
                seconds={seconds}
                sound={sound}
                mix={mix}
                stopRef={liveStop}
                disabled={busy}
                onDurations={(values) => change(() => setSegments(values.map((d) => ({ duration: d }))))}
                onMove={(index) =>
                  change(() => {
                    const next = [...photos];
                    const times = photos.map((_, i) => ({ duration: segments[i]?.duration ?? seconds }));
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    [times[index - 1], times[index]] = [times[index], times[index - 1]];
                    setPhotos(next);
                    setSegments(times);
                  })
                }
                onRemove={(index) =>
                  change(() => {
                    setSegments(
                      photos
                        .map((_, i) => ({ duration: segments[i]?.duration ?? seconds }))
                        .filter((_, i) => i !== index)
                    );
                    setPhotos(photos.filter((_, i) => i !== index));
                  })
                }
              />
            )}
            <details>
              <summary>{t('studio_ai.composition.advanced_separate_summary')}</summary>
              <label>
                <input
                  type="checkbox"
                  checked={separate}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    change(() => {
                      setSeparate(checked);
                      if (!checked) {
                        setSegments(photos.map((_, i) => ({ duration: segments[i]?.duration ?? seconds })));
                      }
                    });
                  }}
                />
                {t('studio_ai.composition.separate_starts_checkbox')}
              </label>
              {separate && (
                <>
                  <div className="moment-photo-list">
                    {photos.map((file, index) => (
                      <div key={index}>
                        <ObjectPreview
                          file={file}
                          alt={t('studio_ai.composition.photo_alt', { index: index + 1 })}
                          style={{ width: 80, height: 80, objectFit: 'contain' }}
                        />
                        <span>
                          {index + 1}. {file.name}
                        </span>
                        <button
                          type="button"
                          aria-label={t('studio_ai.composition.move_photo_earlier_aria', { index: index + 1 })}
                          disabled={!index}
                          onClick={() =>
                            change(() =>
                              setPhotos((list) => {
                                const times = timeline();
                                [times[index - 1], times[index]] = [times[index], times[index - 1]];
                                setSegments(times);
                                const next = [...list];
                                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                return next;
                              })
                            )
                          }
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          aria-label={t('studio_ai.composition.remove_photo_aria', { index: index + 1 })}
                          onClick={() =>
                            change(() =>
                              setPhotos((list) => {
                                setSegments(timeline().filter((_, i) => i !== index));
                                return list.filter((_, i) => i !== index);
                              })
                            )
                          }
                        >
                          ✕
                        </button>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <label>
                            {t('studio_ai.composition.photo_duration_label')}
                            <input
                              aria-label={t('studio_ai.composition.photo_duration_aria', { index: index + 1 })}
                              type="number"
                              min="1"
                              max="10"
                              step=".1"
                              value={segments[index]?.duration ?? seconds}
                              onChange={(e) => updateSegment(index, 'duration', Number(e.target.value))}
                            />
                          </label>
                          <label>
                            {t('studio_ai.composition.music_starts_at_label')}
                            <input
                              aria-label={t('studio_ai.composition.music_starts_at_aria', { index: index + 1 })}
                              type="number"
                              min="0"
                              step=".1"
                              value={
                                segments[index]?.audioStart ??
                                mix.offset +
                                  photos
                                    .slice(0, index)
                                    .reduce((sum, _, i) => sum + (segments[i]?.duration ?? seconds), 0)
                              }
                              onChange={(e) => updateSegment(index, 'audioStart', Number(e.target.value))}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!duration}
                            onClick={() => {
                              try {
                                const item = timeline()[index];
                                if (item.audioStart + item.duration > duration + 0.01) {
                                  throw new Error(t('studio_ai.composition.err_segment_beyond_music'));
                                }
                                audio.current.pause();
                                audio.current.currentTime = item.audioStart;
                                audio.current.volume = mix.added;
                                segmentEnd.current = item.audioStart + item.duration;
                                setPreviewPhoto(index);
                                void audio.current
                                  .play()
                                  .catch(() => setError(t('studio_ai.composition.err_tap_preview_again')));
                              } catch (e) {
                                setError(e.message);
                              }
                            }}
                          >
                            ▶ {t('studio_ai.composition.preview_photo_music', { index: index + 1 })}
                          </button>
                          {previewPhoto === index && (
                            <ObjectPreview
                              file={file}
                              alt={t('studio_ai.composition.selected_photo_preview_alt')}
                              style={{ width: '100%', height: 200, objectFit: 'contain' }}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <label>
                    {t('studio_ai.composition.seconds_per_photo_label')}
                    <input
                      aria-label={t('studio_ai.composition.seconds_per_photo_label')}
                      type="number"
                      min="1"
                      max="10"
                      value={seconds}
                      onChange={(e) =>
                        change(() => {
                          const val = Number(e.target.value);
                          setSeconds(val);
                          setSegments((items) => items.map((item) => ({ ...item, duration: val })));
                        })
                      }
                    />
                  </label>
                  <p>
                    {t('studio_ai.composition.total_duration_summary', {
                      total: photos
                        .reduce((sum, _, i) => sum + (segments[i]?.duration ?? seconds), 0)
                        .toFixed(1),
                    })}
                  </p>
                </>
              )}
            </details>
          </>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" onClick={() => soundInput.current.click()}>
            🎵 {t('studio_ai.composition.upload_sound_btn')}
          </button>
          <button type="button" onClick={() => setLicensedOpen(true)}>
            🎶 {t('studio_ai.composition.choose_licensed_btn')}
          </button>
        </div>
        <input
          hidden
          ref={soundInput}
          type="file"
          accept="audio/*"
          aria-label={t('studio_ai.composition.composition_sound_aria')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && f.size <= 25 * 1024 * 1024) {
              change(() => {
                setSelectedLicensed(null);
                setSound(f);
                setDuration(0);
                setMix((m) => ({ ...m, offset: 0 }));
              });
            } else if (f) {
              setError(t('studio_ai.composition.err_sound_size'));
            }
            e.target.value = '';
          }}
        />
        {loadingLicensed && <p role="status">{t('studio_ai.composition.preparing_licensed')}</p>}
        {sound && (
          <>
            <p>{sound.name}</p>
            <ObjectPreview
              file={sound}
              kind="audio"
              controls
              nodeRef={audio}
              onPlay={() => liveStop.current?.()}
              onTimeUpdate={(e) => {
                if (segmentEnd.current !== null && e.target.currentTime >= segmentEnd.current) {
                  e.target.pause();
                  segmentEnd.current = null;
                  setPreviewPhoto(null);
                }
              }}
              onLoadedMetadata={(e) =>
                setDuration(Number.isFinite(e.target.duration) ? e.target.duration : 0)
              }
              onError={() => setError(t('studio_ai.composition.err_sound_unplayable'))}
              style={{ width: '100%' }}
            />
            <label>
              {sourceFile || !separate
                ? t('studio_ai.composition.music_start_label', {
                    offset: mix.offset.toFixed(1),
                    duration: duration.toFixed(1),
                  })
                : t('studio_ai.composition.default_music_start_label', {
                    offset: mix.offset.toFixed(1),
                    duration: duration.toFixed(1),
                  })}
              <input
                aria-label={t('studio_ai.composition.composition_music_start_aria')}
                type="range"
                min="0"
                max={Math.max(0, duration - 0.1)}
                step=".1"
                value={mix.offset}
                onChange={(e) => change(() => setMix((m) => ({ ...m, offset: Number(e.target.value) })))}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                liveStop.current?.();
                audio.current.currentTime = mix.offset;
                void audio.current
                  .play()
                  .catch(() => setError(t('studio_ai.composition.err_tap_play_preview')));
              }}
            >
              ▶ {t('studio_ai.composition.preview_selected_start_btn')}
            </button>
            <button
              type="button"
              onClick={() =>
                change(() =>
                  setMix((m) => ({
                    ...m,
                    offset: Math.max(0, Math.min(audio.current.currentTime, duration - 0.1)),
                  }))
                )
              }
            >
              📍 {t('studio_ai.composition.use_current_time_btn')}
            </button>
          </>
        )}

        {sourceFile && sound && (
          <LiveMixPreview
            key={sourceFile.name + sourceFile.lastModified}
            file={sourceFile}
            sound={sound}
            mix={mix}
            disabled={busy}
            stopRef={liveStop}
            onError={setError}
          />
        )}

        {['original', 'added']
          .filter((k) => sourceFile || k === 'added')
          .map((k) => (
            <label key={k}>
              {k === 'original'
                ? t('studio_ai.composition.original_audio_level', { percent: Math.round(mix[k] * 100) })
                : t('studio_ai.composition.added_music_level', { percent: Math.round(mix[k] * 100) })}
              <input
                type="range"
                min="0"
                max="1"
                step=".05"
                aria-label={
                  k === 'original'
                    ? t('studio_ai.composition.original_audio_aria')
                    : t('studio_ai.composition.added_music_aria')
                }
                value={mix[k]}
                onChange={(e) => {
                  setResult(null);
                  setError('');
                  setMix((m) => ({ ...m, [k]: Number(e.target.value) }));
                }}
              />
            </label>
          ))}

        <small>{t('studio_ai.composition.mix_proportional_note')}</small>
        <button
          type="button"
          className="moment-prepare"
          disabled={!supported || !sound || !saved || !draftSaved || (!sourceFile && !photos.length)}
          onClick={prepare}
        >
          🎬 {error ? t('studio_ai.composition.retry_prepare_btn') : t('studio_ai.composition.prepare_btn')}
        </button>

        {((busy && !result) || result) && (
          <div className="moment-preparation-status">
            <div
              className="moment-progress-ring"
              role="progressbar"
              aria-label={t('studio_ai.composition.progress_aria')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={result ? 100 : Math.min(99, Math.floor(progress * 100))}
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="moment-progress-track" cx="50" cy="50" r="42" />
                <circle
                  className="moment-progress-value"
                  cx="50"
                  cy="50"
                  r="42"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={100 - (result ? 100 : Math.min(99, Math.floor(progress * 100)))}
                />
              </svg>
              <strong>{result ? 100 : Math.min(99, Math.floor(progress * 100))}%</strong>
            </div>
            <p role="status">
              {result
                ? busy
                  ? t('studio_ai.composition.saving_video')
                  : `✓ ${t('studio_ai.composition.ready_to_publish')}`
                : t('studio_ai.composition.preparing_video')}
            </p>
            <p>
              {result
                ? t('studio_ai.composition.save_continue_hint')
                : t('studio_ai.composition.keep_page_open_hint')}
            </p>
          </div>
        )}

        {result && (
          <>
            <ObjectPreview
              file={result}
              kind="video"
              controls
              playsInline
              aria-label={t('studio_ai.composition.prepared_video_aria')}
              style={{ width: '100%', maxHeight: '48svh', objectFit: 'contain' }}
            />
            <ObjectPreview
              file={result}
              kind="download"
              downloadLabel={t('studio_ai.composition.download_prepared_btn')}
            />
            <button type="button" onClick={save}>
              ✓ {t('studio_ai.composition.save_continue_btn')}
            </button>
          </>
        )}
      </fieldset>

      <AudioPickerSheet
        open={licensedOpen}
        onOpenChange={setLicensedOpen}
        selectedTrack={selectedLicensed}
        hideMixControls
        autoCloseOnSelect
        onSelect={handleLicensedSelect}
        onSelectTrack={handleLicensedSelect}
      />

      {busy && !result && (
        <button type="button" onClick={() => controller.current?.abort()}>
          ✕ {t('studio_ai.composition.cancel_prepare_btn')}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

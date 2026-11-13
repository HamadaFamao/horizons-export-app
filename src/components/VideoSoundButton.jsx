import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, VolumeX } from 'lucide-react';
import './video-sound.css';
import {
  applyVideoSound,
  setVideoMutedPreference,
  subscribeVideoSound,
} from '@/lib/videoSoundPreference';

export default function VideoSoundButton({ videoRef, source, onSoundChange }) {
  const { t } = useTranslation();
  const [silent, setSilent] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => setSilent(video.muted || video.volume === 0);
    const apply = () => {
      applyVideoSound(video);
      sync();
    };
    apply();
    const unsubscribe = subscribeVideoSound(apply);
    video.addEventListener('volumechange', sync);
    video.addEventListener('loadedmetadata', apply);
    return () => {
      video.removeEventListener('volumechange', sync);
      video.removeEventListener('loadedmetadata', apply);
      unsubscribe();
    };
  }, [videoRef, source]);

  const label = silent ? t('s1.video_sound.unmute') : t('s1.video_sound.mute');

  return (
    <button
      type="button"
      className="famo-video-sound"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        const video = videoRef.current;
        if (!video) return;
        const nextMuted = !(video.muted || video.volume === 0);
        if (!nextMuted && video.volume === 0) video.volume = 1;
        video.muted = nextMuted;
        setVideoMutedPreference(nextMuted);
        onSoundChange?.(nextMuted);
        setSilent(nextMuted);
      }}
    >
      {silent ? <VolumeX size={21} aria-hidden="true" /> : <Volume2 size={21} aria-hidden="true" />}
    </button>
  );
}

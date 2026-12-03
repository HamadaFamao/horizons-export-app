import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import VoiceEffectsPanel from '@/components/room/VoiceEffectsPanel';
import LiveMusicLibrary from './LiveMusicLibrary';
import { SOUNDBOARD_PADS } from '@/lib/liveSoundboard';

export default function LiveAudioTools({
  userId,
  media,
  canPlayMusic,
  initialTab = 'voice',
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  const resolveInitialTab = (next) => {
    if (next === 'soundboard') return 'soundboard';
    if (canPlayMusic && next === 'music') return 'music';
    return 'voice';
  };

  const [tab, setTab] = useState(() => resolveInitialTab(initialTab));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    if (initialTab === 'soundboard') setTab('soundboard');
    else if (!canPlayMusic && tab === 'music') setTab('voice');
    else if (initialTab === 'music' && canPlayMusic) setTab('music');
  }, [canPlayMusic, initialTab]);

  const run = async (action) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      if ((await action()) === false) setError(t('s3.audioTools.errorStart'));
    } catch {
      setError(t('s3.audioTools.errorUnavailable'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="live-audio-tools">
      <nav className="live-audio-tabs" aria-label={t('s3.audioTools.sectionsAria')}>
        <button
          type="button"
          disabled={busy}
          aria-pressed={tab === 'voice'}
          onClick={() => setTab('voice')}
        >
          🎙 {t('s3.audioTools.voiceEffects')}
        </button>
        {canPlayMusic && (
          <button
            type="button"
            aria-pressed={tab === 'music'}
            onClick={() => setTab('music')}
          >
            ♫ {t('s3.audioTools.musicLibrary')}
          </button>
        )}
        <button
          type="button"
          aria-pressed={tab === 'soundboard'}
          onClick={() => setTab('soundboard')}
        >
          🔊 {isAr ? 'المؤثرات' : 'Soundboard'}
        </button>
      </nav>

      {tab === 'soundboard' ? (
        <div>
          <div className="live-duck-card">
            <div>
              <strong>
                {isAr ? 'خفض الموسيقى تلقائياً عند التحدث' : 'Auto-Duck Music on Voice'}
              </strong>
              <small>
                {media?.musicDucked
                  ? isAr
                    ? 'نشط الآن: الموسيقى منخفضة أثناء حديثك'
                    : 'Ducking active while you speak'
                  : isAr
                    ? 'يخفض صوت الموسيقى تلقائياً عند كلام المذيع'
                    : 'Automatically lowers music when host speaks'}
              </small>
            </div>
            <button
              type="button"
              className="live-sheet-chip"
              aria-pressed={media?.autoDucking !== false}
              onClick={() => media?.setAutoDucking?.(!(media?.autoDucking !== false))}
            >
              {media?.autoDucking !== false
                ? isAr
                  ? 'مفعّل'
                  : 'ON'
                : isAr
                  ? 'معطّل'
                  : 'OFF'}
            </button>
          </div>

          <div className="live-soundboard-grid">
            {SOUNDBOARD_PADS.map((pad) => (
              <button
                key={pad.id}
                type="button"
                className="live-soundboard-pad"
                style={{ borderColor: `${pad.color}44` }}
                onClick={() => void media?.playSoundboard?.(pad.id)}
              >
                <span>{pad.icon}</span>
                <small>{isAr ? pad.labelAr : pad.labelEn}</small>
              </button>
            ))}
          </div>
        </div>
      ) : tab === 'voice' || !canPlayMusic ? (
        <VoiceEffectsPanel
          embedded
          activeFilter={media.audioEffect || 'none'}
          changeVoiceFilter={(id) => run(() => media.effect(id))}
        />
      ) : (
        <LiveMusicLibrary
          userId={userId}
          media={media}
          onClose={() => setTab('voice')}
        />
      )}

      {error && <p role="alert">{error}</p>}
    </section>
  );
}

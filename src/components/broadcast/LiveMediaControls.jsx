import React from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  LayoutGrid,
  Loader2,
  MonitorUp,
  MonitorOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

// These controls use the same device action as Settings. They never grant media access.
export default function LiveMediaControls({
  camera,
  mic,
  busy,
  connected,
  micBlocked,
  onDevice,
  onSwitchCamera,
  mirrored = false,
  onToggleMirror,
  onFilters,
  filterActive = false,
  onStage,
  guestCount = 0,
  pkActive = false,
  screenSharing = false,
  onScreenShare,
  isGaming = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  return (
    <div className="live-quick-media" role="group" aria-label={t('s3.mediaControls.aria_label')}>
      {onSwitchCamera && (
        <button
          type="button"
          title={t('s3.studioTools.flipCamera')}
          aria-label={t('s3.studioTools.flipCamera')}
          disabled={!!busy || !connected || !camera}
          onClick={onSwitchCamera}
        >
          {busy === 'switch' ? <Loader2 className="live-device-spinner" size={19} /> : <RefreshCw size={19} />}
        </button>
      )}
      {onToggleMirror && (
        <button
          type="button"
          data-testid="live-mirror-camera-btn"
          title={isAr ? (mirrored ? 'إيقاف وضع المرآة' : 'وضع المرآة (عكس اليمين واليسار)') : mirrored ? 'Mirror Off' : 'Mirror Camera'}
          aria-label={isAr ? 'وضع المرآة (عكس اليمين واليسار)' : 'Mirror Camera'}
          aria-pressed={!!mirrored}
          disabled={!!busy || !connected || !camera}
          onClick={onToggleMirror}
        >
          <FlipHorizontal2 size={19} />
        </button>
      )}
      {onFilters && (
        <button
          type="button"
          title={t('s3.studioTools.filters')}
          aria-label={t('s3.studioTools.filters')}
          aria-pressed={!!filterActive}
          disabled={!!busy || !connected}
          onClick={onFilters}
        >
          <Sparkles size={19} />
        </button>
      )}
      {onScreenShare && !pkActive && (
        <button
          type="button"
          data-testid="live-screen-share-btn"
          data-gaming={isGaming || undefined}
          title={screenSharing ? (isAr ? 'إيقاف مشاركة الشاشة' : 'Stop Screen Share') : isAr ? 'مشاركة شاشة اللعبة' : 'Share Screen'}
          aria-label={screenSharing ? (isAr ? 'إيقاف مشاركة الشاشة' : 'Stop Screen Share') : isAr ? 'مشاركة شاشة اللعبة' : 'Share Screen'}
          aria-pressed={!!screenSharing}
          disabled={!!busy || !connected}
          onClick={onScreenShare}
        >
          {screenSharing ? <MonitorOff size={19} /> : <MonitorUp size={19} />}
        </button>
      )}
      {onStage && (
        <button
          type="button"
          className="live-quick-stage-btn"
          title={t('s3.studioTools.stageComposer')}
          aria-label={t('s3.studioTools.stageComposer')}
          disabled={!!busy || pkActive}
          onClick={onStage}
        >
          <LayoutGrid size={19} />
          {guestCount > 0 && <b>{guestCount}</b>}
        </button>
      )}
      {[
        {
          kind: 'camera',
          on: camera,
          Icon: camera ? Camera : CameraOff,
          label: camera ? t('s3.mediaControls.turn_camera_off') : t('s3.mediaControls.turn_camera_on'),
        },
        {
          kind: 'mic',
          on: mic,
          Icon: mic ? Mic : MicOff,
          label: mic ? t('s3.mediaControls.mute_mic') : t('s3.mediaControls.turn_mic_on'),
        },
      ].map(({ kind, on, Icon, label }) => (
        <button
          key={kind}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={!!on}
          aria-busy={busy === kind}
          disabled={!!busy || !connected || (kind === 'mic' && micBlocked && !on)}
          onClick={() => onDevice(kind, !on)}
        >
          {busy === kind ? <Loader2 className="live-device-spinner" size={20} /> : <Icon size={20} />}
        </button>
      ))}
    </div>
  );
}

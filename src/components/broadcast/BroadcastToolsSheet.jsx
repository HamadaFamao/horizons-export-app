import React, { useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import useShareViewport from '@/hooks/useShareViewport';

// Only the overlay responds to the visual viewport; the stage never resizes.
const TRANSPARENT_PANELS = new Set(['filters', 'layout', 'audio', 'soundboard']);
export default function BroadcastToolsSheet({ panel, onClose, children, classic = false, transparent }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const isTransparent = typeof transparent === 'boolean' ? transparent : TRANSPARENT_PANELS.has(panel);
  const drag = useRef(null);
  const content = useRef(null);
  const input = useRef(null);
  const viewport = useShareViewport(!!panel, input);
  const titles = {
    filters: t('s3.toolsSheet.titles.filters'),
    globalMessage: t('s3.toolsSheet.titles.globalMessage'),
    audio: t('s3.toolsSheet.titles.audio'),
    music: t('s3.toolsSheet.titles.music'),
    soundboard: isAr ? 'لوحة المؤثرات الصوتية' : 'Soundboard & Audio',
    goal: isAr ? 'هدف الهدايا المباشر' : 'Live Gift Goal',
    interact: isAr ? 'الاستطلاعات والأسئلة المباشرة' : 'Live Polls & Q&A',
    overlays: isAr ? 'طبقات الشاشة والاستوديو' : 'Screen Overlays',
    engagement: isAr ? 'تفاعل المشاهدين (للمذيع)' : 'Viewer Engagement (Host)',
    more: t('s3.toolsSheet.titles.more'),
    gifts: t('s3.toolsSheet.titles.gifts'),
    settings: t('s3.toolsSheet.titles.settings'),
    layout: t('s3.toolsSheet.titles.layout'),
    studio: t('s3.toolsSheet.titles.studio'),
    effects: t('s3.toolsSheet.titles.effects'),
    moderators: t('s3.toolsSheet.titles.moderators'),
    participant: t('s3.toolsSheet.titles.participant'),
    audience: t('s3.toolsSheet.titles.audience'),
    guests: t('s3.toolsSheet.titles.guests'),
    share: t('s3.toolsSheet.titles.share'),
    chat: t('s3.toolsSheet.titles.chat'),
    chatHistory: t('s3.toolsSheet.titles.chatHistory'),
  };
  const description =
    panel === 'gifts'
      ? t('s3.toolsSheet.descriptions.gifts')
      : panel === 'share'
        ? t('s3.toolsSheet.descriptions.share')
        : panel === 'music'
          ? t('s3.toolsSheet.descriptions.music')
          : t('s3.toolsSheet.descriptions.default');
  return (
    <Dialog.Root
      open={!!panel}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="live-sheet-overlay" data-transparent={isTransparent || undefined} />
        <Dialog.Content
          ref={content}
          onOpenAutoFocus={(e) => {
            const field = panel === 'chat' && content.current?.querySelector('input');
            if (field) {
              e.preventDefault();
              field.focus({ preventScroll: true });
            }
          }}
          className="live-tools-sheet broadcast-page"
          data-panel={panel}
          data-compact-header={panel === 'filters' || undefined}
          data-transparent={isTransparent || undefined}
          data-classic-management={classic || undefined}
          data-keyboard={viewport.typing || undefined}
          style={viewport.style}
          onFocusCapture={(e) => {
            if (e.target.matches('input,textarea')) input.current = e.target;
          }}
        >
          <button
            className="live-sheet-handle"
            aria-label={t('s3.toolsSheet.dragToClose')}
            onPointerDown={(e) => {
              drag.current = e.clientY;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (drag.current !== null && e.clientY - drag.current > 60) onClose();
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            <span />
          </button>
          <header className="live-sheet-heading">
            <div>
              <Dialog.Title>{titles[panel] || t('s3.toolsSheet.titles.studio')}</Dialog.Title>
              <Dialog.Description>{description}</Dialog.Description>
            </div>
            <Dialog.Close aria-label={t('s3.toolsSheet.closePanel')}>
              <X size={20} />
            </Dialog.Close>
          </header>
          <div className="live-sheet-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { GLOBAL_MESSAGE_TEMPLATES } from '@/lib/globalMessageTemplates';
import './global-message-composer.css';

export default function GlobalMessageComposer({
  globalMsgText,
  setGlobalMsgText,
  sendingGlobalMsg,
  sendGlobalMessage,
  showTemplates,
  setShowTemplates,
  globalMsgCooldown,
  globalMsgCooldownSeconds = 0,
  setIsGlobalMsgMode,
  templatesBelow = false,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const isRtl = dir === 'rtl';
  const isCoolingDown = Boolean(globalMsgCooldown || globalMsgCooldownSeconds > 0);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (!globalMsgText?.trim() || sendingGlobalMsg || isCoolingDown) return;
      e.preventDefault();
      sendGlobalMessage?.();
    }
  };

  return (
    <div dir={dir} className="relative famo-global-composer">
      {showTemplates && (
        <div
          className={
            (templatesBelow ? 'top-full mt-2 ' : 'bottom-full mb-2 ') +
            `absolute inset-x-0 z-50
            bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-2xl
            border border-amber-500/20 overflow-hidden`
          }
        >
          <div className="px-3 py-2 border-b border-white/10">
            <span className="text-xs text-amber-400 font-bold">
              {t('s2.roomChat.quickTemplates')}
            </span>
          </div>
          <div className="p-2 space-y-1 max-h-[200px] overflow-y-auto">
            {GLOBAL_MESSAGE_TEMPLATES.map((template) => {
              const templateText = t(`s2.roomChat.templateText_${template.id}`);
              const templateHint = t(`s2.roomChat.templateHint_${template.id}`);
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => {
                    setGlobalMsgText(templateText);
                    setShowTemplates(false);
                  }}
                  className="w-full text-start px-3 py-2 rounded-xl hover:bg-white/10 transition text-sm text-white/80"
                >
                  {templateText}
                  <span className="text-white/40 text-xs ms-1">
                    {templateHint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="global-message-row">
        <div className="global-message-editor">
          <input
            className="global-message-input"
            type="text"
            dir="auto"
            value={globalMsgText}
            maxLength={100}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              if ([...e.target.value].length <= 100) setGlobalMsgText(e.target.value);
            }}
            placeholder={t('s2.roomChat.globalMessagePlaceholder')}
            aria-label={t('s2.roomChat.globalMessageAria')}
          />
          <small className="global-message-count" aria-live="polite">
            {[...globalMsgText].length}/100
          </small>
        </div>
        <div className="global-message-cost" aria-label={t('s2.roomChat.cost100CoinsAria')}>
          {t('s2.roomChat.cost100Coins')}
        </div>
        <button
          type="button"
          onClick={() => setShowTemplates((prev) => !prev)}
          className="global-message-templates"
          title={t('s2.roomChat.templatesTitle')}
          aria-label={t('s2.roomChat.chooseTemplateAria')}
        >
          {t('s2.roomChat.templatesBtn')}
        </button>
        <button
          type="button"
          onClick={sendGlobalMessage}
          aria-label={t('s2.roomChat.sendGlobalMessageAria')}
          disabled={!globalMsgText.trim() || sendingGlobalMsg || isCoolingDown}
          className="global-message-send"
        >
          {sendingGlobalMsg ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <span aria-hidden="true">{isRtl ? '←' : '→'}</span>
          )}
        </button>
        <button
          type="button"
          aria-label={t('s2.roomChat.clearCloseGlobalMessageAria')}
          onClick={() => {
            setIsGlobalMsgMode(false);
            setGlobalMsgText('');
            setShowTemplates(false);
          }}
          className="global-message-clear"
        >
          ✕
        </button>
      </div>

      {isCoolingDown && (
        <p className="global-message-cooldown text-[11px] font-semibold text-amber-500 text-center mt-1">
          {globalMsgCooldownSeconds > 0
            ? t('s2.roomChat.globalMessageCooldownSeconds', {
                seconds: globalMsgCooldownSeconds,
                defaultValue: 'Wait {{seconds}}s before sending another global message',
              })
            : t('s2.roomChat.globalMessageCooldown')}
        </p>
      )}
    </div>
  );
}

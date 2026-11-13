import React from 'react';
import { useTranslation } from 'react-i18next';

export default function ChatUnlockCountdownBanner({ timeRemaining, openUntilLabel }) {
  const { t, i18n } = useTranslation();

  if (!timeRemaining || !openUntilLabel) {
    return null;
  }

  return (
    <div
      dir={i18n.dir()}
      className="bg-gradient-to-r from-blue-50 to-indigo-50 border-s-4 border-blue-400 rounded-lg p-3 mb-4 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">🔓</span>
          <div>
            <p className="text-sm font-semibold text-blue-900">
              {t('s2.chatPage.chatIsUnlocked')}
            </p>
            <p className="text-xs text-blue-700 mt-0.5">
              {t('s2.chatPage.unlockedUntilCountdown', {
                remaining: timeRemaining,
                until: openUntilLabel,
              })}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

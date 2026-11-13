import React from 'react';
import { useTranslation } from 'react-i18next';

export default function ChatLockedBanner({ timeRemaining, userIsVIP }) {
  const { t, i18n } = useTranslation();

  return (
    <div
      dir={i18n.dir()}
      className="bg-gradient-to-r from-amber-50 to-orange-50 border-s-4 border-amber-400 rounded-lg p-4 mb-4 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <div className="text-2xl mt-1">🔒</div>
        <div className="flex-1">
          <p className="font-semibold text-amber-900">
            {t('s2.chatPage.thisChatIsLocked')}
          </p>
          <p className="text-sm text-amber-800 mt-1">
            {userIsVIP ? (
              <>{t('s2.chatPage.vipUnlockedNotice')}</>
            ) : (
              <>
                {t('s2.chatPage.sendGiftToUnlockPrompt')}
                {timeRemaining && timeRemaining !== 'Locked' && (
                  <span className="block mt-1 text-xs text-amber-700">
                    {t('s2.chatPage.availableAgainIn', { time: timeRemaining })}
                  </span>
                )}
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

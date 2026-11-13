import React from 'react';
import i18n from '@/i18n';

function resolveLng(language) {
  if (typeof language === 'string' && language.trim()) {
    return language.trim();
  }
  return i18n.resolvedLanguage || i18n.language || 'en';
}

/**
 * Handle successful gift send - shared UI updates for both chat and profile
 */
export async function handleGiftSendSuccess({
  result,
  giftData,
  setWallet,
  showToast,
  insertGiftMessage,
  setShowGiftModal,
  language,
}) {
  const lng = resolveLng(language);

  showToast({
    title: i18n.t('s2.libs.giftSentTitle', { lng }),
    description: i18n.t('s2.libs.giftSentDesc', { lng }),
    className: 'bg-green-50 border-green-200 text-green-800',
  });

  if (result.sender_wallet && setWallet) {
    setWallet({
      coins: result.sender_wallet.coins,
      gems: result.sender_wallet.gems,
      level: result.sender_wallet.level,
      xp: result.sender_wallet.xp,
    });
  }

  if (insertGiftMessage && giftData) {
    try {
      await insertGiftMessage({
        gift_id: giftData.gift_id,
        gift_name: giftData.gift_name,
        message: giftData.message,
        coins_spent: giftData.coins_spent,
        gems_earned: giftData.gems_earned,
      });
    } catch (err) {
      console.error('Error inserting gift message:', err);
    }
  }

  if (setShowGiftModal) {
    setShowGiftModal(false);
  }
}

/**
 * Handle gift send error - shared error handling for both chat and profile
 */
export function handleGiftSendError({
  result,
  showToast,
  navigate,
  language,
}) {
  const lng = resolveLng(language);

  let errorMsg = result.error_message || i18n.t('s2.libs.giftErrorGeneric', { lng });
  const errorTitle = i18n.t('s2.libs.errorTitle', { lng });
  let action = null;

  if (result.error_code === 'insufficient_coins') {
    errorMsg = i18n.t('s2.libs.insufficientCoins', { lng });
    action = {
      label: i18n.t('s2.libs.topUpNow', { lng }),
      onClick: () => navigate('/plans'),
    };
  } else if (result.error_code === 'self_gift') {
    errorMsg = i18n.t('s2.libs.selfGiftError', { lng });
  } else if (result.error_code === 'gift_not_found') {
    errorMsg = i18n.t('s2.libs.giftNotFound', { lng });
  } else if (result.error_code === 'not_authenticated') {
    errorMsg = i18n.t('s2.libs.loginRequired', { lng });
  } else if (result.error_code === 'unauthorized') {
    errorMsg = i18n.t('s2.libs.unauthorized', { lng });
  }

  showToast({
    title: errorTitle,
    description: errorMsg,
    variant: 'destructive',
    action: action ? (
      <button
        onClick={action.onClick}
        className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-transparent px-3 text-sm font-medium ring-offset-white transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-950 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 group-[.destructive]:border-slate-100/40 group-[.destructive]:hover:border-red-500/30 group-[.destructive]:hover:bg-red-500/10 group-[.destructive]:hover:text-slate-50 group-[.destructive]:focus:ring-red-500"
      >
        {action.label}
      </button>
    ) : null,
  });
}

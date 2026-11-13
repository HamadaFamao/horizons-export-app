import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';

const DebugBanner = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isDevelopment = import.meta.env.DEV;

  if (!isDevelopment || !user) return null;

  const isAdmin = user.isadmin === true;

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-slate-900 text-white text-xs p-1 z-50 flex justify-between items-center opacity-75 hover:opacity-100 transition-opacity">
      <div className="flex gap-4">
        <span>{t('s1.debug.user', { user: user.email || user.id })}</span>
        <span>{t('s1.debug.id', { id: user.id })}</span>
        <span className={isAdmin ? 'text-green-400 font-bold' : 'text-gray-400'}>
          {t('s1.debug.admin', { status: isAdmin ? t('s1.debug.yes') : t('s1.debug.no') })}
        </span>
      </div>
      <div className="text-[10px] text-gray-500">{t('s1.debug.mode')}</div>
    </div>
  );
};

export default DebugBanner;

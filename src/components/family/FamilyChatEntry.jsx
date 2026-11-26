import React from 'react';
import { Link } from 'react-router-dom';
import { Users, Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { FAMILY_CHAT_PATH } from '@/lib/familyActivity';
import FamilyActivityBadge from './FamilyActivityBadge';

export default function FamilyChatEntry() {
  const { family, familyLoading } = useAuth();
  const { t } = useTranslation();
  if (familyLoading || !family?.id) return null;
  return (
    <Link
      to={FAMILY_CHAT_PATH}
      className="block border-b border-pink-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:bg-rose-50 dark:hover:bg-slate-800/70 transition-colors"
      aria-label={t('s4.familyCore.chatEntry.openChatAria')}
    >
      <div className="flex gap-4 items-center">
        <div className="relative shrink-0">
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-950/70 dark:to-purple-950/70 border-2 border-white dark:border-slate-800 shadow-sm flex items-center justify-center">
            <Users className="w-7 h-7 text-indigo-600 dark:text-indigo-300" />
          </div>
          <div className="absolute -bottom-1 -right-1 bg-amber-500 text-white h-5 w-5 flex items-center justify-center rounded-full border border-white dark:border-slate-800">
            <Pin className="w-3 h-3" />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-center gap-2 mb-1">
            <h3 className="text-lg truncate font-bold text-gray-900 dark:text-slate-100">{t('s4.familyCore.chatEntry.title')}</h3>
            <FamilyActivityBadge kinds={['message', 'meeting']} />
          </div>
          <p className="text-sm truncate text-gray-600 dark:text-slate-300" dir="auto">{family.name}</p>
        </div>
      </div>
    </Link>
  );
}

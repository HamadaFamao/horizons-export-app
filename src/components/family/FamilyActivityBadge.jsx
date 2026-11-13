import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity, FAMILY_CHAT_PATH, FAMILY_EVENTS_PATH, FAMILY_INVITATIONS_PATH } from '@/lib/familyActivity';

const STAGE_KEYS = {
  scheduled: 's4.familyCore.activityBadge.stages.scheduled',
  soon30: 's4.familyCore.activityBadge.stages.soon30',
  soon5: 's4.familyCore.activityBadge.stages.soon5',
  ready: 's4.familyCore.activityBadge.stages.ready',
  live: 's4.familyCore.activityBadge.stages.live',
  invitation: 's4.familyCore.activityBadge.stages.invitation',
};

export default function FamilyActivityBadge({ kinds, label }) {
  const { t } = useTranslation();
  const activity = useFamilyActivity();
  const count = unreadActivity(activity, kinds).length;
  const resolvedLabel = label || t('s4.familyCore.activityBadge.defaultLabel');
  return count > 0 ? (
    <span
      className="inline-flex min-w-[20px] h-5 px-1.5 items-center justify-center rounded-full bg-rose-500 text-white text-xs font-bold"
      aria-label={t('s4.familyCore.activityBadge.countAria', { label: resolvedLabel, count })}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;
}

export function FamilyActivityNotifications({ onNavigate }) {
  const activity = useFamilyActivity();
  const { t } = useTranslation();
  const items = unreadActivity(activity);
  const messages = items.filter(item => item.kind === 'message');
  return (
    <>
      {messages.length > 0 && (
        <Link to={FAMILY_CHAT_PATH} onClick={onNavigate} className="block px-4 py-3 text-sm bg-rose-50/40 hover:bg-rose-50">
          {t('s4.familyCore.activityBadge.newMessages')} <strong>({messages.length})</strong>
        </Link>
      )}
      {items.filter(item => item.kind !== 'message').map(item => (
        <Link
          key={item.key}
          to={item.kind === 'invitation' ? FAMILY_INVITATIONS_PATH : `${FAMILY_EVENTS_PATH}#meeting-${item.reference_id}`}
          onClick={onNavigate}
          className="block px-4 py-3 text-sm bg-rose-50/40 hover:bg-rose-50"
        >
          <strong className="block">{STAGE_KEYS[item.stage] ? t(STAGE_KEYS[item.stage]) : ''}</strong>
          <span dir="auto">{item.title}</span>
        </Link>
      ))}
    </>
  );
}

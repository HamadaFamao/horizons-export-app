import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity, FAMILY_CHAT_PATH, FAMILY_EVENTS_PATH, FAMILY_INVITATIONS_PATH } from '@/lib/familyActivity';

export default function FamilyActivityBadge({ kinds, label = 'New Family activity' }) {
  const activity = useFamilyActivity();
  const count = unreadActivity(activity, kinds).length;
  return count > 0 ? <span className="inline-flex min-w-[20px] h-5 px-1.5 items-center justify-center rounded-full bg-rose-500 text-white text-xs font-bold" aria-label={`${label}: ${count}`}>{count > 99 ? '99+' : count}</span> : null;
}

export function FamilyActivityNotifications({ onNavigate }) {
  const activity = useFamilyActivity();
  const ar = useTranslation().i18n.language?.startsWith('ar');
  const items = unreadActivity(activity);
  const messages = items.filter(item => item.kind === 'message');
  const labels = ar ? { scheduled:'دعوة لقاء جديدة', soon30:'لقاء خلال ٣٠ دقيقة', soon5:'لقاء خلال ٥ دقايق', ready:'موعد اللقاء وصل', live:'اللقاء بدأ', invitation:'دعوة عيلة جديدة' }
    : { scheduled:'New meeting invitation', soon30:'Meeting starts within 30 minutes', soon5:'Meeting starts within 5 minutes', ready:'Meeting is ready to begin', live:'Meeting is now live', invitation:'New Family invitation' };
  return <>
    {messages.length > 0 && <Link to={FAMILY_CHAT_PATH} onClick={onNavigate} className="block px-4 py-3 text-sm bg-rose-50/40 hover:bg-rose-50">{ar?'رسائل جديدة في شات العيلة':'New Family messages'} <strong>({messages.length})</strong></Link>}
    {items.filter(item => item.kind !== 'message').map(item => <Link key={item.key} to={item.kind === 'invitation' ? FAMILY_INVITATIONS_PATH : `${FAMILY_EVENTS_PATH}#meeting-${item.reference_id}`} onClick={onNavigate} className="block px-4 py-3 text-sm bg-rose-50/40 hover:bg-rose-50"><strong className="block">{labels[item.stage]}</strong><span dir="auto">{item.title}</span></Link>)}
  </>;
}

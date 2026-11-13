import React, {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {invitationLabel, invitationStatus, invitationTime} from '@/lib/collaborationInvitations';
export default function HostInvitations({items=[], pending, onCancel, onReinvite, ended=false}) {
  const {t} = useTranslation();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  if(!items.length)return null;
  return <section className="collab-invite-tracking"><h2>{t('s3.collab.hostInvitations.heading')}</h2>{items.map(item=>{const status=invitationStatus(item,now);return <article key={item.id}><div><strong>{item.name}</strong><time dateTime={item.created_at}>{invitationTime(item.created_at)}</time></div><span>{invitationLabel(status)}</span>{status==='pending'&&!ended&&<button disabled={!!pending} onClick={()=>onCancel(item.id)}>{t('s3.collab.hostInvitations.cancelInvitation')}</button>}{!ended&&['declined','cancelled','expired'].includes(status)&&<button disabled={!!pending} onClick={()=>onReinvite(item.recipient_id)}>{t('s3.collab.hostInvitations.inviteAgain')}</button>}</article>;})}</section>;
}

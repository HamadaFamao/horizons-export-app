import React, {useEffect, useState} from 'react';
import {invitationLabel, invitationStatus, invitationTime} from '@/lib/collaborationInvitations';
export default function HostInvitations({items=[], ar, pending, onCancel, onReinvite, ended=false}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  if(!items.length)return null;
  return <section className="collab-invite-tracking"><h2>{ar?'الدعوات':'Invitations'}</h2>{items.map(item=>{const status=invitationStatus(item,now);return <article key={item.id}><div><strong>{item.name}</strong><time dateTime={item.created_at}>{invitationTime(item.created_at,ar)}</time></div><span>{invitationLabel(status,ar)}</span>{status==='pending'&&!ended&&<button disabled={!!pending} onClick={()=>onCancel(item.id)}>{ar?'إلغاء الدعوة':'Cancel invitation'}</button>}{!ended&&['declined','cancelled','expired'].includes(status)&&<button disabled={!!pending} onClick={()=>onReinvite(item.recipient_id)}>{ar?'إعادة الدعوة':'Invite again'}</button>}</article>;})}</section>;
}

import React,{useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function ChannelModerators({channelId,onChanged}){
 const {t}=useTranslation();
 const [items,setItems]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;broadcast('channel_moderators',{channelId}).then(r=>{if(active){setItems(r.moderators);setError('');}}).catch(e=>{if(active)setError(broadcastMessage(e));});return()=>{active=false;};},[channelId,revision]);
 const remove=async id=>{if(busy)return;setBusy(true);try{await broadcast('channel_moderator',{channelId,userId:id,enabled:false});setRevision(n=>n+1);onChanged?.();}catch(e){setError(broadcastMessage(e));}finally{setBusy(false);}};
 return <section aria-label={t('s3.moderators.title')}><h2>{t('s3.moderators.title')}</h2><p>{t('s3.moderators.description')}</p>{items.map(p=><article className="live-request" key={p.id}><img className="broadcast-avatar" src={p.avatar_url||'/default-avatar.svg'} alt=""/><strong>{p.name}</strong><small>{p.present?t('s3.moderators.present'):t('s3.moderators.not_present')}</small><button disabled={busy} onClick={()=>remove(p.id)}>{t('s3.moderators.remove')}</button></article>)}{!items.length&&!error&&<p>{t('s3.moderators.empty')}</p>}{error&&<p role="alert">{error}<button onClick={()=>setRevision(n=>n+1)}>{t('s3.moderators.retry')}</button></p>}</section>;
}

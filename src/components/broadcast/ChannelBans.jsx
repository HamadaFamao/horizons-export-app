import React,{useCallback,useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function ChannelBans({channelId,broadcastId,target,onDone}){
 const {t,i18n}=useTranslation();
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[scope,setScope]=useState('session'),[reason,setReason]=useState('');
 const load=useCallback(async()=>{try{setData(await broadcast('channel_bans',{channelId,broadcastId}));setError('');}catch(e){setError(broadcastMessage(e));}},[channelId,broadcastId]);
 useEffect(()=>{void load();},[load]);
 const submit=async(action,body)=>{if(busy)return;setBusy(true);try{await broadcast(action,{channelId,broadcastId,...body});await load();onDone?.();}catch(e){setError(broadcastMessage(e));}finally{setBusy(false);}};
 return <section aria-label={t('s3.bans.aria_label')}><h2>{target?t('s3.bans.ban_target',{name:target.name}):t('s3.bans.banned_users')}</h2>
 {target?<form onSubmit={e=>{e.preventDefault();if(window.confirm(t('s3.bans.confirm_prompt')))void submit('channel_ban',{userId:target.user_id||target.id,scope:/^\d+$/.test(scope)?'timed':scope,durationSeconds:/^\d+$/.test(scope)?Number(scope):undefined,reason});}}>
 <label>{t('s3.bans.duration')}<select value={scope} onChange={e=>setScope(e.target.value)} disabled={busy}><option value="session">{t('s3.bans.this_live_only')}</option>{(data?.presets||[]).map(seconds=><option key={seconds} value={seconds}>{seconds<86400?t('s3.bans.duration_hours',{count:seconds/3600}):t('s3.bans.duration_days',{count:seconds/86400})}</option>)}<option value="permanent">{t('s3.bans.until_unbanned')}</option></select></label>
 <label>{t('s3.bans.reason_optional')}<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><button disabled={busy||!data}>{t('s3.bans.confirm_ban')}</button></form>:
 data?.bans.map(ban=>{const statusLabel=t('s3.bans.status_'+ban.status,{defaultValue:ban.status});return <article key={ban.id}><strong>{ban.name}</strong><p>{t('s3.bans.ban_meta',{status:statusLabel,by:ban.banned_by,date:new Date(ban.created_at).toLocaleString(i18n.language)})}</p><p>{ban.reason||t('s3.bans.no_reason')} · {ban.expires_at?t('s3.bans.until_date',{date:new Date(ban.expires_at).toLocaleString(i18n.language)}):ban.session_id?t('s3.bans.this_live_only'):t('s3.bans.until_unbanned')}</p>{ban.status==='active'&&<button disabled={busy} onClick={()=>submit('channel_unban',{banId:ban.id})}>{t('s3.bans.unban')}</button>}</article>;})}
 {!target&&data&&!data.bans.length&&<p>{t('s3.bans.no_banned_users')}</p>}{error&&<p role="alert">{error} <button disabled={busy} onClick={load}>{t('s3.bans.retry')}</button></p>}
 </section>;
}

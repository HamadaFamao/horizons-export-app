import React,{useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function LiveBulkInvites({broadcastId}){
 const {t}=useTranslation();
 const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null);const lock=useRef(false);
 async function run(action,body){if(lock.current)return;lock.current=true;setBusy(true);setNotice(null);try{return await broadcast(action,body);}catch(e){setNotice(e.message==='broadcast_rate_limit'?{type:'rate_limit'}:{type:'error',text:broadcastMessage(e)});}finally{lock.current=false;setBusy(false);}}
 const prepare=async audience=>{setPreview(null);const r=await run('invite_group_preview',{broadcastId,audience,requestId:crypto.randomUUID()});if(r)setPreview({...r,audience});};
 const send=async()=>{const r=await run('invite_group_send',{requestId:preview.requestId});if(r){setPreview(null);setNotice({type:'delivered',count:r.delivered});}};
 const noticeText=notice?.type==='rate_limit'?t('s3.bulkInvites.rate_limit'):notice?.type==='delivered'?t('s3.bulkInvites.delivered_count',{count:notice.count}):notice?.text||'';
 return <section className="live-bulk-invites" aria-label={t('s3.bulkInvites.aria_label')}><h3>{t('s3.bulkInvites.title')}</h3><p>{t('s3.bulkInvites.description')}</p><div className="broadcast-controls"><button disabled={busy} onClick={()=>prepare('friends')}>{t('s3.bulkInvites.share_friends')}</button><button disabled={busy} onClick={()=>prepare('followers')}>{t('s3.bulkInvites.share_followers')}</button></div>{preview&&<div role="group" aria-label={t('s3.bulkInvites.confirm_aria')}><p>{t('s3.bulkInvites.preview_summary',{eligible:preview.eligible,unavailable:preview.unavailable})}</p><button disabled={busy||!preview.eligible} onClick={send}>{preview.audience==='friends'?t('s3.bulkInvites.confirm_friends',{count:preview.eligible}):t('s3.bulkInvites.confirm_followers',{count:preview.eligible})}</button><button disabled={busy} onClick={()=>setPreview(null)}>{t('s3.bulkInvites.cancel')}</button></div>}<p role="status">{busy?t('s3.bulkInvites.checking'):noticeText}</p></section>;
}

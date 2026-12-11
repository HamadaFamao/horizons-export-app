import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {RefreshCw} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function ChannelCollections({mode=null,embedded=false}){
 const {t,i18n}=useTranslation();
 const isAr=String(i18n?.language||'').toLowerCase().startsWith('ar');
 const [items,setItems]=useState([]),[internalKind,setInternalKind]=useState('following'),[loading,setLoading]=useState(true),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const kind=mode||internalKind;
 useEffect(()=>{
  let active=true;
  setLoading(true);
  broadcast('channel_collections')
   .then(r=>{if(active){setItems(r.channels||[]);setError('');}})
   .catch(e=>{if(active)setError(broadcastMessage(e));})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[attempt]);
 const filtered=items.filter(c=>kind==='following'?c.following:c.favorite);
 return <section className={embedded?'live-channel-collections-embedded':undefined} aria-label={t('s3.collections.your_channels')}>
  {!embedded?<>
   <h2>{t('s3.collections.your_channels')}</h2>
   <div className="broadcast-controls">
    <button aria-pressed={kind==='following'} onClick={()=>setInternalKind('following')}>{t('s3.collections.following')}</button>
    <button aria-pressed={kind==='saved'} onClick={()=>setInternalKind('saved')}>{t('s3.collections.saved')}</button>
    <button onClick={()=>setAttempt(n=>n+1)}>{t('s3.collections.refresh')}</button>
   </div>
  </>:<div className="live-collections-embedded-bar">
   <span>{kind==='following'?(isAr?`القنوات المتابَعة (${filtered.length})`:`Followed Channels (${filtered.length})`):(isAr?`القنوات المحفوظة (${filtered.length})`:`Saved Channels (${filtered.length})`)}</span>
   <button type="button" className="live-compact-refresh-btn" disabled={loading} onClick={()=>setAttempt(n=>n+1)}>
    <RefreshCw size={13} className={loading?'animate-spin':''} aria-hidden="true"/>
    <span>{t('s3.collections.refresh')}</span>
   </button>
  </div>}
  {filtered.length>0&&<div className="live-collections-list">
   {filtered.map(c=><Link className="broadcast-list-item live-collection-row" key={c.id} to={'/live/channel/'+c.id}>
    <img className="broadcast-avatar" src={c.host.avatar_url||'/default-avatar.svg'} alt=""/>
    <span className="live-collection-copy">
     <strong>{c.title}</strong>
     <small>{c.host?.name||''}</small>
    </span>
    <em className="live-collection-status" data-live={Boolean(c.session)||undefined}>{c.session?t('s3.collections.live'):t('s3.collections.offline')}</em>
   </Link>)}
  </div>}
  {!loading&&!error&&!filtered.length&&<p className="live-collections-empty">{kind==='following'?t('s3.collections.empty_following'):t('s3.collections.empty_saved')}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}

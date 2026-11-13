import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';

export default function ChannelCollections(){
 const {t}=useTranslation();
 const [items,setItems]=useState([]),[kind,setKind]=useState('following'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;broadcast('channel_collections').then(r=>{if(active){setItems(r.channels||[]);setError('');}}).catch(e=>{if(active)setError(broadcastMessage(e));});return()=>{active=false;};},[attempt]);
 const filtered=items.filter(c=>kind==='following'?c.following:c.favorite);
 return <section aria-label={t('s3.collections.your_channels')}><h2>{t('s3.collections.your_channels')}</h2><div className="broadcast-controls"><button aria-pressed={kind==='following'} onClick={()=>setKind('following')}>{t('s3.collections.following')}</button><button aria-pressed={kind==='saved'} onClick={()=>setKind('saved')}>{t('s3.collections.saved')}</button><button onClick={()=>setAttempt(n=>n+1)}>{t('s3.collections.refresh')}</button></div>
 {filtered.map(c=><Link className="broadcast-list-item" key={c.id} to={'/live/channel/'+c.id}><img className="broadcast-avatar" src={c.host.avatar_url||'/default-avatar.svg'} alt=""/><strong>{c.title}</strong><small>{c.session?t('s3.collections.live'):t('s3.collections.offline')}</small></Link>)}
 {!error&&!filtered.length&&<p>{kind==='following'?t('s3.collections.empty_following'):t('s3.collections.empty_saved')}</p>}{error&&<p role="alert">{error}</p>}</section>;
}

import React,{useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {stageDiscoveryPeople} from '@/lib/liveStageDiscovery';

export default function LiveStageDiscovery({state,busy,act,onSelect}){
 const {t}=useTranslation();
 const [offset,setOffset]=useState(0),[page,setPage]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!offset){setLoading(false);setError('');return;}let current=true;setLoading(true);setPage([]);setError('');
 broadcast('audience',{broadcastId:state.broadcast.id,offset}).then(r=>{if(current)setPage(r.audience||[]);}).catch(e=>{if(current)setError(broadcastMessage(e));}).finally(()=>{if(current)setLoading(false);});
 return()=>{current=false;};},[offset,state.broadcast.id,state.broadcast.observed_at]);
 const audience=offset?page:state.audience||[],people=stageDiscoveryPeople(audience,state);
 const disabled=busy||loading||!state.broadcast.host_connected||state.broadcast.host_away||(state.guests||[]).length>=4;
 return <section className="live-stage-discovery" aria-label={t('s3.stageDiscovery.title')}><h2>{t('s3.stageDiscovery.title')}</h2><p>{t('s3.stageDiscovery.description')}</p>
 {people.map(p=><article key={p.user_id}><button className="live-stage-person" onClick={()=>onSelect(p)}><img src={p.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{p.name}</strong><small>{t('s3.stageDiscovery.joined_level',{level:p.level||0})}</small></span></button><button disabled={disabled} onClick={()=>act('guest_invite',{userId:p.user_id})}>{t('s3.stageDiscovery.invite_to_stage')}</button></article>)}
 {!people.length&&!loading&&!error&&<p>{t('s3.stageDiscovery.empty')}</p>}{loading&&<p role="status">{t('s3.stageDiscovery.loading')}</p>}{error&&<p role="alert">{error}</p>}
 {(offset>0||audience.length>=100)&&<nav aria-label={t('s3.stageDiscovery.pages_aria')}><button disabled={!offset||loading} onClick={()=>setOffset(v=>Math.max(0,v-100))}>{t('s3.stageDiscovery.previous')}</button><button disabled={audience.length<100||loading} onClick={()=>setOffset(v=>v+100)}>{t('s3.stageDiscovery.more_viewers')}</button></nav>}
 <small>{t('s3.stageDiscovery.availability_note')}</small></section>;
}

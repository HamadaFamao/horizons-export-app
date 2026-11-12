import React,{useEffect,useState} from 'react';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
import {stageDiscoveryPeople} from '@/lib/liveStageDiscovery';
export default function LiveStageDiscovery({state,busy,act,onSelect}){
 const [offset,setOffset]=useState(0),[page,setPage]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!offset){setLoading(false);setError('');return;}let current=true;setLoading(true);setPage([]);setError('');
 broadcast('audience',{broadcastId:state.broadcast.id,offset}).then(r=>{if(current)setPage(r.audience||[]);}).catch(e=>{if(current)setError(broadcastMessage(e));}).finally(()=>{if(current)setLoading(false);});
 return()=>{current=false;};},[offset,state.broadcast.id,state.broadcast.observed_at]);
 const audience=offset?page:state.audience||[],people=stageDiscoveryPeople(audience,state);
 const disabled=busy||loading||!state.broadcast.host_connected||state.broadcast.host_away||(state.guests||[]).length>=4;
 return <section className="live-stage-discovery" aria-label="In this Live"><h2>In this Live</h2><p>Invite someone watching with you. They choose whether to join your Stage.</p>
 {people.map(p=><article key={p.user_id}><button className="live-stage-person" onClick={()=>onSelect(p)}><img src={p.avatar_url||'/default-avatar.svg'} alt=""/><span><strong>{p.name}</strong><small>Joined · Level {p.level||0}</small></span></button><button disabled={disabled} onClick={()=>act('guest_invite',{userId:p.user_id})}>Invite to Stage</button></article>)}
 {!people.length&&!loading&&!error&&<p>No new Stage candidates on this page.</p>}{loading&&<p role="status">Loading viewers…</p>}{error&&<p role="alert">{error}</p>}
 {(offset>0||audience.length>=100)&&<nav aria-label="Stage candidate pages"><button disabled={!offset||loading} onClick={()=>setOffset(v=>Math.max(0,v-100))}>Previous</button><button disabled={audience.length<100||loading} onClick={()=>setOffset(v=>v+100)}>More viewers</button></nav>}
 <small>Availability is checked again when you invite.</small></section>;
}

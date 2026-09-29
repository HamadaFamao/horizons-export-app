import React,{useEffect,useRef,useState} from 'react';
import {livePk} from '@/lib/livePk';
import {createArenaReader} from '@/lib/teamArenaPreparation.mjs';
import './team-arena-preparation.css';

// Four real profile identities only; no D0 fixture import, camera or media room.
export function ArenaPreparationView({model,onClose,status}){
 return <section className="team-arena-preparation" role="dialog" aria-label="Team Arena preparation">
  <header><span><strong>TEAM PK</strong><small>QA · Arena preparation</small></span><button autoFocus onClick={onClose} aria-label="Return to current Live">×</button></header>
  {!model?<p role="status">{status||'Verifying Team access…'}</p>:<>
   <div className="team-arena-preparation-score" aria-label="Battle not started"><div data-side="A"><small>TEAM A</small><strong>—</strong></div><div className="team-arena-preparation-clock"><strong>Not started</strong><small>{model.durationSeconds/60} min round</small></div><div data-side="B"><small>TEAM B</small><strong>—</strong></div></div>
   <div className="team-arena-preparation-grid">{['A','B'].map(side=><div className="team-arena-preparation-side" key={side} data-side={side}><h3>Team {side}</h3><div className="team-arena-preparation-pair">{model.hosts.filter(h=>h.side===side).map(h=><article key={h.actorId} aria-label={h.slot+' '+h.name}><div className="team-arena-preparation-seat"><img src={h.avatarUrl||'/default-avatar.svg'} alt=""/><small>Media not connected</small></div><footer><span><strong>{h.name}</strong><small>{h.slot} · Level {h.level}</small></span></footer></article>)}</div></div>)}<div className="team-arena-preparation-divider" aria-hidden="true"><span>VS</span></div></div>
   <p role="status">Team media is not connected. Battle and scoring have not started.</p>
  </>}
  <button className="team-arena-preparation-return" onClick={onClose}>Back to current Live</button>
 </section>;
}
export default function TeamArenaPreparation({broadcastId,session,onClose}){
 const [state,setState]=useState({model:null,status:'Verifying Team access…'}),close=useRef(onClose);
 close.current=onClose;
 useEffect(()=>{
  let alive=true,busy=false,poll,expiry;
  const reader=createArenaReader({read:selection=>livePk('team_arena_read',{broadcastId,pkId:selection.pkId})});
  reader.select({pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});
  const clear=message=>{clearTimeout(expiry);if(alive)setState({model:null,status:message});};
  async function refresh(){
   if(!alive||busy||document.hidden)return;busy=true;
   const result=await reader.refresh();busy=false;
   if(!alive)return;
   if(result.ignored){if(!document.hidden)poll=setTimeout(refresh,0);return;}
   clearTimeout(expiry);
   if(result.model){setState({model:result.model,status:''});expiry=setTimeout(()=>clear('Team access needs to be verified again.'),Math.max(0,result.expiresAt-Date.now()));}
   else clear('Team Arena preparation is unavailable. Return to your current Live.');
   poll=setTimeout(refresh,1500);
  }
  const visibility=()=>{reader.invalidate();clearTimeout(poll);clear('Verifying Team access…');if(!document.hidden)void refresh();};
  const keydown=event=>{if(event.key==='Escape')close.current();};
  document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',keydown);void refresh();
  return()=>{alive=false;reader.invalidate();clearTimeout(poll);clearTimeout(expiry);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',keydown);};
 },[broadcastId,session.id,session.revision,session.team_config_revision]);
 return <ArenaPreparationView model={state.model} status={state.status} onClose={onClose}/>;
}

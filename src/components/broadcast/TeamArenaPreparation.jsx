import React,{useEffect,useRef,useState} from 'react';
import {livePk} from '@/lib/livePk';
import {createArenaReader} from '@/lib/teamArenaPreparation.mjs';
import {createMediaPreparationReader} from '@/lib/teamMediaPreparation.mjs';
import './team-arena-preparation.css';

// Four real profile identities only; no D0 fixture import, camera or media room.
export function ArenaPreparationView({model,onClose,status,preparation,onPrepare,onCancel,working=false,preparationError}){
 return <section className="team-arena-preparation" role="dialog" aria-label="Team Arena preparation">
  <header><span><strong>TEAM PK</strong><small>QA · Arena preparation</small></span><button autoFocus onClick={onClose} aria-label="Return to current Live">×</button></header>
  {!model?<p role="status">{status||'Verifying Team access…'}</p>:<>
   <div className="team-arena-preparation-score" aria-label="Battle not started"><div data-side="A"><small>TEAM A</small><strong>—</strong></div><div className="team-arena-preparation-clock"><strong>Not started</strong><small>{model.durationSeconds/60} min round</small></div><div data-side="B"><small>TEAM B</small><strong>—</strong></div></div>
   <div className="team-arena-preparation-grid">{['A','B'].map(side=><div className="team-arena-preparation-side" key={side} data-side={side}><h3>Team {side}</h3><div className="team-arena-preparation-pair">{model.hosts.filter(h=>h.side===side).map(h=><article key={h.actorId} aria-label={h.slot+' '+h.name}><div className="team-arena-preparation-seat"><img src={h.avatarUrl||'/default-avatar.svg'} alt=""/><small>Media not connected</small></div><footer><span><strong>{h.name}</strong><small>{h.slot} · Level {h.level}</small></span></footer></article>)}</div></div>)}<div className="team-arena-preparation-divider" aria-hidden="true"><span>VS</span></div></div>
   <p role="status">Team media is not connected. Battle and scoring have not started.</p>
   {preparationError&&<p role="alert">{preparationError}</p>}
   {preparation&&<div aria-label="Team media ownership preparation"><p role="status">{preparation.prepared?'Ownership plan prepared. Media remains disabled.':preparation.canPrepare?'Ownership preparation is available. This does not connect media.':'Ownership preparation is unavailable. Return to the Lobby for a fresh assembly.'}</p>{preparation.canPrepare&&<button disabled={working} onClick={onPrepare}>Prepare ownership plan</button>}{preparation.canCancel&&<button disabled={working} onClick={onCancel}>Cancel ownership preparation</button>}</div>}
  </>}
  <button className="team-arena-preparation-return" onClick={onClose}>Back to current Live</button>
 </section>;
}
export default function TeamArenaPreparation({broadcastId,session,onClose}){
 const [state,setState]=useState({model:null,status:'Verifying Team access…'}),[preparation,setPreparation]=useState(null),[working,setWorking]=useState(false),[preparationError,setPreparationError]=useState(''),action=useRef(null),preparedRef=useRef(null),close=useRef(onClose);
 close.current=onClose;preparedRef.current=preparation;
 useEffect(()=>{
  let alive=true,busy=false,poll,expiry;
  const reader=createArenaReader({read:selection=>livePk('team_arena_read',{broadcastId,pkId:selection.pkId})});
  const mediaReader=createMediaPreparationReader({read:body=>livePk('team_media_preparation_read',body)});
  let mediaExpiry,operation=0;
  reader.select({pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});
  const clear=message=>{clearTimeout(expiry);clearTimeout(mediaExpiry);mediaReader.invalidate();if(alive){setPreparation(null);setState({model:null,status:message});}};
  async function refresh(){
   if(!alive||busy||document.hidden)return;busy=true;
   const result=await reader.refresh();busy=false;
   if(!alive)return;
   if(result.ignored){if(!document.hidden)poll=setTimeout(refresh,0);return;}
   clearTimeout(expiry);
   if(result.model){setState({model:result.model,status:''});expiry=setTimeout(()=>clear('Team access needs to be verified again.'),Math.max(0,result.expiresAt-Date.now()));
    const prepared=await mediaReader.refresh({broadcastId,pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});
    if(alive&&!prepared.ignored&&!document.hidden&&Date.now()<result.expiresAt){clearTimeout(mediaExpiry);setPreparation(prepared.value);if(prepared.expiresAt)mediaExpiry=setTimeout(()=>setPreparation(null),Math.max(0,Math.min(prepared.expiresAt,result.expiresAt)-Date.now()));}
   }
   else {await mediaReader.refresh({broadcastId,pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});clear('Team Arena preparation is unavailable. Return to your current Live.');}
   poll=setTimeout(refresh,1500);
  }
  action.current=async kind=>{if(!alive||document.hidden)return;const current=++operation;setWorking(true);setPreparationError('');mediaReader.invalidate();setPreparation(null);try{await livePk(kind,{broadcastId,pkId:session.id,requestId:crypto.randomUUID(),...(kind==='team_media_prepare'?{expectedRevision:session.revision,expectedConfigRevision:session.team_config_revision}:{expectedPreparationId:preparedRef.current?.preparationId})});}catch(error){if(alive&&current===operation)setPreparationError(error.message==='pk_preparation_capacity'?'Ownership capacity is reserved. Media remains disconnected.':'Ownership preparation could not be confirmed. Media remains disconnected.');}finally{if(alive&&current===operation){setWorking(false);clearTimeout(poll);void refresh();}}};
  const visibility=()=>{operation++;setWorking(false);reader.invalidate();clearTimeout(poll);clear('Verifying Team access…');if(!document.hidden)void refresh();};
  const keydown=event=>{if(event.key==='Escape')close.current();};
  document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',keydown);void refresh();
  return()=>{alive=false;operation++;action.current=null;reader.invalidate();mediaReader.invalidate();clearTimeout(mediaExpiry);clearTimeout(poll);clearTimeout(expiry);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',keydown);};
 },[broadcastId,session.id,session.revision,session.team_config_revision]);
 return <ArenaPreparationView model={state.model} status={state.status} preparation={state.model?preparation:null} working={working} preparationError={preparationError} onPrepare={()=>action.current?.('team_media_prepare')} onCancel={()=>action.current?.('team_media_preparation_cancel')} onClose={onClose}/>;
}

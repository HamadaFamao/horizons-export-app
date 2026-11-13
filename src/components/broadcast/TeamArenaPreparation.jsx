import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {livePk} from '@/lib/livePk';
import {createArenaReader} from '@/lib/teamArenaPreparation.mjs';
import {createMediaPreparationReader} from '@/lib/teamMediaPreparation.mjs';
import './team-arena-preparation.css';

// Four real profile identities only; no D0 fixture import, camera or media room.
export function ArenaPreparationView({model,onClose,status,preparation,onPrepare,onCancel,working=false,preparationError}){
 const {t,i18n}=useTranslation();
 return <section className="team-arena-preparation" dir={i18n?.dir?.()} role="dialog" aria-label={t('s3.pk.teamPrep.dialogAria')}>
  <header><span><strong>{t('s3.pk.teamPrep.teamPkBadge')}</strong><small>{t('s3.pk.teamPrep.qaSubtitle')}</small></span><button autoFocus onClick={onClose} aria-label={t('s3.pk.teamPrep.returnLiveAria')}>×</button></header>
  {!model?<p role="status">{status||t('s3.pk.teamPrep.verifyingAccess')}</p>:<>
   <div className="team-arena-preparation-score" aria-label={t('s3.pk.teamPrep.battleNotStartedAria')}><div data-side="A"><small>{t('s3.pk.teamPrep.teamABadge')}</small><strong>—</strong></div><div className="team-arena-preparation-clock"><strong>{t('s3.pk.teamPrep.notStarted')}</strong><small>{t('s3.pk.teamPrep.roundDuration',{minutes:model.durationSeconds/60})}</small></div><div data-side="B"><small>{t('s3.pk.teamPrep.teamBBadge')}</small><strong>—</strong></div></div>
   <div className="team-arena-preparation-grid">{['A','B'].map(side=><div className="team-arena-preparation-side" key={side} data-side={side}><h3>{t('s3.pk.teamPrep.teamHeading',{side})}</h3><div className="team-arena-preparation-pair">{model.hosts.filter(h=>h.side===side).map(h=><article key={h.actorId} aria-label={t('s3.pk.teamPrep.hostSeatAria',{slot:h.slot,name:h.name})}><div className="team-arena-preparation-seat"><img src={h.avatarUrl||'/default-avatar.svg'} alt=""/><small>{t('s3.pk.teamPrep.mediaNotConnected')}</small></div><footer><span><strong>{h.name}</strong><small>{t('s3.pk.teamPrep.slotLevel',{slot:h.slot,level:h.level})}</small></span></footer></article>)}</div></div>)}<div className="team-arena-preparation-divider" aria-hidden="true"><span>{t('s3.pk.teamPrep.vs')}</span></div></div>
   <p role="status">{t('s3.pk.teamPrep.mediaScoringNotStarted')}</p>
   {preparationError&&<p role="alert">{preparationError}</p>}
   {preparation&&<div aria-label={t('s3.pk.teamPrep.ownershipAria')}><p role="status">{preparation.prepared?t('s3.pk.teamPrep.ownershipPrepared'):preparation.canPrepare?t('s3.pk.teamPrep.ownershipAvailable'):t('s3.pk.teamPrep.ownershipUnavailable')}</p>{preparation.canPrepare&&<button disabled={working} onClick={onPrepare}>{t('s3.pk.teamPrep.preparePlan')}</button>}{preparation.canCancel&&<button disabled={working} onClick={onCancel}>{t('s3.pk.teamPrep.cancelPlan')}</button>}</div>}
  </>}
  <button className="team-arena-preparation-return" onClick={onClose}>{t('s3.pk.teamPrep.backToLive')}</button>
 </section>;
}
export default function TeamArenaPreparation({broadcastId,session,onClose}){
 const {t}=useTranslation();
 const [state,setState]=useState({model:null,statusKey:'verifyingAccess'}),[preparation,setPreparation]=useState(null),[working,setWorking]=useState(false),[errorKey,setErrorKey]=useState(''),action=useRef(null),preparedRef=useRef(null),close=useRef(onClose);
 close.current=onClose;preparedRef.current=preparation;
 useEffect(()=>{
  let alive=true,busy=false,poll,expiry;
  const reader=createArenaReader({read:selection=>livePk('team_arena_read',{broadcastId,pkId:selection.pkId})});
  const mediaReader=createMediaPreparationReader({read:body=>livePk('team_media_preparation_read',body)});
  let mediaExpiry,operation=0;
  reader.select({pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});
  const clear=statusKey=>{clearTimeout(expiry);clearTimeout(mediaExpiry);mediaReader.invalidate();if(alive){setPreparation(null);setState({model:null,statusKey});}};
  async function refresh(){
   if(!alive||busy||document.hidden)return;busy=true;
   const result=await reader.refresh();busy=false;
   if(!alive)return;
   if(result.ignored){if(!document.hidden)poll=setTimeout(refresh,0);return;}
   clearTimeout(expiry);
   if(result.model){setState({model:result.model,statusKey:''});expiry=setTimeout(()=>clear('reverifyAccess'),Math.max(0,result.expiresAt-Date.now()));
    const prepared=await mediaReader.refresh({broadcastId,pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});
    if(alive&&!prepared.ignored&&!document.hidden&&Date.now()<result.expiresAt){clearTimeout(mediaExpiry);setPreparation(prepared.value);if(prepared.expiresAt)mediaExpiry=setTimeout(()=>setPreparation(null),Math.max(0,Math.min(prepared.expiresAt,result.expiresAt)-Date.now()));}
   }
   else {await mediaReader.refresh({broadcastId,pkId:session.id,revision:session.revision,configRevision:session.team_config_revision});clear('prepUnavailable');}
   poll=setTimeout(refresh,1500);
  }
  action.current=async kind=>{if(!alive||document.hidden)return;const current=++operation;setWorking(true);setErrorKey('');mediaReader.invalidate();setPreparation(null);try{await livePk(kind,{broadcastId,pkId:session.id,requestId:crypto.randomUUID(),...(kind==='team_media_prepare'?{expectedRevision:session.revision,expectedConfigRevision:session.team_config_revision}:{expectedPreparationId:preparedRef.current?.preparationId})});}catch(error){if(alive&&current===operation)setErrorKey(error.message==='pk_preparation_capacity'?'errorCapacity':'errorUnconfirmed');}finally{if(alive&&current===operation){setWorking(false);clearTimeout(poll);void refresh();}}};
  const visibility=()=>{operation++;setWorking(false);reader.invalidate();clearTimeout(poll);clear('verifyingAccess');if(!document.hidden)void refresh();};
  const keydown=event=>{if(event.key==='Escape')close.current();};
  document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',keydown);void refresh();
  return()=>{alive=false;operation++;action.current=null;reader.invalidate();mediaReader.invalidate();clearTimeout(mediaExpiry);clearTimeout(poll);clearTimeout(expiry);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',keydown);};
 },[broadcastId,session.id,session.revision,session.team_config_revision]);
 const statusText=state.statusKey?t(`s3.pk.teamPrep.${state.statusKey}`):'';
 const errorText=errorKey?t(`s3.pk.teamPrep.${errorKey}`):'';
 return <ArenaPreparationView model={state.model} status={statusText} preparation={state.model?preparation:null} working={working} preparationError={errorText} onPrepare={()=>action.current?.('team_media_prepare')} onCancel={()=>action.current?.('team_media_preparation_cancel')} onClose={onClose}/>;
}

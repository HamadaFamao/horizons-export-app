import React,{useEffect,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {useTranslation} from 'react-i18next';
import {gatheringView,gatheringNeedsPlayers} from '@/lib/pkGatheringView';
import './pk-gathering-controls.css';

export default function PkGatheringControls({pk,broadcastId,hideAddPlayers=false,extraButton=null}){
 const {t,i18n}=useTranslation();
 const g=gatheringView(pk.state,broadcastId);
 const [open,setOpen]=useState(false),[duration,setDuration]=useState(60),[mode,setMode]=useState('1v1'),[confirm,setConfirm]=useState(null);
 useEffect(()=>{if(g&&!open){setDuration(g.duration);setMode(g.mode);}},[g?.id,g?.revision,open,g]);
 useEffect(()=>{setConfirm(null);setOpen(false);},[g?.id]);
 if(!g)return null;
 const send=(action,extra={})=>pk.command(action,{gatheringId:g.id,gatheringRevision:g.revision,...extra});
 const next=async()=>{const result=await send('gather_next');if(result?.replacementId)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.replacementId,openPlayers:gatheringNeedsPlayers(result.gathering||g)}}));};
 const manager=g.members.find(m=>m.actorId===g.managerId),event=g.events?.filter(e=>e.kind==='manager_changed').at(-1);
 return <div className="team-pk-toolbar" role="toolbar" aria-label={t('s3.pk.gathering.controlsAria')}>
  {extraButton}
  {event&&<small role="status" key={event.id}>{t('s3.pk.gathering.managerStatus',{name:manager?.name||'—'})}</small>}
  {g.canNext&&!(hideAddPlayers&&gatheringNeedsPlayers(g))&&<button className="team-rematch-ready" disabled={pk.busy} onClick={next}>{gatheringNeedsPlayers(g)?t('s3.pk.gathering.addPlayers'):t('s3.pk.gathering.newRound')}</button>}
  {g.canConfigure&&<button disabled={pk.busy} onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{t('s3.pk.gathering.settings')}</button>}
  {g.canLeave&&<button disabled={pk.busy} onClick={()=>setConfirm('leave')}>{t('s3.pk.gathering.leave')}</button>}
  {open&&g.canConfigure&&<Dialog.Root open onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(0,0,0,0.32)"}}/><Dialog.Content dir={i18n.dir()} className="pk-panel" aria-describedby={undefined} style={{boxSizing:"border-box",position:"fixed",inset:"auto",left:"50%",top:"50%",transform:"translate(-50%,-50%)",zIndex:10001,width:"min(420px,calc(100vw - 32px))",maxHeight:"80dvh",overflow:"auto",background:"rgba(17,24,39,0.76)",backdropFilter:"blur(16px)",WebkitBackdropFilter:"blur(16px)",border:"1px solid rgba(148,163,184,0.3)"}}><Dialog.Title>{t('s3.pk.gathering.settingsTitle')}</Dialog.Title>{g.canNext&&<p role="status">{t('s3.pk.gathering.settingsHint')}</p>}
   <button className="pk-close" aria-label={t('s3.pk.gathering.closeSettingsAria')} onClick={()=>setOpen(false)}>×</button>
   <label>{t('s3.pk.gathering.modeLabel')}<select value={mode} onChange={e=>setMode(e.target.value)}><option value="1v1" disabled={g.members.length>2}>{t('s3.pk.gathering.mode1v1')}</option><option value="team2v2">{t('s3.pk.gathering.modeTeam')}</option></select></label>
   <label>{t('s3.pk.gathering.durationLabel')}<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{[60,180,300].map(v=><option key={v} value={v}>{t('s3.pk.gathering.durationOption',{minutes:v/60})}</option>)}</select></label>
   <button className="pk-accept-action pk-gathering-apply" style={{background:'#166534',color:'#fff',border:'1px solid #86efac'}} disabled={pk.busy} onClick={async()=>{const result=await send('gather_configure',{duration,mode});if(result){setOpen(false);if(result.gathering?.mode==='team2v2'&&result.gathering.members?.length<4)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.gathering.pkId,openPlayers:true}}));}}}>{t('s3.pk.gathering.apply')}</button>
   {g.members.filter(m=>m.actorId!==g.managerId).map(m=><div key={m.actorId}><span>{m.name}</span><button disabled={pk.busy} onClick={()=>setConfirm(m.actorId)}>{t('s3.pk.gathering.removeMember')}</button></div>)}
  {pk.error&&<p role="alert">{pk.error}</p>}</Dialog.Content></Dialog.Portal></Dialog.Root>}
  {confirm&&<Dialog.Root open onOpenChange={value=>{if(!value&&!pk.busy)setConfirm(null);}}><Dialog.Portal><Dialog.Overlay style={{position:"fixed",inset:0,zIndex:10000,background:"#0009",pointerEvents:"auto"}}/><Dialog.Content dir={i18n.dir()} className="pk-panel" aria-describedby={undefined} style={{inset:"auto",boxSizing:"border-box",position:"fixed",left:"50%",top:"50%",transform:"translate(-50%,-50%)",zIndex:10001,width:"min(420px,calc(100vw - 32px))",maxHeight:"80dvh",overflow:"auto",padding:22,borderRadius:22,border:"1px solid #4b5563",background:"#111827",color:"white",pointerEvents:"auto"}}><Dialog.Title>{confirm==='leave'?t('s3.pk.gathering.confirmLeaveTitle'):t('s3.pk.gathering.confirmRemoveTitle')}</Dialog.Title><button disabled={pk.busy} onClick={async()=>{if(await send(confirm==='leave'?'gather_leave':'gather_remove',confirm==='leave'?{}:{targetId:confirm}))setConfirm(null);}}>{t('s3.pk.gathering.confirm')}</button>{pk.error&&<p role="alert">{pk.error}</p>}<button onClick={()=>setConfirm(null)}>{t('s3.pk.gathering.stay')}</button></Dialog.Content></Dialog.Portal></Dialog.Root>}
 </div>;
}

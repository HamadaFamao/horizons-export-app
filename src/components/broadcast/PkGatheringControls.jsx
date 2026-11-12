import React,{useEffect,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {gatheringView,gatheringNeedsPlayers} from '@/lib/pkGatheringView';
import './pk-gathering-controls.css';

export default function PkGatheringControls({pk,broadcastId}){
 const g=gatheringView(pk.state,broadcastId);
 const [open,setOpen]=useState(false),[duration,setDuration]=useState(60),[mode,setMode]=useState('1v1'),[confirm,setConfirm]=useState(null);
 useEffect(()=>{if(g&&!open){setDuration(g.duration);setMode(g.mode);}},[g?.id,g?.revision,open]);
 useEffect(()=>{setConfirm(null);setOpen(false);},[g?.id]);
 if(!g)return null;
 const send=(action,extra={})=>pk.command(action,{gatheringId:g.id,gatheringRevision:g.revision,...extra});
 const next=async()=>{const result=await send('gather_next');if(result?.replacementId)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.replacementId,openPlayers:gatheringNeedsPlayers(result.gathering||g)}}));};
 const manager=g.members.find(m=>m.actorId===g.managerId),event=g.events?.filter(e=>e.kind==='manager_changed').at(-1);
 return <div className="team-pk-toolbar" role="toolbar" aria-label="Gathering controls">
  {event&&<small role="status" key={event.id}>Gathering manager: {manager?.name||'—'}</small>}
  {g.canNext&&<button className="team-rematch-ready" disabled={pk.busy} onClick={next}>{gatheringNeedsPlayers(g)?'＋ Add players':'New round'}</button>}
  {g.canConfigure&&<button disabled={pk.busy} onClick={()=>setOpen(v=>!v)} aria-expanded={open}>Settings</button>}
  {g.canLeave&&<button disabled={pk.busy} onClick={()=>setConfirm('leave')}>↗ Leave</button>}
  {open&&g.canConfigure&&<Dialog.Root open onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay style={{position:"fixed",inset:0,zIndex:10000,background:"#0009"}}/><Dialog.Content className="pk-panel" aria-describedby={undefined} style={{boxSizing:"border-box",position:"fixed",inset:"auto",left:"50%",top:"50%",transform:"translate(-50%,-50%)",zIndex:10001,width:"min(420px,calc(100vw - 32px))",maxHeight:"80dvh",overflow:"auto"}}><Dialog.Title>Gathering settings</Dialog.Title>{g.canNext&&<p role="status">Apply saves settings for the next round. Then choose New round or Add players; everyone confirms Ready before it starts.</p>}
   <button className="pk-close" aria-label="Close settings" onClick={()=>setOpen(false)}>×</button>
   <label>Mode<select value={mode} onChange={e=>setMode(e.target.value)}><option value="1v1" disabled={g.members.length>2}>1vs1</option><option value="team2v2">Team</option></select></label>
   <label>Duration<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{[60,180,300].map(v=><option key={v} value={v}>{v/60} min</option>)}</select></label>
   <button className="pk-accept-action pk-gathering-apply" style={{background:'#166534',color:'#fff',border:'1px solid #86efac'}} disabled={pk.busy} onClick={async()=>{const result=await send('gather_configure',{duration,mode});if(result){setOpen(false);if(result.gathering?.mode==='team2v2'&&result.gathering.members?.length<4)window.dispatchEvent(new CustomEvent('famo:team-pk-replacement',{detail:{broadcastId,pkId:result.gathering.pkId,openPlayers:true}}));}}}>Apply</button>
   {g.members.filter(m=>m.actorId!==g.managerId).map(m=><div key={m.actorId}><span>{m.name}</span><button disabled={pk.busy} onClick={()=>setConfirm(m.actorId)}>Remove</button></div>)}
  {pk.error&&<p role="alert">{pk.error}</p>}</Dialog.Content></Dialog.Portal></Dialog.Root>}
  {confirm&&<Dialog.Root open onOpenChange={value=>{if(!value&&!pk.busy)setConfirm(null);}}><Dialog.Portal><Dialog.Overlay style={{position:"fixed",inset:0,zIndex:10000,background:"#0009",pointerEvents:"auto"}}/><Dialog.Content className="pk-panel" aria-describedby={undefined} style={{inset:"auto",boxSizing:"border-box",position:"fixed",left:"50%",top:"50%",transform:"translate(-50%,-50%)",zIndex:10001,width:"min(420px,calc(100vw - 32px))",maxHeight:"80dvh",overflow:"auto",padding:22,borderRadius:22,border:"1px solid #4b5563",background:"#111827",color:"white",pointerEvents:"auto"}}><Dialog.Title>{confirm==='leave'?'Return to your Live?':'Remove this member from the gathering?'}</Dialog.Title><button disabled={pk.busy} onClick={async()=>{if(await send(confirm==='leave'?'gather_leave':'gather_remove',confirm==='leave'?{}:{targetId:confirm}))setConfirm(null);}}>Confirm</button>{pk.error&&<p role="alert">{pk.error}</p>}<button onClick={()=>setConfirm(null)}>Stay</button></Dialog.Content></Dialog.Portal></Dialog.Root>}
 </div>;
}

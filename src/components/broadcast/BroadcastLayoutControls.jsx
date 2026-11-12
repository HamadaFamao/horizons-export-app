import React from 'react';
import {resolveStageLayout,stageLayouts} from '@/lib/broadcastStageLayout';
import {studioPresentation,studioPresets,studioShots} from '@/lib/liveStudioPresentation';
export default function BroadcastLayoutControls({state,busy,act}) {
 const {all}=resolveStageLayout(state),disabled=busy||!state.broadcast.host_connected||state.broadcast.host_away;
 const presentation=studioPresentation(state.broadcast.stage_presentation),change=patch=>act('stage_layout',{layout:state.broadcast.stage_layout||'overlay',order:all.map(p=>p.user_id),presentation:{...presentation,...patch}});
 const move=(index,direction)=>{
  const order=all.map(p=>p.user_id),target=index+direction;
  if(index===0||target<1||target>=order.length)return;
  [order[index],order[target]]=[order[target],order[index]];
  void act('stage_layout',{layout:state.broadcast.stage_layout||'duo',order});
 };
 return <section className="live-composer-tool" aria-label="Stage Composer">
  <div className="broadcast-controls"><button disabled={disabled} aria-pressed={presentation.mode==='classic'} onClick={()=>change({mode:'classic'})}>Classic</button><button disabled={disabled} aria-pressed={presentation.mode==='podcast'} onClick={()=>change({mode:'podcast'})}>Podcast Studio</button></div>
  {presentation.mode==='podcast'&&<><div className="live-composition-picker">{studioPresets.map(p=><button key={p.id} disabled={disabled} aria-pressed={presentation.preset===p.id} onClick={()=>change({preset:p.id})}><img src={p.image} alt="" loading="lazy"/>{p.name}</button>)}</div><div className="broadcast-controls">{studioShots.map(([id,name])=><button key={id} disabled={disabled} aria-pressed={presentation.shot===id} onClick={()=>change({shot:id})}>{name}</button>)}</div><p>Shared scene processing runs on each device. Classic video stays available if a device cannot render it smoothly.</p></>}
  <h3>Camera composition</h3><div className="live-composition-picker" role="group" aria-label="Classic compositions">{stageLayouts.map(([key,label])=><button key={key} disabled={disabled} aria-pressed={state.broadcast.stage_layout===key} onClick={()=>act('stage_layout',{layout:key,order:all.map(p=>p.user_id)})}>
   <span className={'live-composition-thumbnail live-composition-thumbnail-'+key} aria-hidden="true">{Array.from({length:4},(_,i)=><i key={i}/>)}</span><span>{label}</span>
  </button>)}</div><div className="broadcast-controls" aria-label="Rail position"><button disabled={disabled} aria-pressed={presentation.anchor==='left'} onClick={()=>change({anchor:'left'})}>Rail left</button><button disabled={disabled} aria-pressed={presentation.anchor==='right'} onClick={()=>change({anchor:'right'})}>Rail right</button></div><h3>Seat order</h3>
  <p>Layout changes presentation only. Select a person on the Stage to give or reclaim Main Stage.</p>
  {all.map((p,i)=><div className="broadcast-controls" key={p.user_id}><span>{p.name}{p.host?' · Host':''}</span><button disabled={disabled||i<=1} onClick={()=>move(i,-1)} aria-label={'Move '+p.name+' earlier'}>Earlier</button><button disabled={disabled||i===0||i===all.length-1} onClick={()=>move(i,1)} aria-label={'Move '+p.name+' later'}>Later</button></div>)}
 </section>;
}

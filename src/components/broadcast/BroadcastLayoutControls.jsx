import React from 'react';
import {useTranslation} from 'react-i18next';
import {resolveStageLayout,stageLayouts} from '@/lib/broadcastStageLayout';
import {studioPresentation,studioPresets,studioShots} from '@/lib/liveStudioPresentation';
export default function BroadcastLayoutControls({state,busy,act}) {
 const {t}=useTranslation();
 const {all}=resolveStageLayout(state),disabled=busy||!state.broadcast.host_connected||state.broadcast.host_away;
 const presentation=studioPresentation(state.broadcast.stage_presentation),change=patch=>act('stage_layout',{layout:state.broadcast.stage_layout||'overlay',order:all.map(p=>p.user_id),presentation:{...presentation,...patch}});
 const move=(index,direction)=>{
  const order=all.map(p=>p.user_id),target=index+direction;
  if(index===0||target<1||target>=order.length)return;
  [order[index],order[target]]=[order[target],order[index]];
  void act('stage_layout',{layout:state.broadcast.stage_layout||'duo',order});
 };
 return <section className="live-composer-tool" aria-label={t('s3.layoutControls.stageComposerAria')}>
  <div className="broadcast-controls"><button disabled={disabled} aria-pressed={presentation.mode==='classic'} onClick={()=>change({mode:'classic'})}>{t('s3.layoutControls.classic')}</button><button disabled={disabled} aria-pressed={presentation.mode==='podcast'} onClick={()=>change({mode:'podcast'})}>{t('s3.layoutControls.podcastStudio')}</button></div>
  {presentation.mode==='podcast'&&<><div className="live-composition-picker">{studioPresets.map(p=><button key={p.id} disabled={disabled} aria-pressed={presentation.preset===p.id} onClick={()=>change({preset:p.id})}><img src={p.image} alt="" loading="lazy"/>{t(`s3.layoutControls.preset_${p.id}`,{defaultValue:p.name})}</button>)}</div><div className="broadcast-controls">{studioShots.map(([id,name])=><button key={id} disabled={disabled} aria-pressed={presentation.shot===id} onClick={()=>change({shot:id})}>{t(`s3.layoutControls.shot_${id}`,{defaultValue:name})}</button>)}</div><p>{t('s3.layoutControls.sharedSceneHint')}</p></>}
  <h3>{t('s3.layoutControls.cameraComposition')}</h3><div className="live-composition-picker" role="group" aria-label={t('s3.layoutControls.classicCompositionsAria')}>{stageLayouts.map(([key,label])=><button key={key} disabled={disabled} aria-pressed={state.broadcast.stage_layout===key} onClick={()=>act('stage_layout',{layout:key,order:all.map(p=>p.user_id)})}>
   <span className={'live-composition-thumbnail live-composition-thumbnail-'+key} aria-hidden="true">{Array.from({length:4},(_,i)=><i key={i}/>)}</span><span>{t(`s3.layoutControls.layout_${key}`,{defaultValue:label})}</span>
  </button>)}</div><div className="broadcast-controls" aria-label={t('s3.layoutControls.railPositionAria')}><button disabled={disabled} aria-pressed={presentation.anchor==='left'} onClick={()=>change({anchor:'left'})}>{t('s3.layoutControls.railLeft')}</button><button disabled={disabled} aria-pressed={presentation.anchor==='right'} onClick={()=>change({anchor:'right'})}>{t('s3.layoutControls.railRight')}</button></div><h3>{t('s3.layoutControls.seatOrder')}</h3>
  <p>{t('s3.layoutControls.seatOrderHint')}</p>
  {all.map((p,i)=><div className="broadcast-controls" key={p.user_id}><span>{p.name}{p.host?` · ${t('s3.layoutControls.hostBadge')}`:''}</span><button disabled={disabled||i<=1} onClick={()=>move(i,-1)} aria-label={t('s3.layoutControls.moveEarlierAria',{name:p.name})}>{t('s3.layoutControls.earlier')}</button><button disabled={disabled||i===0||i===all.length-1} onClick={()=>move(i,1)} aria-label={t('s3.layoutControls.moveLaterAria',{name:p.name})}>{t('s3.layoutControls.later')}</button></div>)}
 </section>;
}

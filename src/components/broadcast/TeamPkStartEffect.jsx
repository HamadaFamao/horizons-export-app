import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {createTeamPkStartCue} from '@/lib/teamPkStartCue';
// Kept separate from 1v1 so its accepted effects and transport stay unchanged.
export default function TeamPkStartEffect({snapshot,now}){
 const {t}=useTranslation();
 const controller=useRef(null),[show,setShow]=useState(false),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const c=createTeamPkStartCue({onBlocked:setBlocked});controller.current=c;return()=>{c.dispose();controller.current=null;};},[]);
 useEffect(()=>{if(controller.current?.update(snapshot,now))setShow(true);},[snapshot,now]);
 useEffect(()=>{
  if(!show)return;
  const page=document.querySelector('.broadcast-page');
  page?.setAttribute('data-pk-shake','true');
  const shakeTimer=setTimeout(()=>page?.removeAttribute('data-pk-shake'),520);
  const timer=setTimeout(()=>setShow(false),1600);
  return()=>{clearTimeout(shakeTimer);clearTimeout(timer);page?.removeAttribute('data-pk-shake');};
 },[show]);
 return <>{show&&<div className="pk-start-effect" role="status" aria-live="polite"><div className="pk-start-glow" aria-hidden="true"/><div className="pk-start-left" aria-hidden="true">⚔</div><strong><span className="pk-vs-badge">VS</span>{t('s3.pk.teamStartEffect.teamBattle')}</strong><div className="pk-start-right" aria-hidden="true">⚔</div><span className="sr-only">{t('s3.pk.teamStartEffect.roundStartedSr')}</span></div>}{blocked&&<button onClick={()=>{void controller.current?.prime();setBlocked(false);}}>{t('s3.pk.teamStartEffect.enableStartSound')}</button>}</>;
}

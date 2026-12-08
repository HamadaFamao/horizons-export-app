import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {playPkStartSound} from '@/lib/teamPkStartCue';
import './pk-live-lobby.css';
export default function PkStartEffect({id,state,startsAt,now=Date.now(),team=false}){
 const {t}=useTranslation();
 const prior=useRef({id:null,state:null}),[show,setShow]=useState(false);
 const running=state==='battle'||state==='countdown'&&Number.isFinite(Date.parse(startsAt))&&now>=Date.parse(startsAt);
 useEffect(()=>{
  const previous=prior.current;
  if(id&&previous.id===id&&running&&!previous.running)setShow(true);
  if(previous.id!==id)setShow(false);
  prior.current={id,state,running};
 },[id,state,running]);
 useEffect(()=>{
  if(!show)return;
  playPkStartSound();
  const page=document.querySelector('.broadcast-page');
  page?.setAttribute('data-pk-shake','true');
  const shakeTimer=setTimeout(()=>page?.removeAttribute('data-pk-shake'),520);
  const timer=setTimeout(()=>setShow(false),1600);
  return()=>{clearTimeout(shakeTimer);clearTimeout(timer);page?.removeAttribute('data-pk-shake');};
 },[show]);
 if(!show)return null;
 return <div className="pk-start-effect" role="status" aria-live="polite"><div className="pk-start-glow" aria-hidden="true"/><div className="pk-start-left" aria-hidden="true">⚔</div><strong><span className="pk-vs-badge">VS</span>{team?t('s3.pk.startEffect.teamBattle'):t('s3.pk.startEffect.battleOn')}</strong><div className="pk-start-right" aria-hidden="true">⚔</div><span className="sr-only">{t('s3.pk.startEffect.roundStartedSr')}</span></div>;
}

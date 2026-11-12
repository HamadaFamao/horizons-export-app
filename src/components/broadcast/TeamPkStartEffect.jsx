import React,{useEffect,useRef,useState} from 'react';
import {createTeamPkStartCue} from '@/lib/teamPkStartCue';
// Kept separate from 1v1 so its accepted effects and transport stay unchanged.
export default function TeamPkStartEffect({snapshot,now,broadcastId}){
 const controller=useRef(null),[show,setShow]=useState(false),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const c=createTeamPkStartCue({onBlocked:setBlocked});controller.current=c;return()=>{c.dispose();controller.current=null;};},[]);
 useEffect(()=>{if(controller.current?.update(snapshot,now))setShow(true);},[snapshot,now]);
 useEffect(()=>{if(!show)return;const t=setTimeout(()=>setShow(false),1600);return()=>clearTimeout(t);},[show]);
 return <>{show&&<div className="pk-start-effect" role="status" aria-live="polite"><div className="pk-start-left" aria-hidden="true">✦</div><strong><span>⚔</span>TEAM BATTLE</strong><div className="pk-start-right" aria-hidden="true">✦</div><span className="sr-only">The round has started</span></div>}{blocked&&<button onClick={()=>{void controller.current?.prime();setBlocked(false);}}>Enable start sound</button>}</>;
}

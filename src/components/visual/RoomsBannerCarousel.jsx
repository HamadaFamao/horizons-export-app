import React, {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion, useReducedMotion} from 'framer-motion';
import './rooms-banner-carousel.css';

export default function RoomsBannerCarousel({items, arabic, renderCard}) {
 const [selection,setSelection]=useState({id:null,direction:1});
 const [wake,setWake]=useState(0);
 const [visible,setVisible]=useState(()=>document.visibilityState!=='hidden');
 const held=useRef(false), dragged=useRef(false), origin=useRef(null), timer=useRef(null), idleUntil=useRef(0);
 const reduced=useReducedMotion();
 const index=Math.max(0,items.findIndex(item=>item.id===selection.id));
 const active=items[index], multiple=items.length>1;
 const signature=items.map(item=>item.id).join('|');
 const latestItems=useRef(items);
 latestItems.current=items;
 const move=(step)=>setSelection({id:items[(index+step+items.length)%items.length].id,direction:step*(arabic?-1:1)});
 useEffect(()=>{
  const update=()=>setVisible(document.visibilityState!=='hidden');
  document.addEventListener('visibilitychange',update);
  return()=>document.removeEventListener('visibilitychange',update);
 },[]);
 useEffect(()=>{
  if(!multiple||!visible||held.current)return;
  timer.current=setTimeout(()=>{const current=latestItems.current;setSelection({id:current[(index+1)%current.length].id,direction:arabic?-1:1});},idleUntil.current>Date.now()?idleUntil.current-Date.now():5500);
  return()=>clearTimeout(timer.current);
 },[signature,index,multiple,visible,wake,arabic]);
 const pause=()=>{held.current=true;clearTimeout(timer.current);};
 const resume=()=>{held.current=false;idleUntil.current=Date.now()+2500;setWake(value=>value+1);};
 if(!active)return null;
 return <div className="rooms-banner-carousel" dir={arabic?'rtl':'ltr'} role="region" aria-roledescription="carousel" aria-label={arabic?'بانرات الغرف':'Room banners'}
  onFocusCapture={pause} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))resume();}}
  onPointerDownCapture={event=>{if(!multiple)return;dragged.current=false;origin.current={x:event.clientX,y:event.clientY};pause();}}
  onPointerMoveCapture={event=>{if(origin.current&&Math.abs(event.clientX-origin.current.x)>10)dragged.current=true;}}
  onPointerUpCapture={event=>{if(!origin.current)return;const dx=event.clientX-origin.current.x,dy=event.clientY-origin.current.y;origin.current=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))move((dx<0?1:-1)*(arabic?-1:1));resume();}}
  onPointerCancel={()=>{origin.current=null;resume();}}
  onPointerLeave={()=>{if(origin.current){origin.current=null;resume();}}}
  onClickCapture={event=>{if(dragged.current){event.preventDefault();event.stopPropagation();dragged.current=false;}}}>
  <div className="rooms-banner-window">
   <AnimatePresence initial={false} custom={selection.direction} mode="popLayout">
    <motion.div key={active.id} className="rooms-banner-slide" custom={selection.direction}
     variants={{enter:d=>({x:reduced?0:`${d*100}%`,opacity:reduced?0:1}),center:{x:0,opacity:1},exit:d=>({x:reduced?0:`${d*-100}%`,opacity:reduced?0:1})}}
     initial="enter" animate="center" exit="exit" transition={{duration:reduced?0:0.4,ease:[0.22,1,0.36,1]}}>
     {renderCard(active)}
    </motion.div>
   </AnimatePresence>
  </div>
  {multiple&&<div className="rooms-banner-dots" aria-label={arabic?'اختيار بانر':'Choose banner'}>{items.map((item,i)=><button key={item.id} type="button" aria-label={`${arabic?'بانر':'Banner'} ${i+1}`} aria-current={i===index?'true':undefined} onClick={()=>{setSelection({id:item.id,direction:(i>index?1:-1)*(arabic?-1:1)});resume();}}><span/></button>)}</div>}
 </div>;
}

import React,{useRef,useState,useEffect} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {boundedPhotoTransform} from '@/lib/profilePhotoViewer';
import './public-profile-photo.css';

export default function PublicProfilePhotoViewer({url,name,onClose,returnFocus}) {
  const stage=useRef(null),pointers=useRef(new Map()),gesture=useRef(null);
  const [natural,setNatural]=useState({width:1,height:1});
  const [viewport,setViewport]=useState({width:1,height:1});
  const [transform,setTransform]=useState({zoom:1,x:0,y:0});
  const [status,setStatus]=useState('loading'),[retry,setRetry]=useState(0);
  const bound=value=>boundedPhotoTransform(value,viewport,natural);
  const zoom=delta=>setTransform(t=>bound({...t,zoom:t.zoom+delta}));
  useEffect(()=>{setTransform({zoom:1,x:0,y:0});setStatus('loading');pointers.current.clear();},[url,retry]);
  useEffect(()=>{
    const node=stage.current;if(!node)return;
    const measure=()=>setViewport({width:node.clientWidth,height:node.clientHeight});
    measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{setTransform(t=>boundedPhotoTransform(t,viewport,natural));},[viewport,natural]);
  const snapshot=()=>{
    const points=[...pointers.current.values()];
    gesture.current={points,transform};
  };
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogContent className="public-photo-dialog" onCloseAutoFocus={event=>{event.preventDefault();returnFocus?.current?.focus();}}
      onKeyDown={event=>{
        if(event.target.tagName==='INPUT')return;
        const key=event.key;
        if(['+','=','-','0','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)){
          event.preventDefault();
          if(key==='+'||key==='=')zoom(.5);else if(key==='-')zoom(-.5);
          else if(key==='0')setTransform({zoom:1,x:0,y:0});
          else setTransform(t=>bound({...t,x:t.x+(key==='ArrowLeft'?40:key==='ArrowRight'?-40:0),y:t.y+(key==='ArrowUp'?40:key==='ArrowDown'?-40:0)}));
        }
      }}>
      <DialogTitle>{name || 'User'}'s profile photo</DialogTitle>
      <DialogDescription>Public photo · Pinch or use zoom controls. Drag to explore.</DialogDescription>
      <div ref={stage} className="public-photo-stage" aria-busy={status==='loading'}
        onDoubleClick={()=>setTransform(t=>bound({...t,zoom:t.zoom===1?2:1,x:0,y:0}))}
        onPointerDown={event=>{
          if(status!=='loaded')return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});snapshot();
        }}
        onPointerMove={event=>{
          if(!pointers.current.has(event.pointerId)||!gesture.current)return;
          pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
          const current=[...pointers.current.values()],start=gesture.current;
          if(current.length===2 && start.points.length===2){
            const distance=points=>Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
            setTransform(bound({...start.transform,zoom:start.transform.zoom*distance(current)/Math.max(1,distance(start.points))}));
          }else if(current.length===1 && start.points.length===1){
            setTransform(bound({...start.transform,x:start.transform.x+current[0].x-start.points[0].x,y:start.transform.y+current[0].y-start.points[0].y}));
          }
        }}
        onPointerUp={event=>{pointers.current.delete(event.pointerId);snapshot();}}
        onPointerCancel={()=>{pointers.current.clear();gesture.current=null;}}
        onLostPointerCapture={event=>{pointers.current.delete(event.pointerId);}}>
        {status==='loading'&&<p role="status">Loading photo…</p>}
        {status==='error'&&<div role="alert">The photo could not load. <button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>}
        <img key={url+retry} src={url} draggable={false} alt={`${name||'User'}'s enlarged profile photo`}
          style={{visibility:status==='loaded'?'visible':'hidden',transform:`translate(${transform.x}px,${transform.y}px) scale(${transform.zoom})`}}
          onLoad={event=>{setNatural({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight});setStatus('loaded');}}
          onError={()=>setStatus('error')}/>
      </div>
      <div className="public-photo-controls">
        <button aria-label="Zoom out" disabled={status!=='loaded'||transform.zoom<=1} onClick={()=>zoom(-.5)}>−</button>
        <output aria-live="polite">{Math.round(transform.zoom*100)}%</output>
        <button aria-label="Zoom in" disabled={status!=='loaded'||transform.zoom>=4} onClick={()=>zoom(.5)}>+</button>
        <button disabled={status!=='loaded'} onClick={()=>setTransform({zoom:1,x:0,y:0})}>Fit photo</button>
      </div>
    </DialogContent>
  </Dialog>;
}

import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import VisualManagementPreview from './VisualManagementPreview';

// An isolated viewport applies the same stylesheet breakpoints as the real page.
// Only presentational components are mounted; no feed, editor, auth or navigation effects.
export default function VisualLayoutCanvas({location,items,mobile,selectedId,onSelect}){
 const frame=useRef(null),container=useRef(null),[target,setTarget]=useState(null),[height,setHeight]=useState(360),[available,setAvailable]=useState(390);
 const viewport=mobile?390:1024,scale=Math.min(1,available/viewport);
 useEffect(()=>{const observer=new ResizeObserver(entries=>setAvailable(entries[0].contentRect.width));observer.observe(container.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!target)return;
  const copyStyles=()=>{const head=target.ownerDocument.head;head.querySelectorAll('[data-preview-style]').forEach(n=>n.remove());document.querySelectorAll('style,link[rel="stylesheet"]').forEach(node=>{const copy=node.cloneNode(true);copy.setAttribute('data-preview-style','');head.appendChild(copy);});};
  copyStyles();const styles=new MutationObserver(copyStyles);styles.observe(document.head,{childList:true,subtree:true,characterData:true});
  const resize=new ResizeObserver(()=>setHeight(Math.max(180,Math.ceil(target.getBoundingClientRect().height)+2)));resize.observe(target);
  return()=>{styles.disconnect();resize.disconnect();};
 },[target]);
 return <div ref={container} style={{width:'100%',height:height*scale,position:'relative',overflow:'hidden'}}><iframe ref={frame} title={`${location.label} layout preview`} className="vl-live-frame" style={{position:'absolute',inset:0,width:viewport,maxWidth:'none',height,transform:`scale(${scale})`,transformOrigin:'top left'}} srcDoc={'<!doctype html><html style="overflow:hidden"><head></head><body style="margin:0"><div id="visual-preview-root" style="display:flow-root"></div></body></html>'} onLoad={()=>setTarget(frame.current.contentDocument.getElementById('visual-preview-root'))}>{target&&createPortal(<VisualManagementPreview exact location={location} items={items} mobile={mobile} selectedId={selectedId} onSelect={onSelect}/>,target)}</iframe></div>;
}

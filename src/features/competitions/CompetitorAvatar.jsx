import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useCompetition} from './CompetitionContext';
export default function CompetitorAvatar({name,src,preview,revision,active=true,priority}){
 const {adapter}=useCompetition(),load=adapter.getCompetitorAvatar;
 // A new stream promise is a refresh, not a new identity. Keep already-authorized
 // pixels for the same source only until their ORIGINAL deadline while it loads.
 // Account/token changes replace load; changed/hidden photos replace src.
 const context=useMemo(()=>({src,load}),[src,load]);
 const allocated=useRef(new Set());
 const objectURL=blob=>{const url=URL.createObjectURL(blob);allocated.current.add(url);return url;};
 const current=useRef(null),jobRef=useRef(null);current.current={context,until:revision};
 const [failed,setFailed]=useState(null),[image,setImage]=useState(null);
 useEffect(()=>{
  if(!src||!load||!active)return;
  const job={context,alive:true,busy:false,controller:null};
  job.refresh=()=>{
   if(!job.alive||job.busy||!Number.isFinite(current.current.until)||performance.now()>=current.current.until)return;
   job.busy=true;job.controller=new AbortController();
   Promise.resolve().then(()=>preview?preview.catch(()=>{job.controller.signal.throwIfAborted();return load(src,{signal:job.controller.signal,priority})}):load(src,{signal:job.controller.signal,priority})).then(blob=>{
    const accepted=current.current;
    if(!job.alive||accepted.context!==context||performance.now()>=accepted.until)return;
    // Fresh protected bytes passed server checks. Use only the current metadata deadline.
    setImage({context,until:accepted.until,url:objectURL(blob)});
    if(preview?.refinement)preview.refinement.then(full=>{
     const fresh=current.current;
     if(!job.alive||fresh.context!==context||performance.now()>=accepted.until)return;
     // Refinement cannot renew the original authorization lease.
     setImage({context,until:accepted.until,url:objectURL(full)});
    }).catch(()=>{});
   }).catch(()=>{if(job.alive&&current.current.context===context)setImage(null);})
    .finally(()=>{job.busy=false;});
  };
  jobRef.current=job;job.refresh();
  return()=>{job.alive=false;job.controller?.abort();if(jobRef.current===job)jobRef.current=null;};
 },[context,src,load,preview,active,priority]);
 useEffect(()=>{if(jobRef.current?.context===context)jobRef.current.refresh();},[context,revision]);
 useEffect(()=>{if(image?.context!==context)setImage(null);},[context]);
 useEffect(()=>{
  // React may batch preview and refinement; revoke superseded URLs even if never committed.
  for(const url of allocated.current)if(url!==image?.url){URL.revokeObjectURL(url);allocated.current.delete(url);}
  if(!image)return;
  const timer=setTimeout(()=>setImage(old=>old===image?null:old),Math.max(0,image.until-performance.now()));
  return()=>{clearTimeout(timer);URL.revokeObjectURL(image.url);allocated.current.delete(image.url);};
 },[image]);
 useEffect(()=>()=>{for(const url of allocated.current)URL.revokeObjectURL(url);allocated.current.clear();},[]);
 // A prior photo survives a pending read only until its own original deadline.
 // Different token/account/source, a denied read, or an expired lease hides it.
 const visible=load?(image?.context===context&&performance.now()<image.until?image.url:null):src;
 return <span className="champ-avatar" aria-hidden="true">
  {visible&&failed!==visible?<img key={visible} src={visible} alt="" referrerPolicy="no-referrer"
   onError={()=>setFailed(visible)}/>:<span>{Array.from(name)[0]||'?'}</span>}
 </span>;
}

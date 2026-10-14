import React,{useEffect,useMemo,useState} from 'react';
import {useCompetition} from './CompetitionContext';
export default function CompetitorAvatar({name,src,revision}){
 const {adapter}=useCompetition(),load=adapter.getCompetitorAvatar;
 const owner=useMemo(()=>({src,load,revision}),[src,load,revision]);
 const [failed,setFailed]=useState(null),[image,setImage]=useState(null);
 useEffect(()=>{
  if(!src||!load)return;
  const controller=new AbortController();let alive=true,url;
  Promise.resolve().then(()=>load(src,{signal:controller.signal})).then(blob=>{
   if(!alive)return;
   url=URL.createObjectURL(blob);setImage({owner,url});
  }).catch(()=>{}); // Opaque media uses the same initials fallback.
  return()=>{alive=false;controller.abort();if(url)URL.revokeObjectURL(url);};
 },[src,load,owner]);
 // A changed account, token or source cannot reuse the previous protected image.
 const visible=load?(image?.owner===owner?image.url:null):src;
 return <span className="champ-avatar" aria-hidden="true">
  {visible&&failed!==visible?<img key={visible} src={visible} alt="" referrerPolicy="no-referrer"
   onError={()=>setFailed(visible)}/>:<span>{Array.from(name)[0]||'?'}</span>}
 </span>;
}

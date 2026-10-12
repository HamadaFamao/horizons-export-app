import React,{useState} from 'react';
// src has already passed the identity adapter's media allowlist.
// A removed identity unmounts its image; a changed URL resets the failure state.
export default function CompetitorAvatar({name,src}){
 const [failed,setFailed]=useState(null);
 return <span className="champ-avatar" aria-hidden="true">
  {src&&failed!==src?<img key={src} src={src} alt="" referrerPolicy="no-referrer"
   onError={()=>setFailed(src)}/>:<span>{Array.from(name)[0]||'?'}</span>}
 </span>;
}

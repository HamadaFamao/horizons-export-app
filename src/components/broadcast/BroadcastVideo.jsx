import React,{useEffect,useRef} from 'react';
export default function BroadcastVideo({track,local=false}){
 const element=useRef(null);
 useEffect(()=>{const el=element.current;if(!track||!el)return;track.attach(el);return()=>{track.detach(el);};},[track]);
 return track?<video ref={element} autoPlay playsInline muted={local} className="broadcast-video" aria-label={local?'Your camera preview':'Host camera'}/>:<div className="broadcast-no-video">Camera is off. Audio may still be available.</div>;
}

import React,{useEffect,useRef,useState} from 'react';
export default function BroadcastVideo({track,local=false}){
 const element=useRef(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const el=element.current;if(!track||!el)return;let active=true;setBlocked(false);track.attach(el);void el.play().catch(()=>{if(active)setBlocked(true);});return()=>{active=false;track.detach(el);};},[track]);
 // Camera tracks contain no audio; remote audio is attached by the media adapter.
 // Muting this video element permits inline autoplay on mobile without muting audio.
 return track?<><video ref={element} autoPlay playsInline muted className="broadcast-video" onPlaying={()=>setBlocked(false)} onError={()=>setBlocked(true)} aria-label={local?'Your camera preview':'Live camera'}/>{blocked&&<button className="live-video-play" onClick={()=>{void element.current?.play().catch(()=>setBlocked(true));}}>Play Live video</button>}</>:<div className="broadcast-no-video">Waiting for camera video. Audio may still be available.</div>;
}

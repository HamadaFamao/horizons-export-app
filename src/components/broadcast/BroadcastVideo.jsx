import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';

export default function BroadcastVideo({track,local=false,mirrored=false}){
 const {t}=useTranslation();
 const element=useRef(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const el=element.current;if(!track||!el)return;let active=true;setBlocked(false);track.attach(el);void el.play().catch(()=>{if(active)setBlocked(true);});return()=>{active=false;track.detach(el);};},[track]);
 // Camera tracks contain no audio; remote audio is attached by the media adapter.
 // Muting this video element permits inline autoplay on mobile without muting audio.
 return track?<><video ref={element} autoPlay playsInline muted className="broadcast-video" style={mirrored?{transform:'scaleX(-1)'}:undefined} onPlaying={()=>setBlocked(false)} onError={()=>setBlocked(true)} aria-label={local?t('s3.video.your_camera_preview'):t('s3.video.live_camera')}/>{blocked&&<button className="live-video-play" onClick={()=>{void element.current?.play().catch(()=>setBlocked(true));}}>{t('s3.video.play_live_video')}</button>}</>:<div className="broadcast-no-video">{t('s3.video.waiting_for_camera')}</div>;
}

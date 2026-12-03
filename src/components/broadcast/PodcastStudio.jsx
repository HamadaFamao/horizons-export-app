import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {resolveStageLayout} from '@/lib/broadcastStageLayout';
import {studioPlacements,studioPresentation,studioPresets} from '@/lib/liveStudioPresentation';
import {MEETING_WASM_BASE_URL,MEETING_SELFIE_SEGMENTER_URL} from '@/lib/mediaStorageAssets';

// Receiver-local composition of authorized tracks only. Never captures, publishes,
// changes grants, calls the backend, or attaches remote audio a second time.
export default function PodcastStudio({state,media,onSelect,onFallback}){
 const {t}=useTranslation();
 const canvas=useRef(null),latest=useRef(null),[noticeKey,setNoticeKey]=useState('preparing');
 const people=resolveStageLayout(state).all,presentation=studioPresentation(state.broadcast.stage_presentation);
 latest.current={people,media,presentation,broadcast:state.broadcast};
 useEffect(()=>{let stopped=false,frame=0,segmenter=null,cursor=0,lastFrame=0,slow=0;const attached=new Map(),assets=new Map(),assetTimers=new Set();const output=canvas.current,ctx=output.getContext('2d');
  const fail=()=>{if(stopped)return;stopped=true;cancelAnimationFrame(frame);setNoticeKey('fallback');onFallback();};
  const deadline=setTimeout(fail,12000);
  const detach=e=>{e.track.detach(e.video);e.video.remove();};
  const image=path=>{if(!path)return null;if(!assets.has(path)){const img=new Image();img.crossOrigin='anonymous';const timer=setTimeout(fail,12000);assetTimers.add(timer);const done=()=>{clearTimeout(timer);assetTimers.delete(timer);};img.onload=done;img.onerror=()=>{done();if(path.startsWith('/live-studios/'))fail();};img.src=path;assets.set(path,img);}return assets.get(path);};
  const draw=now=>{if(stopped)return;try{frame=requestAnimationFrame(draw);if(document.hidden||now-lastFrame<1000/15)return;lastFrame=now;const start=performance.now(),s=latest.current;const places=studioPlacements(s.people,s.presentation.shot,s.presentation.focusUserId||s.broadcast.main_stage_user_id);const preset=studioPresets.find(p=>p.id===s.presentation.preset),bg=image(preset.image);if(!bg?.complete||!bg.naturalWidth){if(bg?.complete)fail();return;}clearTimeout(deadline);ctx.drawImage(bg,0,0,960,540);
   const ids=new Set(places.map(p=>p.identity));for(const [id,e]of attached)if(!ids.has(id)){detach(e);attached.delete(id);}
   for(const p of places){const trk=s.media.tracks.find(item=>item.identity===p.identity),paused=p.host&&(s.broadcast.host_away||s.broadcast.state==='reconnecting');let e=attached.get(p.identity);const usable=trk?.camera&&trk.track&&!paused;
    if(e&&(!usable||e.track!==trk.track)){detach(e);attached.delete(p.identity);e=null;}
    if(usable&&!e){const video=document.createElement('video');video.muted=true;video.playsInline=true;video.autoplay=true;video.className='live-podcast-source';video.setAttribute('aria-hidden','true');video.tabIndex=-1;output.parentElement.insertBefore(video,output);trk.track.attach(video);void video.play().catch(()=>{});const input=document.createElement('canvas');input.width=256;input.height=256;const cut=document.createElement('canvas');cut.width=256;cut.height=256;e={input,inputContext:input.getContext('2d'),video,track:trk.track,cut,context:cut.getContext('2d',{willReadFrequently:true}),mask:null,last:0};attached.set(p.identity,e);}
    p.entry=e;if(e)Object.assign(e.video.style,{left:(p.x*100)+'%',top:(p.y*100)+'%',width:(p.width*100)+'%',height:(p.height*100)+'%'});if(e&&e.video.readyState>=2&&!e.video.paused){e.inputContext.clearRect(0,0,256,256);const scale=Math.min(256/e.video.videoWidth,256/e.video.videoHeight);const iw=e.video.videoWidth*scale,ih=e.video.videoHeight*scale;e.source={x:(256-iw)/2,y:(256-ih)/2,w:iw,h:ih};e.inputContext.drawImage(e.video,e.source.x,e.source.y,iw,ih);}
   }
   // Decoder elements live beneath the canvas at their rendered slot dimensions.
   // LiveKit adaptive streaming can observe real stage visibility and size; detached
   // video elements are paused by the SDK. Keep its background/bandwidth policy intact.
   // One shared model; at most ONE 256px inference per frame, round-robin.
   const eligible=places.filter(p=>p.entry&&p.entry.video.readyState>=2&&!p.entry.video.paused);if(eligible.length){const p=eligible[cursor++%eligible.length],e=p.entry;if(now-e.last>180){segmenter.segmentForVideo(e.input,performance.now(),result=>{const mask=result.categoryMask;if(mask){e.mask={data:new Uint8Array(mask.getAsUint8Array()),w:mask.width,h:mask.height};}result.close();});e.last=now;}}
   for(const p of places){const e=p.entry,x=p.x*960,y=p.y*540,w=p.width*960,h=p.height*540;
    if(e?.mask&&e.video.readyState>=2&&!e.video.paused){e.context.clearRect(0,0,256,256);e.context.drawImage(e.input,0,0);const pixels=e.context.getImageData(0,0,256,256);let left=256,top=256,right=0,bottom=0;for(let yy=0;yy<256;yy++)for(let xx=0;xx<256;xx++){const m=e.mask.data[Math.floor(yy*e.mask.h/256)*e.mask.w+Math.floor(xx*e.mask.w/256)];const foreground=m===0&&xx>=e.source.x&&xx<e.source.x+e.source.w&&yy>=e.source.y&&yy<e.source.y+e.source.h;pixels.data[(yy*256+xx)*4+3]=foreground?255:0;if(foreground){left=Math.min(left,xx);top=Math.min(top,yy);right=Math.max(right,xx+1);bottom=Math.max(bottom,yy+1);}}e.context.putImageData(pixels,0,0);if(right>left&&bottom>top){const factor=Math.min(w/(right-left),h/(bottom-top)),dw=(right-left)*factor,dh=(bottom-top)*factor;ctx.drawImage(e.cut,left,top,right-left,bottom-top,x+(w-dw)/2,y+h-dh,dw,dh);}
    }else{const avatar=image(p.avatar_url||(p.host?s.broadcast.cover_url:null)||'/default-avatar.svg');ctx.save();ctx.beginPath();ctx.arc(x+w/2,y+h*.45,Math.min(w*.3,48),0,Math.PI*2);ctx.clip();if(avatar?.complete&&avatar.naturalWidth)ctx.drawImage(avatar,x+w/2-48,y+h*.45-48,96,96);else{ctx.fillStyle='#465368';ctx.fillRect(x,y,w,h);}ctx.restore();}
   }
   // The shared desk occludes lower bodies, avoiding separate webcam rectangles.
   ctx.drawImage(bg,0,bg.naturalHeight*.79,bg.naturalWidth,bg.naturalHeight*.21,0,540*.79,960,540*.21);
   output.dataset.frameMs=(performance.now()-start).toFixed(1);output.dataset.participants=String(places.length);if(performance.now()-start>70)slow++;else slow=Math.max(0,slow-1);if(slow>=5){fail();return;}setNoticeKey('');}catch{fail();}
  };
  void(async()=>{try{const vision=await import('@mediapipe/tasks-vision');if(stopped)return;const files=await vision.FilesetResolver.forVisionTasks(MEETING_WASM_BASE_URL);if(stopped)return;const model=await vision.ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetPath:MEETING_SELFIE_SEGMENTER_URL,delegate:'GPU'},runningMode:'VIDEO',outputCategoryMask:true,outputConfidenceMasks:false});if(stopped){model.close();return;}segmenter=model;frame=requestAnimationFrame(draw);}catch{fail();}})();
  return()=>{stopped=true;clearTimeout(deadline);cancelAnimationFrame(frame);segmenter?.close();for(const e of attached.values())detach(e);attached.clear();for(const timer of assetTimers)clearTimeout(timer);assetTimers.clear();for(const img of assets.values()){img.onload=null;img.onerror=null;}assets.clear();};
 },[onFallback]);
 return <section className="live-podcast-stage" aria-label={t('s3.podcastStudio.aria_label')}><canvas ref={canvas} width="960" height="540" aria-label={t('s3.podcastStudio.canvas_aria')}/>{noticeKey&&<p role="status">{t('s3.podcastStudio.notice_'+noticeKey)}</p>}<div className="live-podcast-identities">{people.map(p=>{const trk=media.tracks.find(item=>item.identity===p.identity),paused=p.host&&(state.broadcast.host_away||state.broadcast.state==='reconnecting'),roleLabel=p.host?t('s3.podcastStudio.role_host'):t('s3.podcastStudio.role_guest'),ariaLabel=[p.name,roleLabel,...(paused?[t('s3.podcastStudio.media_paused')]:!trk?.camera?[t('s3.podcastStudio.camera_off')]:[]),...(!trk?.mic||p.mic_blocked?[t('s3.podcastStudio.microphone_off')]:[])].join(' · ');return <button key={p.user_id} disabled={!onSelect} onClick={()=>onSelect?.(p)} aria-label={ariaLabel}><span>{p.name}</span><small>{paused?t('s3.podcastStudio.paused'):!trk?.camera?t('s3.podcastStudio.camera_off'):!trk?.mic||p.mic_blocked?t('s3.podcastStudio.mic_off'):roleLabel}</small></button>;})}</div></section>;
}

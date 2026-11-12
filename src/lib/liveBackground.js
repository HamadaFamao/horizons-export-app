import {prepareMeetingBackground} from './familyMeetingBackground.js';

// Live-only runtime guard. Keep the shared processor and full source quality;
// an inadequate device falls back once, rather than repeatedly attaching it.
export async function prepareLiveBackground(track,value,{current,onFallback,onFailure=()=>{},onSample=()=>{},now=()=>performance.now(),schedule=setInterval,cancel=clearInterval},prepare=prepareMeetingBackground){
 let frames=0;const source=track.mediaStreamTrack;
 await prepare(track,value,undefined,undefined,()=>{frames++;});
 if(value==='none'||!current())return;
 let previous=frames,started=now(),timer;
 const stop=()=>{cancel(timer);source?.removeEventListener('ended',stop);};
 timer=schedule(()=>{
  if(!current()||source?.readyState==='ended'){stop();return;}
  const elapsed=now()-started;
  if(elapsed<12000)return;
  const fps=(frames-previous)*1000/elapsed;
  onSample(fps);
  previous=frames;started=now();
  if(fps>=6)return;
  stop();
  void track.stopProcessor().then(()=>{if(current())onFallback(fps);}).catch(()=>{if(current()){track.stop();onFailure();}});
 },1000);
 source?.addEventListener('ended',stop,{once:true});
}

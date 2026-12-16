import {hasExtraLiveAr,needsVideoFilterProcessor,normalizeVideoFilter,originalVideoFilter} from './liveVideoFilter.js';
import {createVideoFilterBinding} from './liveVideoFilterBinding.js';
// Local capture only: no transport, backend, tokens, presence, or public session.
export function createLivePractice({mediaDevices,onChange,document,createProcessor,getEligibility,makeStream=tracks=>new MediaStream(tracks)}) {
 let stream=null,epoch=0,disposed=false,facing='user';
 let videoFilter=originalVideoFilter(),localTrack=null;
 const emit=value=>{if(!disposed)onChange(value);};
 const filters=createVideoFilterBinding({createProcessor,getEligibility,current:()=>!disposed&&!document?.hidden,onChange:patch=>{videoFilter=patch.videoFilter;emit({...patch,mirrorCssFallback:false});},onSample:sample=>emit({videoFilterSample:sample})});
 const setVideoFilter=async value=>{const normalized=normalizeVideoFilter(value);videoFilter=normalized;emit({videoFilter,mirrorCssFallback:false});const ok=await filters.apply(localTrack,videoFilter);if(localTrack&&!ok&&normalized.mirror){videoFilter={...videoFilter,mirror:true};emit({videoFilter,mirrorCssFallback:true});}return ok;};
 const stop=()=>{epoch++;void filters.stop();stream?.getTracks().forEach(t=>t.stop());stream=null;localTrack=null;emit({stream:null,camera:false,mic:false,pending:false});};
 const open=async({camera=true,mic=false,cameraFacing=facing}={})=>{
  stop();if(disposed||document?.hidden)return false;
  if(!camera&&!mic)return true;
  const ticket=epoch;emit({pending:true,error:''});
  try {
   const captured=await mediaDevices.getUserMedia({video:camera?{facingMode:cameraFacing,width:{ideal:960},height:{ideal:540},frameRate:{ideal:24,max:30}}:false,audio:mic});
   if(disposed||ticket!==epoch||document?.hidden){captured.getTracks().forEach(t=>t.stop());return false;}
   facing=cameraFacing;stream=captured;
   const raw=captured.getVideoTracks()[0];let processor=null;
   if(raw)localTrack={
    async setProcessor(next){processor=next;await next.init({track:raw});if(ticket===epoch&&stream===captured)emit({stream:makeStream([next.processedTrack,...captured.getAudioTracks()])});},
    async stopProcessor(){await processor?.destroy();processor=null;if(ticket===epoch&&stream===captured)emit({stream:captured});},
    stop(){raw.stop();if(ticket===epoch)emit({camera:false});},
   };
   emit({stream,camera:!!raw,mic:captured.getAudioTracks().length>0,pending:false,facing,error:''});
   if(raw&&needsVideoFilterProcessor(videoFilter)){const desired=videoFilter;const ok=await filters.apply(localTrack,desired);if(!ok&&desired.mirror&&ticket===epoch){videoFilter={...videoFilter,mirror:true};emit({videoFilter,mirrorCssFallback:true});}}
   return ticket===epoch;
  } catch {if(ticket===epoch)emit({pending:false,error:'Camera or microphone unavailable. Check permission and try again.'});return false;}
 };
 const hide=()=>{if(document?.hidden)stop();};
 document?.addEventListener('visibilitychange',hide);document?.defaultView?.addEventListener('pagehide',stop);
 return {open,stop,setVideoFilter,dispose(){stop();disposed=true;document?.removeEventListener('visibilitychange',hide);document?.defaultView?.removeEventListener('pagehide',stop);}};
}


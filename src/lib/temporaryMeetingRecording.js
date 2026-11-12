// RAM-only compositor. It never uploads, persists, or stops meeting-owned tracks.
export const TEMP_RECORDING_LIMIT_BYTES=120*1024*1024;
export const TEMP_RECORDING_LIMIT_MS=20*60*1000;
export function temporaryRecordingSupported(env=globalThis){return !!(env.MediaRecorder&&env.AudioContext&&env.HTMLCanvasElement?.prototype.captureStream);}
export function recordingMime(Recorder=globalThis.MediaRecorder){return ['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(type=>Recorder?.isTypeSupported(type))||'';}
export function createTemporaryRecording({snapshot,onState,env=globalThis}) {
 let recorder=null,context=null,destination=null,canvasStream=null,timer=null,started=0,bytes=0,chunks=[],url=null,disposed=false,finishing=false,discarding=false;
 const videos=new Map(),audio=new Map();
 const emit=value=>{if(!disposed)onState(value);};
 const releaseMedia=()=>{clearInterval(timer);timer=null;for(const node of audio.values())node.disconnect();audio.clear();for(const video of videos.values()){video.pause();video.srcObject=null;}videos.clear();canvasStream?.getTracks().forEach(track=>track.stop());canvasStream=null;void context?.close().catch(()=>{});context=null;destination=null;};
 const discard=()=>{if(url)env.URL.revokeObjectURL(url);url=null;chunks=[];bytes=0;};
 const stop=(reason='ready')=>{if(!recorder||recorder.state==='inactive'||finishing)return;finishing=true;emit({status:'stopping',reason});recorder.stop();};
 async function start(){
  if(disposed||recorder?.state==='recording')return;
  if(!temporaryRecordingSupported(env)||!recordingMime(env.MediaRecorder))throw Error('recording_unsupported');
  discard();finishing=false;discarding=false;context=new env.AudioContext();
  try{
   await context.resume();if(disposed)throw Error('recording_interrupted');destination=context.createMediaStreamDestination();
   const canvas=env.document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const drawing=canvas.getContext('2d');if(!drawing)throw Error('recording_unsupported');
   const render=()=>{
    const view=snapshot(),people=view.participants||[],screen=view.screen;
    const tracks=new Set(),sounds=new Set();
    drawing.fillStyle='#171820';drawing.fillRect(0,0,1280,720);
    drawing.fillStyle='#f2ede4';drawing.font='22px sans-serif';drawing.fillText((view.title||'Family Meeting').slice(0,85),24,32);
    const draw=(person,x,y,w,h)=>{
     const track=person.track?.mediaStreamTrack;
     drawing.fillStyle='#282934';drawing.fillRect(x,y,w,h);
     if(track&&track.readyState==='live'){
      tracks.add(track);let video=videos.get(track);
      if(!video){video=env.document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=new env.MediaStream([track]);void video.play().catch(()=>{});videos.set(track,video);}
      if(video.readyState>=2){const scale=Math.min(w/video.videoWidth,(h-28)/video.videoHeight);if(Number.isFinite(scale))drawing.drawImage(video,x+(w-video.videoWidth*scale)/2,y,video.videoWidth*scale,video.videoHeight*scale);}
     }else{drawing.fillStyle='#cbb89f';drawing.font='24px sans-serif';drawing.fillText((person.name||'Family member').slice(0,18),x+12,y+Math.max(28,(h-28)/2));}
     drawing.fillStyle='#f2ede4';drawing.font='16px sans-serif';drawing.fillText((person.name||'Family member').slice(0,Math.max(6,Math.floor(w/9))),x+10,y+h-8);
    };
    if(screen?.track)draw(screen,16,48,1248,480);
    const top=screen?.track?540:48,area=720-top-12,columns=Math.max(1,Math.ceil(Math.sqrt(people.length*(screen?.track?5:1.7)))),rows=Math.max(1,Math.ceil(people.length/columns));
    people.forEach((person,i)=>{
     draw({name:person.name,track:person.camera?person.videoTrack:null},16+(i%columns)*1248/columns,top+Math.floor(i/columns)*area/rows,1248/columns-8,area/rows-8);
     const track=person.microphone?person.audioTrack?.mediaStreamTrack:null;
     if(track&&track.readyState==='live'){sounds.add(track);if(!audio.has(track)){const node=context.createMediaStreamSource(new env.MediaStream([track]));node.connect(destination);audio.set(track,node);}}
    });
    for(const [track,video] of videos)if(!tracks.has(track)){video.pause();video.srcObject=null;videos.delete(track);}
    for(const [track,node] of audio)if(!sounds.has(track)){node.disconnect();audio.delete(track);}
   };
   render();canvasStream=canvas.captureStream(12);
   const stream=new env.MediaStream([...canvasStream.getVideoTracks(),...destination.stream.getAudioTracks()]);
   recorder=new env.MediaRecorder(stream,{mimeType:recordingMime(env.MediaRecorder),videoBitsPerSecond:1200000,audioBitsPerSecond:96000});
   recorder.ondataavailable=event=>{if(disposed||discarding)return;if(event.data.size){chunks.push(event.data);bytes+=event.data.size;if(bytes>=TEMP_RECORDING_LIMIT_BYTES)stop('limit');}};
   recorder.onerror=()=>stop('interrupted');
   recorder.onstop=()=>{releaseMedia();if(disposed||discarding){discard();emit({status:'idle',url:null});return;}const blob=new env.Blob(chunks,{type:recorder.mimeType});chunks=[];url=blob.size?env.URL.createObjectURL(blob):null;emit({status:url?'ready':'failed',url,bytes:blob.size});};
   recorder.start(1000);started=Date.now();emit({status:'recording',started});
   timer=setInterval(()=>{try{render();if(Date.now()-started>=TEMP_RECORDING_LIMIT_MS)stop('limit');}catch{stop('interrupted');}},1000/12);
  }catch(error){releaseMedia();discard();throw error;}
 }
 return {start,stop,discard(){discarding=true;stop();discard();emit({status:'idle',url:null});},dispose(){disposed=true;if(recorder?.state!=='inactive')try{recorder?.stop();}catch{/* Already stopped. */}releaseMedia();discard();}};
}

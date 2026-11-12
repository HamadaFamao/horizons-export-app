// Generate a small, permanent public-video poster from the selected local file.
// No remote media request, playback, video copy or private-post upload is involved.
export function posterFrameTime(duration) {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('This video could not be read. Please choose another video.');
  return Math.min(3, duration / 4);
}
export function posterBounds(width,height) {
  if (!(width>0&&height>0)) throw new Error('This video has no readable picture. Please choose another video.');
  const scale=Math.min(1200/width,630/height);
  return {width:Math.round(width*scale),height:Math.round(height*scale),x:Math.round((1200-width*scale)/2),y:Math.round((630-height*scale)/2)};
}
function waitFor(video,event,timeout) {
  return new Promise((resolve,reject)=>{
    const finish=error=>{clearTimeout(timer);video.removeEventListener(event,ready);video.removeEventListener('error',failed);error?reject(error):resolve();};
    const ready=()=>finish(),failed=()=>finish(new Error('We could not prepare a preview for this video. Please choose another video or try again.'));
    const timer=setTimeout(failed,timeout);video.addEventListener(event,ready,{once:true});video.addEventListener('error',failed,{once:true});
  });
}
export async function generateVideoPoster(file,{document:doc=globalThis.document,urlApi=globalThis.URL,timeout=15000}={}) {
  const video=doc.createElement('video'),url=urlApi.createObjectURL(file);
  video.muted=true;video.playsInline=true;video.preload='auto';
  try{
    const metadata=waitFor(video,'loadedmetadata',timeout);video.src=url;video.load();await metadata;
    const bounds=posterBounds(video.videoWidth,video.videoHeight);
    // MediaRecorder WebM may have no duration index. It is still decodable:
    // use its first decoded frame instead of seeking an unknown timeline.
    if(video.duration === Infinity){
      if(video.readyState<2)await waitFor(video,'loadeddata',timeout);
    }else{
      const time=posterFrameTime(video.duration);
      const decoded=waitFor(video,'seeked',timeout);video.currentTime=time;await decoded;
    }
    const canvas=doc.createElement('canvas');canvas.width=1200;canvas.height=630;
    const context=canvas.getContext('2d');if(!context)throw Error('Your browser could not prepare a video preview. Please try another browser.');
    context.fillStyle='#111827';context.fillRect(0,0,1200,630);
    context.drawImage(video,bounds.x,bounds.y,bounds.width,bounds.height);
    for(const quality of [0.82,0.68,0.52]){
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('The video preview could not be created. Please try again.')),'image/jpeg',quality));
      if(blob.type==='image/jpeg'&&blob.size>0&&blob.size<=250*1024)return blob;
    }
    throw Error('The video preview is too large. Please choose another video.');
  }finally{video.pause();video.removeAttribute('src');video.load();urlApi.revokeObjectURL(url);}
}

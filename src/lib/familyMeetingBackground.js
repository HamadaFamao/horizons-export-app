import {
  MEETING_WASM_BASE_URL,
  MEETING_SELFIE_SEGMENTER_URL,
} from './mediaStorageAssets.js';

export const MEETING_BACKGROUNDS = ['none','blur','office','studio','family-room'];
export const backgroundMode = value => value==='none'?{mode:'disabled'}:value==='blur'?{mode:'background-blur',blurRadius:12}:{mode:'virtual-background',imagePath:`/meeting-backgrounds/${value}.svg`};

// The model, WASM and room images are served by Famo. Camera frames stay on device.
export async function prepareMeetingBackground(track,value,load=()=>import('@livekit/track-processors'),validateImage=async path=>{const image=new Image();image.crossOrigin='Anonymous';image.src=path;await image.decode();const bitmap=await createImageBitmap(image);bitmap.close();},onFrame=()=>{}) {
  if(!MEETING_BACKGROUNDS.includes(value))throw new Error('background_invalid');
  if(value==='none')return;
  const {BackgroundProcessor,supportsBackgroundProcessors}=await load();
  if(!supportsBackgroundProcessors())throw new Error('background_unsupported');
  const mode=backgroundMode(value);
  if(mode.imagePath)await validateImage(mode.imagePath);
  let ready,frames=0;
  const warmed=new Promise(resolve=>{ready=resolve;});
  const processor=BackgroundProcessor({...mode,assetPaths:{tasksVisionFileSet:MEETING_WASM_BASE_URL,modelAssetPath:MEETING_SELFIE_SEGMENTER_URL},onFrameProcessed:()=>{onFrame();if(++frames===3)ready();}});
  let timeout;
  try {
    await track.setProcessor(processor);
    // LiveKit's processor passes through its first frame. Keep the camera
    // unpublished until the segmentation pipeline has produced processed frames.
    await Promise.race([warmed,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('background_failed')),15000);})]);
  }catch(error){await processor.destroy();throw error;}
  finally{clearTimeout(timeout);}
}

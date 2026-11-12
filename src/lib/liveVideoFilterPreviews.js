import {VIDEO_FILTERS,createVideoFilterRenderer} from './liveVideoFilterRenderer.js';

// One small captured frame, one temporary GL context; never nine live processors.
export function createVideoFilterPreviews(source,intensity=40,doc=globalThis.document){
 const input=doc.createElement('canvas'),canvas=doc.createElement('canvas');input.width=96;input.height=112;const ctx=input.getContext('2d');
 if(source?.videoWidth&&source.readyState>=2)ctx.drawImage(source,0,0,96,112);
 else{const g=ctx.createLinearGradient(0,0,96,112);g.addColorStop(0,'#c48c65');g.addColorStop(.35,'#ecd0b9');g.addColorStop(.65,'#789b85');g.addColorStop(1,'#293d58');ctx.fillStyle=g;ctx.fillRect(0,0,96,112);}
 let renderer;try{renderer=createVideoFilterRenderer(canvas);return Object.fromEntries(VIDEO_FILTERS.map(f=>{renderer.draw(input,{id:f.id,intensity:f.id==='original'?0:intensity},96,112);return [f.id,canvas.toDataURL('image/jpeg',.8)];}));}finally{renderer?.destroy();input.width=input.height=1;canvas.remove();input.remove();}
}

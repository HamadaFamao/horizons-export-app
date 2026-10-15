import sharp from 'sharp';
export const UPLOAD_MAX_BYTES=2*1024*1024;
let running=0;
const waiting=[];
async function enter(compact){
 if(running<2){running++;return;}
 if(!compact||waiting.length>=4)throw failure(503);
 await new Promise((resolve,reject)=>{
  const waiter=()=>{clearTimeout(timer);resolve();};
  const timer=setTimeout(()=>{const at=waiting.indexOf(waiter);if(at>=0)waiting.splice(at,1);reject(failure(503));},3000);
  waiting.push(waiter);
 });
}
function leave(){const next=waiting.shift();if(next)next();else running--;}

const failure=(status)=>Object.assign(Error('identity_image_rejected'),{status});
export const PROFILE_SOURCE_MAX_BYTES=5*1024*1024;
export function normalizeAvatar(input,type){return normalizeImage(input,type,UPLOAD_MAX_BYTES);}
export function normalizeProfileAvatar(input,type){return normalizeImage(input,type,PROFILE_SOURCE_MAX_BYTES,true);}
async function normalizeImage(input,type,maxBytes,compact=false){
 if(!Buffer.isBuffer(input)||!input.length||input.length>maxBytes)throw failure(413);
 if(!['image/png','image/jpeg','image/webp'].includes(type))throw failure(415);
 const magic=type==='image/png'?input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
  type==='image/jpeg'?input[0]===255&&input[1]===216&&input[2]===255:
  input.toString('ascii',0,4)==='RIFF'&&input.toString('ascii',8,12)==='WEBP';
 if(!magic)throw failure(415);
 await enter(compact);
 try{
  const image=sharp(input,{limitInputPixels:16*1024*1024,failOn:'warning',animated:true}).timeout({seconds:5});
  const meta=await image.metadata();
  if(!['png','jpeg','webp'].includes(meta.format)||type!=='image/'+meta.format||(meta.pages||1)!==1)throw failure(415);
  // Decode and re-encode; originals, EXIF/GPS/comments/profiles never enter storage.
  // Profile thumbnails match leaderboard display density; private upload bytes stay stable.
  const size=compact?128:256,options=compact?{palette:true,colours:64,compressionLevel:6,effort:1}:{palette:true,colours:128,compressionLevel:9};
  let png=await image.rotate().resize(size,size,{fit:'cover',withoutEnlargement:true})
   .toColourspace('srgb').png(options).toBuffer();
  if(compact&&png.length>16384)png=await image.resize(112,112,{fit:'cover',withoutEnlargement:true}).png(options).toBuffer();
  if(png.length>65536)throw failure(413);return png;
 }catch(e){if(e.status)throw e;throw failure(415);}
 finally{leave();}
}

// Delivery-only representation. Stored upload bytes and their digests are unchanged.
export async function compactDeliveryWebP(png,{podium=false,preview=false}={}){
 if(!Buffer.isBuffer(png)||png.length>65536||png.length<8||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw failure(415);
 await enter(true);
 try{
  const image=sharp(png,{limitInputPixels:256*256,failOn:'warning',animated:true}).timeout({seconds:3});
  const meta=await image.metadata();if(meta.format!=='png'||(meta.pages||1)!==1)throw failure(415);
  const webp=await image.rotate().resize(preview?48:podium?96:128,preview?48:podium?96:128,{fit:'cover',withoutEnlargement:true}).toColourspace('srgb').webp({quality:preview?40:podium?50:64,effort:1}).toBuffer();
  if(webp.length>16384)throw failure(413);return webp;
 }catch(e){if(e.status)throw e;throw failure(415);}finally{leave();}
}

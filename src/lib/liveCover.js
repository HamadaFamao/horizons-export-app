import {supabase} from './supabaseClient';
export const liveCover=({session,channel,host}={})=>session?.cover_url||channel?.cover_url||host?.avatar_url||'/branding/famo-mark-approved-transparent.png';
export async function uploadLiveCover(file,userId){
 if(!file?.type?.startsWith('image/')||file.size>15*1024*1024)throw Error('Choose an image smaller than 15 MB.');
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
  if(!blob||blob.size>1048576)throw Error('This cover is too large. Choose a smaller image.');
  const path=userId+'/'+crypto.randomUUID()+'.webp';
  const {error}=await supabase.storage.from('live-covers').upload(path,blob,{contentType:'image/webp',upsert:false});if(error)throw Error('Cover upload failed. Please retry.');
  return supabase.storage.from('live-covers').getPublicUrl(path).data.publicUrl;
 }finally{bitmap.close();}
}

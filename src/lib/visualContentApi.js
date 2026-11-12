import {supabase} from '@/lib/supabaseClient';
import {compressImage} from '@/utils/imageUtils';
import {VISUAL_BUCKET} from '@/lib/visualContent';
const urls=new Map(), reads=new Map();
export function invalidateVisualContent(){reads.clear();window.dispatchEvent(new Event('famo:visual-content'));}
export async function visualAdmin(action,payload={}) {
  const {data,error}=await supabase.rpc('admin_visual_content',{p_action:action,p_payload:payload});
  if(error)throw error;
  if(!['catalog','get','assets','preview.assets'].includes(action))invalidateVisualContent();
  return data;
}
export async function resolveVisualImages(items) {
  const paths=[...new Set(items.flatMap(i=>[i.image,i.mobile_image]).filter(a=>a?.source==='storage').map(a=>a.uri))];
  const missing=paths.filter(p=>!urls.get(p)||urls.get(p).expires<Date.now());
  if(missing.length){const {data,error}=await supabase.storage.from(VISUAL_BUCKET).createSignedUrls(missing,300);if(error)throw error;
    for(const a of data||[])if(a.signedUrl)urls.set(a.path,{url:a.signedUrl,expires:Date.now()+240000});}
  const url=a=>!a?null:a.source==='storage'?urls.get(a.uri)?.url||null:a.uri;
  return items.map(i=>({...i,image_url:url(i.image),mobile_image_url:url(i.mobile_image)}));
}
export async function getVisualLocation(key) {
  const cached=reads.get(key);if(cached?.until>Date.now())return cached.promise;
  const entry={until:Infinity};
  entry.promise=(async()=>{const {data,error}=await supabase.rpc('visual_content',{p_location:key});if(error)throw error;
    const serverTime=Date.parse(data.server_time),remaining=data.next_change?Date.parse(data.next_change)-serverTime:30000;
    const delay=Math.max(1000,Math.min(30000,remaining));entry.until=Date.now()+delay;
    return {...data,items:await resolveVisualImages(data.items||[]),receivedAt:Date.now(),serverTime,delay};})();
  reads.set(key,entry);try{return await entry.promise;}catch(error){reads.delete(key);throw error;}
}
export async function uploadVisual(file,userId,attempt) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Choose a JPG, PNG or WebP image under 10 MB.');
  if(!attempt.path){const image=await compressImage(file);if(image.size>2*1024*1024)throw new Error('Please choose a smaller image.');
    const dimensions=await createImageBitmap(image);attempt.width=dimensions.width;attempt.height=dimensions.height;dimensions.close();
    const path=`visual-content/${userId}/${attempt.id}.jpg`;
    const {error}=await supabase.storage.from(VISUAL_BUCKET).upload(path,image,{upsert:false,contentType:'image/jpeg',cacheControl:'31536000'});
    // Reconcile an uncertain completed upload without overwriting immutable bytes.
    if(error){const check=await supabase.storage.from(VISUAL_BUCKET).createSignedUrl(path,30);if(check.error||!check.data?.signedUrl)throw error;}
    attempt.path=path;
  }
  return visualAdmin('asset.register',{id:attempt.id,path:attempt.path,name:file.name,width:attempt.width,height:attempt.height});
}

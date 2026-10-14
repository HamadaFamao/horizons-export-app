import {normalizeProfileAvatar,PROFILE_SOURCE_MAX_BYTES} from '../local-candidate/normalize-avatar.mjs';
const prefix='https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/profile-photos/';
export function safeProfilePhotoReference(ref){
 if(typeof ref!=='string'||ref.length>2048||!ref.startsWith(prefix)||/[\\%#\s]/.test(ref))throw Error('profile_photo_source_invalid');
 const tail=ref.slice(prefix.length);if(!/^[a-zA-Z0-9_/.~-]+[.](png|jpg|jpeg|webp)([?](t|v|cacheBuster)=[0-9]+)?$/.test(tail)||/(^|\/)[.]{1,2}(\/|[?]|$)/.test(tail))throw Error('profile_photo_source_invalid');
 const url=new URL(ref);if(url.href!==ref||url.username||url.password)throw Error('profile_photo_source_invalid');return ref;
}
export function createHostedProfilePhotoStore(fetcher=fetch){return Object.freeze({async read(ref){
 const r=await fetcher(safeProfilePhotoReference(ref),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok||r.redirected){await r.body?.cancel();throw Error('profile_photo_read_unavailable');}
 const length=r.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>PROFILE_SOURCE_MAX_BYTES)){await r.body?.cancel();throw Error('profile_photo_size_invalid');}
 const reader=r.body?.getReader();if(!reader)throw Error('profile_photo_read_unavailable');let size=0,done=false;const parts=[];
 try{for(;;){const item=await reader.read();if(item.done){done=true;break;}size+=item.value.length;if(size>PROFILE_SOURCE_MAX_BYTES)throw Error('profile_photo_size_invalid');parts.push(item.value);}
 if(length!==null&&Number(length)!==size)throw Error('profile_photo_size_invalid');return await normalizeProfileAvatar(Buffer.concat(parts,size),r.headers.get('content-type')?.split(';')[0]);
 }finally{if(!done)await reader.cancel().catch(()=>{});reader.releaseLock();}
}});}

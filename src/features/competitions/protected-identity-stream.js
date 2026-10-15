// Bounded one-response previews, never an authorization or cross-request cache.
const unavailable=()=>Object.assign(Error('Identity preview unavailable.'),{status:503});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});promise.catch(()=>{});return{promise,resolve,reject}};
export function readIdentityStream(response,{viewerId,signal}){
 const first=deferred(),pending=new Map();let metadata=false,total=0,line='',count=0,version=1;
 const reader=response.body?.getReader();
 const done=(async()=>{
  try{
   if(!reader)throw unavailable();const decoder=new TextDecoder('utf-8',{fatal:true});
   const record=text=>{
    const value=JSON.parse(text);if(++count>(version===2?7:4))throw unavailable();
    if(!metadata){
     if(value?.available!==true||value.viewer_id!==viewerId||!Array.isArray(value.identities)||value.identities.length>51||!Array.isArray(value.avatar_previews)||value.avatar_previews.length>3)throw unavailable();
     if(value.preview_version!==undefined&&value.preview_version!==2)throw unavailable();version=value.preview_version===2?2:1;
     const allowed=new Set(value.identities.filter(r=>r.visible===true).map(r=>r.avatar_url));
     for(const src of value.avatar_previews){if(typeof src!=='string'||!allowed.has(src)||pending.has(src))throw unavailable();const item=deferred();if(version===2){item.refinement=deferred();item.promise.refinement=item.refinement.promise;}pending.set(src,item);}
     value.identities=value.identities.map(row=>({...row,avatar_preview:row.visible===true?pending.get(row.avatar_url)?.promise:undefined}));
     delete value.avatar_previews;metadata=true;first.resolve(value);return;
    }
    const item=pending.get(value?.src);const upgrade=value?.upgrade===true;
    if(!item||upgrade&&(version!==2||!item.finished||item.upgraded)||!upgrade&&item.finished)throw unavailable();
    if(upgrade)item.upgraded=true;else item.finished=true;
    if(value.unavailable===true){(upgrade?item.refinement:item).reject(unavailable());return;}
    if(typeof value.data!=='string'||value.data.length>21848||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.data))throw unavailable();
    const raw=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0));
    if(raw.length<12||raw.length>16384||new TextDecoder().decode(raw.slice(0,4))!=='RIFF'||new TextDecoder().decode(raw.slice(8,12))!=='WEBP')throw unavailable();
    (upgrade?item.refinement:item).resolve(new Blob([raw],{type:'image/webp'}));
   };
   for(;;){signal?.throwIfAborted();const part=await reader.read();signal?.throwIfAborted();if(part.done)break;
    total+=part.value.length;if(total>262144)throw unavailable();line+=decoder.decode(part.value,{stream:true});
    let at;while((at=line.indexOf('\n'))>=0){const next=line.slice(0,at);line=line.slice(at+1);record(next);}if(line.length>196608)throw unavailable();
   }
   line+=decoder.decode();if(line||!metadata)throw unavailable();
  }catch(error){first.reject(error);throw error;}
  finally{for(const item of pending.values()){item.reject(unavailable());item.refinement?.reject(unavailable());}pending.clear();if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}}
 })();done.catch(()=>{});return{metadata:first.promise,done};
}

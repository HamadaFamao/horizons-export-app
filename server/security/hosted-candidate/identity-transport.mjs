import assert from 'node:assert/strict';
import {normalizeAvatar,UPLOAD_MAX_BYTES,compactDeliveryWebP} from '../local-candidate/normalize-avatar.mjs';
import {sha256} from '../local-candidate/private-object-store.mjs';
const base='/api/competitions/identity',U='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',uuid=new RegExp('^'+U+'$','i');
const identities=new RegExp('^'+base+'/competitions/('+U+')/leaderboards/(sender|receiver)/identities$','i');
const media=new RegExp('^/competition-identity-media/('+U+')/(sender|receiver)/('+U+')/('+U+')\\.png$','i');
const ownMedia=new RegExp('^'+base+'/avatar/image/('+U+')\\.png$','i');
const fail=status=>{throw Object.assign(Error('identity_request_invalid'),{status});};
async function bytes(req,max){
 const length=req.headers['content-length'];if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>max))fail(413);
 if(req.body!==undefined){if(!Buffer.isBuffer(req.body))fail(400);if(req.body.length>max)fail(413);return req.body;}
 let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>max)fail(413);chunks.push(chunk);}
 return Buffer.concat(chunks);
}
async function json(req,allowed){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415);
 let value;
 if(req.body!==undefined&&!Buffer.isBuffer(req.body)){
  let raw;try{raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);}catch{fail(400);}
  if(typeof raw!=='string')fail(400);if(Buffer.byteLength(raw)>4096)fail(413);try{value=JSON.parse(raw);}catch{fail(400);}
 }else{try{value=JSON.parse((await bytes(req,4096)).toString('utf8'));}catch(e){if(e.status)throw e;fail(400);}}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))fail(400);return value;
}
const isPNG=b=>Buffer.isBuffer(b)&&b.length>=8&&b.length<=65536&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
export function createIdentityTransport({call,store,profileStore,readMedia,readPodium,origin,validateRequest}){
 assert.equal(typeof call,'function');assert.equal(typeof validateRequest,'function');assert.equal(new URL(origin).origin,origin);
 let active=0;const metadataQueue=[];
 const release=()=>{active--;while(active<4&&metadataQueue.length)metadataQueue.shift().start();};
 const enter=async(metadata,res)=>{
  if(active<4){active++;return;}
  if(!metadata||metadataQueue.length>=4)fail(429);
  await new Promise((resolve,reject)=>{
   const remove=()=>{const i=metadataQueue.indexOf(waiter);if(i>=0)metadataQueue.splice(i,1);clearTimeout(timer);res.removeListener?.('close',closed);};
   const closed=()=>{remove();reject(Object.assign(Error('identity_disconnected'),{status:503}));};
   const waiter={start:()=>{remove();if(res.destroyed){reject(Object.assign(Error('identity_disconnected'),{status:503}));return;}active++;resolve();}};
   const timer=setTimeout(()=>{remove();reject(Object.assign(Error('identity_busy'),{status:503}));},4000);
   metadataQueue.push(waiter);res.once?.('close',closed);
  });
 };
 return async(req,res)=>{
  let entered=false,preparation=null;res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin, Accept');res.setHeader('X-Content-Type-Options','nosniff');
  const respond=(status,value)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}};
  try{
   if(!validateRequest(req))fail(403);
   if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||/[\\%?#]/.test(req.url))fail(400);
   const path=new URL(req.url,origin);if(path.origin!==origin)fail(400);
   await enter(req.method==='GET'&&identities.test(path.pathname),res);entered=true;
   const invoke=(op,input={})=>call(req.headers.authorization,op,input);
   const projection=req.method==='GET'&&path.pathname.match(identities),avatar=req.method==='GET'&&path.pathname.match(media),own=req.method==='GET'&&path.pathname.match(ownMedia);
   const readImage=async(op,args,webp,podium=false,progressive=false)=>{
    if(!store)fail(503);
    const read=async before=>{
     const profile=before.kind==='profile';if(profile&&(!profileStore||op==='owner_avatar_object'))fail(404);
     const png=profile?await profileStore.read(before.reference):await store.read(before.object_key);
     if(!isPNG(png)||!profile&&sha256(png)!==before.sha256)fail(503);
     if(progressive){const [preview,full]=await Promise.all([compactDeliveryWebP(png,{preview:true}),compactDeliveryWebP(png,{podium:true})]);return{preview,full};}
     return webp?compactDeliveryWebP(png,{podium}):png;
    };
    if(readMedia)return readMedia(req.headers.authorization,op,args,read);
    const before=await invoke(op,args);if(!before)fail(404);const png=await read(before);
    const after=await invoke(op,args);if(!after||['kind','asset_id','reference','object_key','sha256'].some(k=>after[k]!==before[k]))fail(404);
    return png;
   };
   let value;
   if(avatar||own){
    const webp=!own&&req.headers.accept==='image/webp, image/png';
    const op=own?'owner_avatar_object':'avatar_object',args=own?{asset:own[1]}:{cycle:avatar[1],mode:avatar[2],target:avatar[3],asset:avatar[4]};
    const png=await readImage(op,args,webp);
    if(!res.destroyed){res.writeHead(200,{'Content-Type':webp?'image/webp':'image/png','Content-Length':png.length,'Content-Security-Policy':"default-src 'none'; sandbox"});res.end(png);}return;
   }else if(projection){
    const progressive=req.headers.accept==='application/vnd.famo.identity-progressive+json';
    const bundle=(progressive||req.headers.accept==='application/vnd.famo.identity-preview+json')&&typeof readPodium==='function';
    // Ranking is a performance hint only. The existing identity and image checks
    // independently authorize every target; no new disclosure or grant capability.
    const podium=bundle?Promise.resolve().then(()=>readPodium(req.headers.authorization,projection[1],projection[2])).catch(()=>null):null;
    const prepare=draft=>{
     if(!preparation&&bundle&&draft?.available===true&&Array.isArray(draft.identities)){
      preparation=(async()=>{
       const board=await podium;
       const ids=new Set(board?.user_id===draft.viewer_id&&Array.isArray(board.rows)?board.rows.filter(r=>/^[123]$/.test(String(r.rank))).slice(0,3).map(r=>r.user_id):[]);
       return draft.identities.filter(r=>r.visible===true&&ids.has(r.user_id)&&typeof r.avatar_url==='string').slice(0,Math.min(3,Math.max(0,4-active))).flatMap(row=>{
        const m=row.avatar_url.match(media);if(!m||m[1]!==projection[1]||m[2]!==projection[2]||m[3]!==row.user_id)return [];
        const src=row.avatar_url,args={cycle:m[1],mode:m[2],target:m[3],asset:m[4]};
        // A preview reserves the same bounded service capacity as a standalone image.
        active++;
        const result=readImage('avatar_object',args,true,true,progressive).then(bytes=>progressive?({src,data:bytes.full.toString('base64'),preview:bytes.preview.toString('base64')}):({src,data:bytes.toString('base64')}),()=>({src,unavailable:true})).finally(release);
        return [{src,viewer:draft.viewer_id,result}];
       });
      })();preparation.catch(()=>{});
     }
    };
    value=await call(req.headers.authorization,'identities',{cycle:projection[1],mode:projection[2]},{onAuthorizedRead:prepare});
    if(bundle&&value?.available===true&&Array.isArray(value.identities)){
     prepare(value);const prepared=await preparation;
     // Reconcile against the FINAL authorized projection, never the earlier hint.
     const visible=new Set(value.identities.filter(r=>r.visible===true).map(r=>r.avatar_url));
     const selected=prepared.filter(r=>r.viewer===value.viewer_id&&visible.has(r.src));
     if(res.destroyed)return;
     res.writeHead(200,{'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no'});
     res.write(JSON.stringify({...value,avatar_previews:selected.map(r=>r.src),...(progressive?{preview_version:2}:{})})+'\n');
     res.flushHeaders?.();
     const upgrades=[];
     await Promise.allSettled(selected.map(async({result})=>{const frame=await result;if(!res.destroyed){if(progressive&&frame.preview){res.write(JSON.stringify({src:frame.src,data:frame.preview})+'\n');upgrades.push({src:frame.src,data:frame.data,upgrade:true});}else res.write(JSON.stringify(frame)+'\n');}}));
     // All small images precede refinement bytes, avoiding head-of-line delay.
     for(const frame of upgrades)if(!res.destroyed)res.write(JSON.stringify(frame)+'\n');
     if(!res.destroyed)res.end();return;
    }
   }
   else if(path.pathname===base+'/privacy'&&['GET','POST'].includes(req.method))value=await invoke(req.method==='GET'?'visibility':'set_visibility',req.method==='GET'?{}:await json(req,['audience','display']));
   else if(path.pathname===base+'/avatar'&&['GET','POST','DELETE'].includes(req.method)){
    if(req.method==='GET')value=await invoke('avatar');
    else{
     const key=req.headers['idempotency-key'],match=req.headers['if-match'];if(!uuid.test(key||'')||typeof match!=='string'||!/^"(?:none|[0-9a-f-]{36})"$/i.test(match))fail(400);
     const expected=match==='"none"'?null:match.slice(1,-1);if(expected!==null&&!uuid.test(expected))fail(400);
     if(req.method==='DELETE')value=await invoke('delete_avatar',{key,expected});
     else{
      if(!store)fail(503);await invoke('avatar');const type=req.headers['content-type']?.split(';')[0];
      if(!['image/png','image/jpeg','image/webp'].includes(type))fail(415);
      const input=await bytes(req,UPLOAD_MAX_BYTES),png=await normalizeAvatar(input,type),digest=sha256(png);
      const pending=await invoke('begin_upload',{key,expected,inputSha:sha256(input),sha:digest});
      if(pending.complete)value=pending.receipt;else{await store.put(pending.object_key,png,digest);value=await invoke('finish_upload',{key,asset:pending.asset_id});}
     }
    }
   }else fail(404);
   respond(200,value);
  }catch(e){const status=e.status||(e.code==='28000'?401:e.code==='42501'?403:['40001','40P01','55P03'].includes(e.code)?409:e.code==='P0002'?404:['P0001','22007','22023','22P02','22003','23514'].includes(e.code)?400:503);
   if(res.headersSent){if(!res.destroyed)res.end();return;}
   respond(status,{error:status===401?'identity_session_invalid':status===403?'identity_not_authorized':status===409?'identity_conflict_reload':status===404?'identity_unavailable':status===503?'identity_service_unavailable':'identity_request_invalid'});
  }finally{if(preparation)try{const jobs=await preparation;await Promise.allSettled(jobs.map(j=>j.result));}catch{}if(entered)release();}
 };
}

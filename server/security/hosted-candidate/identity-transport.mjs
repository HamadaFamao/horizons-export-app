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
export function createIdentityTransport({call,store,profileStore,readMedia,origin,validateRequest}){
 assert.equal(typeof call,'function');assert.equal(typeof validateRequest,'function');assert.equal(new URL(origin).origin,origin);
 let active=0;
 return async(req,res)=>{
  let entered=false;res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin, Accept');res.setHeader('X-Content-Type-Options','nosniff');
  const respond=(status,value)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}};
  try{
   if(!validateRequest(req))fail(403);
   if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||/[\\%?#]/.test(req.url))fail(400);
   const path=new URL(req.url,origin);if(path.origin!==origin)fail(400);
   if(active>=4)fail(429);active++;entered=true;
   const invoke=(op,input={})=>call(req.headers.authorization,op,input);
   const projection=req.method==='GET'&&path.pathname.match(identities),avatar=req.method==='GET'&&path.pathname.match(media),own=req.method==='GET'&&path.pathname.match(ownMedia);
   let value;
   if(avatar||own){
    const webp=!own&&req.headers.accept==='image/webp, image/png';
    if(!store)fail(503);const op=own?'owner_avatar_object':'avatar_object',args=own?{asset:own[1]}:{cycle:avatar[1],mode:avatar[2],target:avatar[3],asset:avatar[4]};
    const read=async before=>{
     const profile=before.kind==='profile';if(profile&&(!profileStore||own))fail(404);
     const png=profile?await profileStore.read(before.reference):await store.read(before.object_key);
     if(!isPNG(png)||!profile&&sha256(png)!==before.sha256)fail(503);
     return webp?compactDeliveryWebP(png):png;
    };
    let png;
    if(readMedia)png=await readMedia(req.headers.authorization,op,args,read);
    else{
     const before=await invoke(op,args);if(!before)fail(404);png=await read(before);
     const after=await invoke(op,args);if(!after||after.kind!==before.kind||after.asset_id!==before.asset_id||after.reference!==before.reference||after.object_key!==before.object_key||after.sha256!==before.sha256)fail(404);
    }
    if(!res.destroyed){res.writeHead(200,{'Content-Type':webp?'image/webp':'image/png','Content-Length':png.length,'Content-Security-Policy':"default-src 'none'; sandbox"});res.end(png);}return;
   }else if(projection)value=await invoke('identities',{cycle:projection[1],mode:projection[2]});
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
   respond(status,{error:status===401?'identity_session_invalid':status===403?'identity_not_authorized':status===409?'identity_conflict_reload':status===404?'identity_unavailable':status===503?'identity_service_unavailable':'identity_request_invalid'});
  }finally{if(entered)active--;}
 };
}

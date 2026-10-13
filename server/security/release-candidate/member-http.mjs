import assert from 'node:assert/strict';
import {createMemberCaller} from './member-client.mjs';
import {memberLogins} from './member-boundary.mjs';
import {normalizeAvatar,UPLOAD_MAX_BYTES} from '../local-candidate/normalize-avatar.mjs';
import {sha256} from '../local-candidate/private-object-store.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,base='/__competition_local/api';
const fail=(status,message='identity_request_invalid')=>{throw Object.assign(Error(message),{status});};
async function bytes(req,max){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>max)fail(413);chunks.push(chunk);}return Buffer.concat(chunks);}
async function json(req,allowed){if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415);let value;try{value=JSON.parse((await bytes(req,256000)).toString());}catch(e){if(e.status)throw e;fail(400);}if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!allowed.includes(k)))fail(400);return value;}
export function createRestrictedMemberHTTP({identityPool,readPool,seriesId,issuer,jwks,origin,store}){
 const url=new URL(origin);assert.equal(url.origin,origin);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');
 const identity=identityPool?createMemberCaller({pool:identityPool,login:memberLogins.identity,seriesId,issuer,jwks}):null;
 const read=readPool?createMemberCaller({pool:readPool,login:memberLogins.read,seriesId,issuer,jwks}):null;
 let active=0;
 return async(req,res)=>{
  let entered=false;res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('X-Content-Type-Options','nosniff');
  const respond=(status,value)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}};
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==url.host||(req.headers.origin!==origin&&!(req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin')))fail(403);
   const path=new URL(req.url,origin);if(path.search)fail(400);if(active>=4)fail(429);active++;entered=true;
   const authorization=req.headers.authorization,call=(op,args)=>{if(!identity)fail(404);return identity(authorization,op,args);};
   const own=req.method==='GET'&&path.pathname.match(/^\/__competition_local\/api\/identity\/avatar\/image\/([0-9a-f-]{36})\.png$/i);
   const media=req.method==='GET'&&path.pathname.match(/^\/competition-identity-media\/([0-9a-f-]{36})\/(sender|receiver)\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.png$/i);
   const identities=req.method==='GET'&&path.pathname.match(/^\/__competition_local\/api\/competitions\/([0-9a-f-]{36})\/leaderboards\/(sender|receiver)\/identities$/i);
   const published=req.method==='GET'&&path.pathname.match(/^\/__competition_local\/api\/competitions(?:\/([0-9a-f-]{36})(?:\/leaderboards\/(sender|receiver))?)?$/i);
   let value;
   if(own||media){
    if(!store)fail(404);const op=own?'owner_avatar_object':'avatar_object',args=own?{asset:own[1]}:{cycle:media[1],mode:media[2],target:media[3],asset:media[4]};
    const before=await call(op,args);if(!before)fail(404);const png=await store.read(before.object_key),after=await call(op,args);
    if(!after||after.object_key!==before.object_key||after.sha256!==before.sha256||sha256(png)!==after.sha256)fail(404);
    if(!res.destroyed){res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length,'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"});res.end(png);}return;
   }else if(identities)value=await call('identities',{cycle:identities[1],mode:identities[2]});
   else if(published){if(!read)fail(404);value=await read(authorization,published[2]?'leaderboard':published[1]?'detail':'list',{...(published[1]?{cycle:published[1]}:{}),...(published[2]?{mode:published[2]}:{})});}
   else if(path.pathname===base+'/identity/profile'&&['GET','POST'].includes(req.method))value=await call(req.method==='GET'?'profile':'save_name',req.method==='GET'?{}:await json(req,['name']));
   else if(path.pathname===base+'/identity/privacy'&&['GET','POST'].includes(req.method))value=await call(req.method==='GET'?'visibility':'set_visibility',req.method==='GET'?{}:await json(req,['audience','display']));
   else if(path.pathname===base+'/identity/avatar'&&['GET','POST','DELETE'].includes(req.method)){
    if(!store)fail(404);if(req.method==='GET')value=await call('avatar');
    else{
     const key=req.headers['idempotency-key'],match=req.headers['if-match'];if(!uuid.test(key||'')||typeof match!=='string'||!match.startsWith('"')||!match.endsWith('"')||(match!=='"none"'&&!uuid.test(match.slice(1,-1))))fail(400);
     const expected=match==='"none"'?null:match.slice(1,-1);
     if(req.method==='DELETE')value=await call('delete_avatar',{key,expected});
     else{
      await call('avatar');const type=req.headers['content-type']?.split(';')[0];if(!['image/png','image/jpeg','image/webp'].includes(type))fail(415);if(Number(req.headers['content-length'])>UPLOAD_MAX_BYTES)fail(413);
      const input=await bytes(req,UPLOAD_MAX_BYTES),png=await normalizeAvatar(input,type),digest=sha256(png),pending=await call('begin_upload',{key,expected,inputSha:sha256(input),sha:digest});
      if(pending.complete)value=pending.receipt;else{await store.put(pending.object_key,png,digest);value=await call('finish_upload',{key,asset:pending.asset_id});}
     }
    }
   }else fail(404);
   respond(200,value);
  }catch(e){const status=e.status||(e.code==='28000'?401:e.code==='42501'?403:['40001','40P01','55P03'].includes(e.code)?409:e.code==='P0002'?404:['P0001','22007','22023','22P02','22003','23514'].includes(e.code)?400:503);respond(status,{error:status===401?'competition_session_invalid':status===403?'competition_not_authorized':status===409?'competition_conflict_reload':status===404?'competition_route_unavailable':status===503?'competition_service_unavailable':'identity_request_invalid'});}
  finally{if(entered)active--;}
 };
}

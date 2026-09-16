// Explicit public-video poster backfill. Prepare by default; --apply is required
// for Storage + thumbnail_url writes. Existing posters/private posts are skipped.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
import {fetchPublicPost,safeImageUrl} from '../server/socialPreview.mjs';import {imageInfo} from '../server/socialImage.mjs';
const args=process.argv.slice(2),ids=(args.find(x=>x.startsWith('--ids='))?.slice(6)||'').split(',');
if(!ids.length||ids.some(id=>!/^[1-9][0-9]{0,17}$/.test(id)))throw Error('Pass explicit --ids=60,66; never scans all posts');
const frameSecond=Number(args.find(x=>x.startsWith('--frame-second='))?.slice(15)||1);if(!Number.isFinite(frameSecond)||frameSecond<0||frameSecond>60)throw Error('Invalid frame second');
const apply=args.includes('--apply');const root=path.resolve('.vercel/external-sharing-reinvestigation/posters');fs.mkdirSync(root,{recursive:true});
const operatorKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(apply){
 let role;try{role=JSON.parse(Buffer.from(operatorKey?.split('.')[1]||'','base64url').toString()).role;}catch{/* Invalid local placeholder: refuse before uploading. */}
 if(role!=='service_role')throw Error('Apply requires a valid existing service-role operator credential; no secrets are written to files');
}
const binDir=path.resolve('.vercel/video-poster-tools/imageio_ffmpeg/binaries');const ffmpeg=process.env.FFMPEG_PATH||path.join(binDir,fs.readdirSync(binDir).find(x=>x.endsWith('.exe'))||'');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');const audit=[];
for(const id of ids){
 const resolved=await fetchPublicPost(id,process.env);if(!resolved||resolved.post.type!=='video'){audit.push({id,status:'skipped-not-public-video'});continue;}
 const post=resolved.post;if(post.thumbnail_url){audit.push({id,status:'skipped-existing-poster',thumbnail_url:post.thumbnail_url});continue;}
 const source=safeImageUrl(post.media_url,resolved.apiOrigin);if(!source)throw Error('Untrusted media source for '+id);
 const videoFile=path.join(root,id+'.mp4'),posterFile=path.join(root,id+'.jpg'),manifestFile=path.join(root,id+'.json');
 let manifest=fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile)):null;
 if(!manifest||(manifest.frameSecond||1)!==frameSecond||manifest.before.media_url!==source||!fs.existsSync(posterFile)||digest(fs.readFileSync(posterFile))!==manifest.posterSha256){
  const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('video/')||Number(response.headers.get('content-length'))>100*1024*1024)throw Error('Invalid source video '+id);
  const data=Buffer.from(await response.arrayBuffer());if(data.length>100*1024*1024)throw Error('Video too large');fs.writeFileSync(videoFile,data);
  execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y','-ss',String(frameSecond),'-i',videoFile,'-frames:v','1','-vf','scale=1200:630:force_original_aspect_ratio=decrease,pad=1200:630:(ow-iw)/2:(oh-ih)/2:color=0x111827','-q:v','3','-threads','1',posterFile],{timeout:60000,stdio:'pipe'});
  const poster=fs.readFileSync(posterFile),info=imageInfo(poster);if(info?.type!=='image/jpeg'||info.width!==1200||info.height!==630||poster.length>250*1024)throw Error('Invalid poster '+id);
  const hash=digest(poster),objectPath=`${post.user_id}/posters/${id}-${hash.slice(0,20)}.jpg`;
  manifest={id,frameSecond,preparedAt:new Date().toISOString(),before:{media_url:source,thumbnail_url:null,visibility:post.visibility,is_active:post.is_active,user_id:post.user_id},sourceSha256:digest(data),posterSha256:hash,bytes:poster.length,...info,objectPath,thumbnail_url:`${resolved.apiOrigin}/storage/v1/object/public/posts/${objectPath}`};fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2));
 }
 if(!apply){audit.push({id,status:'prepared',bytes:manifest.bytes,posterSha256:manifest.posterSha256});continue;}
 const key=operatorKey;
 // Re-read current visibility/source immediately before mutation, then conditional
 // PATCH protects against concurrent edits. Upload is immutable and retry-safe.
 const check=await fetchPublicPost(id,process.env);if(!check||check.post.media_url!==source||check.post.thumbnail_url)throw Error('Post changed; refusing overwrite '+id);
 const headers={apikey:key,Authorization:`Bearer ${key}`};
 const exists=await fetch(manifest.thumbnail_url,{method:'HEAD',redirect:'error'});
 if(!exists.ok){
  const upload=await fetch(`${resolved.apiOrigin}/storage/v1/object/posts/${manifest.objectPath}`,{method:'POST',headers:{...headers,'Content-Type':'image/jpeg','cache-control':'3600','x-upsert':'false'},body:fs.readFileSync(posterFile)});
  if(!upload.ok){const error=await upload.json().catch(()=>({}));throw Error('Poster upload failed '+id+' HTTP '+upload.status+' '+String(error.message||error.error||'').slice(0,200));}
 }else{
  const bytes=Buffer.from(await(await fetch(manifest.thumbnail_url)).arrayBuffer());if(digest(bytes)!==manifest.posterSha256)throw Error('Existing object differs; refusing overwrite');
 }
 const query=new URLSearchParams({id:'eq.'+id,media_url:'eq.'+source,thumbnail_url:'is.null',visibility:'eq.public',is_active:'eq.true'});
 const response=await fetch(`${resolved.apiOrigin}/rest/v1/posts?${query}`,{method:'PATCH',headers:{...headers,'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify({thumbnail_url:manifest.thumbnail_url})});
 if(!response.ok)throw Error('Conditional poster attachment failed '+id+' HTTP '+response.status);
 const rows=await response.json();if(rows.length!==1||rows[0].thumbnail_url!==manifest.thumbnail_url)throw Error('Post changed; uploaded asset retained for investigation, not attached '+id);
 manifest.appliedAt=new Date().toISOString();fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2));audit.push({id,status:'attached',thumbnail_url:manifest.thumbnail_url,bytes:manifest.bytes});
}
const output=path.join(root,(apply?'apply':'prepare')+'-'+Date.now()+'.json');fs.writeFileSync(output,JSON.stringify(audit,null,2));console.log(audit);

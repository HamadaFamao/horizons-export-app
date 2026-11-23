function we(e){let o=new URL(e,"https://getfamo.com"),r=/^\/(?:api\/competitions\/identity\/|competition-identity-media\/)/;if(!e.startsWith("/")||e.startsWith("//")||o.origin!=="https://getfamo.com"||o.hash)throw Error("Invalid route");let t=o.pathname;if(o.search){if([...o.searchParams.keys()].length!==1||!o.searchParams.has("_identity_path"))throw Error("Invalid route");let a=o.searchParams.get("_identity_path");if(t!=="/api/competition-identity"&&t!==a)throw Error("Invalid route");t=a}if(!r.test(t)||/[\\%?#]/.test(t))throw Error("Invalid route");return t}var G="wymywyrdahtahkfxxkkt";function W(e){if(typeof e!="string"||e.length>16e3||/[\r\n]/.test(e))return!1;if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(e))return!0;try{let o=e.split(".");if(o.length!==3)return!1;let r=JSON.parse(Buffer.from(o[1],"base64url"));return r.role==="anon"&&r.ref===G&&r.iss==="supabase"&&Number.isSafeInteger(r.exp)&&r.exp>Date.now()/1e3}catch{return!1}}import Xe from"node:assert/strict";function ge({publishableKey:e},o=fetch){return Xe.ok(W(e)),async(r,t,a)=>{let i=await o("https://wymywyrdahtahkfxxkkt.supabase.co/rest/v1/rpc/competition_public_read",{method:"POST",headers:{apikey:e,Authorization:r,"Content-Type":"application/json"},body:JSON.stringify({p_op:"leaderboard",p_input:{competitionId:t,mode:a}}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(1500)});if(!i.ok||i.redirected)return await i.body?.cancel(),null;let f=i.body?.getReader();if(!f)return null;let n=0,s=[];try{for(;;){let{done:l,value:c}=await f.read();if(l)break;if(n+=c.length,n>65536)throw Error("board_too_large");s.push(Buffer.from(c))}let u=JSON.parse(Buffer.concat(s).toString("utf8"));return u?.available===!0?u:null}finally{await f.cancel().catch(()=>{}),f.releaseLock()}}}import be from"sharp";var fe=2*1024*1024,ce=0,Y=[];async function Ee(e){if(ce<2){ce++;return}if(!e||Y.length>=4)throw j(503);await new Promise((o,r)=>{let t=()=>{clearTimeout(a),o()},a=setTimeout(()=>{let i=Y.indexOf(t);i>=0&&Y.splice(i,1),r(j(503))},3e3);Y.push(t)})}function xe(){let e=Y.shift();e?e():ce--}var j=e=>Object.assign(Error("identity_image_rejected"),{status:e}),Q=5*1024*1024;function Se(e,o){return ve(e,o,fe)}function Te(e,o){return ve(e,o,Q,!0)}async function ve(e,o,r,t=!1){if(!Buffer.isBuffer(e)||!e.length||e.length>r)throw j(413);if(!["image/png","image/jpeg","image/webp"].includes(o)||!(o==="image/png"?e.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):o==="image/jpeg"?e[0]===255&&e[1]===216&&e[2]===255:e.toString("ascii",0,4)==="RIFF"&&e.toString("ascii",8,12)==="WEBP"))throw j(415);await Ee(t);try{let i=be(e,{limitInputPixels:16777216,failOn:"warning",animated:!0}).timeout({seconds:5}),f=await i.metadata();if(!["png","jpeg","webp"].includes(f.format)||o!=="image/"+f.format||(f.pages||1)!==1)throw j(415);let n=t?128:256,s=t?{palette:!0,colours:64,compressionLevel:6,effort:1}:{palette:!0,colours:128,compressionLevel:9},u=await i.rotate().resize(n,n,{fit:"cover",withoutEnlargement:!0}).toColourspace("srgb").png(s).toBuffer();if(t&&u.length>16384&&(u=await i.resize(112,112,{fit:"cover",withoutEnlargement:!0}).png(s).toBuffer()),u.length>65536)throw j(413);return u}catch(i){throw i.status?i:j(415)}finally{xe()}}async function q(e,{podium:o=!1,preview:r=!1}={}){if(!Buffer.isBuffer(e)||e.length>65536||e.length<8||!e.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw j(415);await Ee(!0);try{let t=be(e,{limitInputPixels:65536,failOn:"warning",animated:!0}).timeout({seconds:3}),a=await t.metadata();if(a.format!=="png"||(a.pages||1)!==1)throw j(415);let i=await t.rotate().resize(r?48:o?96:128,r?48:o?96:128,{fit:"cover",withoutEnlargement:!0}).toColourspace("srgb").webp({quality:r?40:o?50:64,effort:1}).toBuffer();if(i.length>16384)throw j(413);return i}catch(t){throw t.status?t:j(415)}finally{xe()}}var Re="https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/profile-photos/";function Ze(e){if(typeof e!="string"||e.length>2048||!e.startsWith(Re)||/[\\%#\s]/.test(e))throw Error("profile_photo_source_invalid");let o=e.slice(Re.length);if(!/^[a-zA-Z0-9_/.~-]+[.](png|jpg|jpeg|webp)([?](t|v|cacheBuster)=[0-9]+)?$/.test(o)||/(^|\/)[.]{1,2}(\/|[?]|$)/.test(o))throw Error("profile_photo_source_invalid");let r=new URL(e);if(r.href!==e||r.username||r.password)throw Error("profile_photo_source_invalid");return e}function Oe(e=fetch){return Object.freeze({async read(o){let r=await e(Ze(o),{method:"GET",credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(1e4)});if(!r.ok||r.redirected)throw await r.body?.cancel(),Error("profile_photo_read_unavailable");let t=r.headers.get("content-length");if(t!==null&&(!/^\d+$/.test(t)||Number(t)>Q))throw await r.body?.cancel(),Error("profile_photo_size_invalid");let a=r.body?.getReader();if(!a)throw Error("profile_photo_read_unavailable");let i=0,f=!1,n=[];try{for(;;){let s=await a.read();if(s.done){f=!0;break}if(i+=s.value.length,i>Q)throw Error("profile_photo_size_invalid");n.push(s.value)}if(t!==null&&Number(t)!==i)throw Error("profile_photo_size_invalid");return await Te(Buffer.concat(n,i),r.headers.get("content-type")?.split(";")[0])}finally{f||await a.cancel().catch(()=>{}),a.releaseLock()}}})}import{AsyncLocalStorage as Qe}from"node:async_hooks";import{performance as $}from"node:perf_hooks";var Ie=new Qe,de=new Set(["rest_probe","rest_request","worker_auth","media_auth","rpc","member_auth","member_call","storage_read","storage_put","storage_remove","identity_http","cleanup_http"]),qe=e=>typeof e?.code=="string"&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:typeof e?.status=="number"?String(e.status):"unavailable";function ue(e,o=console.info){if(!e||!de.has(e.stage)||!Number.isFinite(e.elapsedMs))return;let r={event:"FAMO_IDENTITY_DIAGNOSTIC",stage:e.stage,outcome:e.outcome==="ok"?"ok":"failed",elapsedMs:Math.max(0,Math.round(e.elapsedMs))};if(e.code&&/^[A-Z0-9_]{1,24}$/.test(e.code)&&(r.code=e.code),Number.isInteger(e.status)&&e.status>=100&&e.status<=599&&(r.status=e.status),e.stage==="cleanup_http"&&e.cron===!0&&(r.cron=!0),e.stage==="cleanup_http"&&typeof e.schedule=="string"&&/^\d{1,2} \d{1,2} \* \* \*$/.test(e.schedule)&&(r.schedule=e.schedule),e.stage==="cleanup_http")for(let t of["claimed","removed","failed"])Number.isSafeInteger(e[t])&&e[t]>=0&&(r[t]=e[t]);if(e.stage==="identity_http"&&e.timings){r.timings={};for(let t of de){let a=e.timings[t];a&&Number.isSafeInteger(a.count)&&a.count>=0&&a.count<=500&&Number.isFinite(a.totalMs)&&Number.isFinite(a.maxMs)&&(r.timings[t]={count:a.count,totalMs:Math.max(0,Math.round(a.totalMs)),maxMs:Math.max(0,Math.round(a.maxMs))})}}o(JSON.stringify(r))}function O(e,o,r){return async(...t)=>{let a=$.now(),i=Ie.getStore();try{let f=await o(...t),n=$.now()-a;return n>=1500&&ue({stage:e,outcome:"ok",elapsedMs:n},r),f}catch(f){throw ue({stage:e,outcome:"failed",elapsedMs:$.now()-a,code:qe(f)},r),f}finally{if(i&&de.has(e)){let f=$.now()-a,n=i[e]||={count:0,totalMs:0,maxMs:0};n.count++,n.totalMs+=f,n.maxMs=Math.max(n.maxMs,f)}}}}function Ae(e,o){return async(r,t)=>{let a=$.now(),i=Object.create(null);t.once("finish",()=>ue({stage:"identity_http",outcome:t.statusCode<500?"ok":"failed",elapsedMs:$.now()-a,status:t.statusCode,timings:i},o)),await Ie.run(i,()=>e(r,t))}}var ee="https://"+G+".supabase.co/auth/v1",le=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,C=()=>Object.assign(Error("identity_worker_credential_unavailable"),{status:503});function X(e,o){try{if(!le.test(o)||typeof e!="string"||e.length>16e3||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(e))throw C();let[r,t]=e.split(".").slice(0,2).map(i=>JSON.parse(Buffer.from(i,"base64url"))),a=Math.floor(Date.now()/1e3);if(!["HS256","ES256","RS256"].includes(r.alg)||r.jku||r.x5u||t.iss!==ee||t.role!=="famo_media_worker"||t.sub!==o||!le.test(t.session_id)||t.aud!=="authenticated"||t.is_anonymous!==!1||!Number.isSafeInteger(t.iat)||!Number.isSafeInteger(t.exp)||t.iat>a+5||t.exp<=a+5||t.exp<=t.iat||t.exp-t.iat>3600)throw C();return t}catch{throw C()}}function pe({workerId:e,email:o,password:r,publishableKey:t},a=fetch){if(!le.test(e)||typeof o!="string"||!o.includes("@")||typeof r!="string"||r.length<32||!W(t))throw Error("identity_worker_configuration_invalid");let i=null,f=null,n=!1,s=!1,u=!1;async function l(){if(s||u)throw C();let d=!n;n=!0;try{let S=await a(ee+"/token?grant_type="+(d?"password":"refresh_token"),{method:"POST",headers:{apikey:t,"Content-Type":"application/json"},body:JSON.stringify(d?{email:o,password:r}:{refresh_token:i?.refresh}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15e3)});if(!S.ok||S.redirected)throw await S.body?.cancel(),C();let _=S.body?.getReader();if(!_)throw C();let v=0,m=!1,p=[];try{for(;;){let M=await _.read();if(M.done){m=!0;break}if(v+=M.value.length,v>65536)throw C();p.push(M.value)}}finally{m||await _.cancel().catch(()=>{}),_.releaseLock()}let E=JSON.parse(Buffer.concat(p,v)),A=X(E.access_token,e);if(typeof E.refresh_token!="string"||E.refresh_token.length<8||E.refresh_token.length>4096||E.user?.id!==e||E.user?.role!=="famo_media_worker"||s||!d&&A.session_id!==i.sessionId)throw C();return i={access:E.access_token,refresh:E.refresh_token,exp:A.exp,sessionId:A.session_id},i.access}catch{throw u=!0,i=null,C()}}function c({refresh:d=!1}={}){return s||u?Promise.reject(C()):f||(!d&&i&&i.exp>Math.floor(Date.now()/1e3)+45?Promise.resolve(i.access):(f=l().finally(()=>{f=null}),f))}return Object.freeze({getToken:c,close(){s=!0,i=null,r=""}})}import{createHash as et}from"node:crypto";var te="competition-private-avatars";var U=e=>et("sha256").update(e).digest("hex");var Pe="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",tt=new RegExp("^"+Pe+"/"+Pe+"\\.png$","i"),rt="https://"+G+".supabase.co/auth/v1",T=()=>Object.assign(Error("identity_storage_unavailable"),{status:503});function ot(e){try{if(typeof e!="string"||e.length>16e3||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(e))throw T();let[o,r]=e.split(".").slice(0,2).map(a=>JSON.parse(Buffer.from(a,"base64url"))),t=Math.floor(Date.now()/1e3);if(!["HS256","ES256","RS256"].includes(o.alg)||o.jku||o.x5u||r.role!=="famo_media_worker"||r.iss!==rt||r.session_id||!Number.isSafeInteger(r.iat)||!Number.isSafeInteger(r.exp)||r.iat>t||r.exp<=t+5||r.exp-r.iat>3600||r.exp<=r.iat)throw T();return e}catch{throw T()}}async function je(e,o){let r=e.headers.get("content-length");if(r!==null&&(!/^\d+$/.test(r)||Number(r)>o))throw await e.body?.cancel(),T();let t=e.body?.getReader();if(!t)throw T();let a=0,i=!1,f=[];try{for(;;){let{value:n,done:s}=await t.read();if(s){i=!0;break}if(a+=n.length,a>o)throw T();f.push(n)}if(r!==null&&Number(r)!==a)throw T();return Buffer.concat(f,a)}finally{i||await t.cancel().catch(()=>{}),t.releaseLock()}}function ke({getToken:e,publishableKey:o,nativeWorkerId:r},t=fetch){if(typeof e!="function"||!W(o))throw Error("identity_storage_configuration_invalid");let a=n=>{if(typeof n!="string"||!tt.test(n))throw Error("identity_object_key_invalid");return n};async function i(n,s={}){let u=await e(),l=r?(X(u,r),u):ot(u);try{return await t("https://"+G+".supabase.co/storage/v1"+n,{...s,headers:{...s.headers,apikey:o,Authorization:"Bearer "+l},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15e3)})}catch{throw T()}}async function f(n){let s=await i("/object/authenticated/"+te+"/"+a(n));if(!s.ok||s.redirected)throw await s.body?.cancel(),T();let u=await je(s,65536);if(u.length<8||!u.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw T();return u}return Object.freeze({read:f,async put(n,s,u){if(a(n),!Buffer.isBuffer(s)||s.length>65536||s.length<8||U(s)!==u)throw Error("identity_storage_input_invalid");let l=await i("/object/"+te+"/"+n,{method:"POST",headers:{"Content-Type":"image/png","x-upsert":"false","cache-control":"no-store"},body:s});if(l.ok)await l.body?.cancel();else{let c=await je(l,8192),d;try{d=JSON.parse(c)}catch{throw T()}if(l.status!==409&&String(d.statusCode)!=="409")throw T()}if(U(await f(n))!==u)throw T()},async remove(n){let s=await i("/object/"+te,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:[a(n)]})});if(await s.body?.cancel(),!s.ok||s.redirected)throw T()}})}import he from"node:assert/strict";var re="/api/competitions/identity",V="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",Ne=new RegExp("^"+V+"$","i"),Ce=new RegExp("^"+re+"/competitions/("+V+")/leaderboards/(sender|receiver)/identities$","i"),Je=new RegExp("^/competition-identity-media/("+V+")/(sender|receiver)/("+V+")/("+V+")\\.png$","i"),at=new RegExp("^"+re+"/avatar/image/("+V+")\\.png$","i"),h=e=>{throw Object.assign(Error("identity_request_invalid"),{status:e})};async function Be(e,o){let r=e.headers["content-length"];if(r!==void 0&&(!/^\d+$/.test(r)||Number(r)>o)&&h(413),e.body!==void 0)return Buffer.isBuffer(e.body)||h(400),e.body.length>o&&h(413),e.body;let t=0,a=[];for await(let i of e)t+=i.length,t>o&&h(413),a.push(i);return Buffer.concat(a)}async function it(e,o){e.headers["content-type"]?.split(";")[0]!=="application/json"&&h(415);let r;if(e.body!==void 0&&!Buffer.isBuffer(e.body)){let t;try{t=typeof e.body=="string"?e.body:JSON.stringify(e.body)}catch{h(400)}typeof t!="string"&&h(400),Buffer.byteLength(t)>4096&&h(413);try{r=JSON.parse(t)}catch{h(400)}}else try{r=JSON.parse((await Be(e,4096)).toString("utf8"))}catch(t){if(t.status)throw t;h(400)}return(!r||typeof r!="object"||Array.isArray(r)||Object.keys(r).some(t=>!o.includes(t)))&&h(400),r}var nt=e=>Buffer.isBuffer(e)&&e.length>=8&&e.length<=65536&&e.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));function Le({call:e,store:o,profileStore:r,readMedia:t,readPodium:a,origin:i,validateRequest:f}){he.equal(typeof e,"function"),he.equal(typeof f,"function"),he.equal(new URL(i).origin,i);let n=0,s=[],u=()=>{for(n--;n<4&&s.length;)s.shift().start()},l=async(c,d)=>{if(n<4){n++;return}(!c||s.length>=4)&&h(429),await new Promise((S,_)=>{let v=()=>{let A=s.indexOf(p);A>=0&&s.splice(A,1),clearTimeout(E),d.removeListener?.("close",m)},m=()=>{v(),_(Object.assign(Error("identity_disconnected"),{status:503}))},p={start:()=>{if(v(),d.destroyed){_(Object.assign(Error("identity_disconnected"),{status:503}));return}n++,S()}},E=setTimeout(()=>{v(),_(Object.assign(Error("identity_busy"),{status:503}))},4e3);s.push(p),d.once?.("close",m)})};return async(c,d)=>{let S=!1,_=null;d.setHeader("Cache-Control","private, no-store"),d.setHeader("Vary","Authorization, Origin, Accept"),d.setHeader("X-Content-Type-Options","nosniff");let v=(m,p)=>{d.destroyed||(d.writeHead(m,{"Content-Type":"application/json; charset=utf-8"}),d.end(JSON.stringify(p)))};try{f(c)||h(403),(typeof c.url!="string"||!c.url.startsWith("/")||c.url.startsWith("//")||/[\\%?#]/.test(c.url))&&h(400);let m=new URL(c.url,i);m.origin!==i&&h(400),await l(c.method==="GET"&&Ce.test(m.pathname),d),S=!0;let p=(g,x={})=>e(c.headers.authorization,g,x),E=c.method==="GET"&&m.pathname.match(Ce),A=c.method==="GET"&&m.pathname.match(Je),M=c.method==="GET"&&m.pathname.match(at),_e=async(g,x,J,B=!1,P=!1)=>{o||h(503);let k=async b=>{let F=b.kind==="profile";F&&(!r||g==="owner_avatar_object")&&h(404);let z=F?await r.read(b.reference):await o.read(b.object_key);if((!nt(z)||!F&&U(z)!==b.sha256)&&h(503),P){let[K,Ye]=await Promise.all([q(z,{preview:!0}),q(z,{podium:!0})]);return{preview:K,full:Ye}}return J?q(z,{podium:B}):z};if(t)return t(c.headers.authorization,g,x,k);let N=await p(g,x);N||h(404);let w=await k(N),y=await p(g,x);return(!y||["kind","asset_id","reference","object_key","sha256"].some(b=>y[b]!==N[b]))&&h(404),w},R;if(A||M){let g=!M&&c.headers.accept==="image/webp, image/png",x=M?"owner_avatar_object":"avatar_object",J=M?{asset:M[1]}:{cycle:A[1],mode:A[2],target:A[3],asset:A[4]},B=await _e(x,J,g);d.destroyed||(d.writeHead(200,{"Content-Type":g?"image/webp":"image/png","Content-Length":B.length,"Content-Security-Policy":"default-src 'none'; sandbox"}),d.end(B));return}else if(E){let g=c.headers.accept==="application/vnd.famo.identity-progressive+json",x=(g||c.headers.accept==="application/vnd.famo.identity-preview+json")&&typeof a=="function",J=x?Promise.resolve().then(()=>a(c.headers.authorization,E[1],E[2])).catch(()=>null):null,B=P=>{!_&&x&&P?.available===!0&&Array.isArray(P.identities)&&(_=(async()=>{let k=await J,N=new Set(k?.user_id===P.viewer_id&&Array.isArray(k.rows)?k.rows.filter(w=>/^[123]$/.test(String(w.rank))).slice(0,3).map(w=>w.user_id):[]);return P.identities.filter(w=>w.visible===!0&&N.has(w.user_id)&&typeof w.avatar_url=="string").slice(0,Math.min(3,Math.max(0,4-n))).flatMap(w=>{let y=w.avatar_url.match(Je);if(!y||y[1]!==E[1]||y[2]!==E[2]||y[3]!==w.user_id)return[];let b=w.avatar_url,F={cycle:y[1],mode:y[2],target:y[3],asset:y[4]};n++;let z=_e("avatar_object",F,!0,!0,g).then(K=>g?{src:b,data:K.full.toString("base64"),preview:K.preview.toString("base64")}:{src:b,data:K.toString("base64")},()=>({src:b,unavailable:!0})).finally(u);return[{src:b,viewer:P.viewer_id,result:z}]})})(),_.catch(()=>{}))};if(R=await e(c.headers.authorization,"identities",{cycle:E[1],mode:E[2]},{onAuthorizedRead:B}),x&&R?.available===!0&&Array.isArray(R.identities)){B(R);let P=await _,k=new Set(R.identities.filter(y=>y.visible===!0).map(y=>y.avatar_url)),N=P.filter(y=>y.viewer===R.viewer_id&&k.has(y.src));if(d.destroyed)return;d.writeHead(200,{"Content-Type":"application/x-ndjson","X-Accel-Buffering":"no"}),d.write(JSON.stringify({...R,avatar_previews:N.map(y=>y.src),...g?{preview_version:2}:{}})+`
`),d.flushHeaders?.();let w=[];await Promise.allSettled(N.map(async({result:y})=>{let b=await y;d.destroyed||(g&&b.preview?(d.write(JSON.stringify({src:b.src,data:b.preview})+`
`),w.push({src:b.src,data:b.data,upgrade:!0})):d.write(JSON.stringify(b)+`
`))}));for(let y of w)d.destroyed||d.write(JSON.stringify(y)+`
`);d.destroyed||d.end();return}}else if(m.pathname===re+"/privacy"&&["GET","POST"].includes(c.method))R=await p(c.method==="GET"?"visibility":"set_visibility",c.method==="GET"?{}:await it(c,["audience","display","alias_enabled","alias_name"]));else if(m.pathname===re+"/avatar"&&["GET","POST","DELETE"].includes(c.method))if(c.method==="GET")R=await p("avatar");else{let g=c.headers["idempotency-key"],x=c.headers["if-match"];(!Ne.test(g||"")||typeof x!="string"||!/^"(?:none|[0-9a-f-]{36})"$/i.test(x))&&h(400);let J=x==='"none"'?null:x.slice(1,-1);if(J!==null&&!Ne.test(J)&&h(400),c.method==="DELETE")R=await p("delete_avatar",{key:g,expected:J});else{o||h(503),await p("avatar");let B=c.headers["content-type"]?.split(";")[0];["image/png","image/jpeg","image/webp"].includes(B)||h(415);let P=await Be(c,fe),k=await Se(P,B),N=U(k),w=await p("begin_upload",{key:g,expected:J,inputSha:U(P),sha:N});w.complete?R=w.receipt:(await o.put(w.object_key,k,N),R=await p("finish_upload",{key:g,asset:w.asset_id}))}}else h(404);v(200,R)}catch(m){let p=m.status||(m.code==="28000"?401:m.code==="42501"?403:["40001","40P01","55P03"].includes(m.code)?409:m.code==="P0002"?404:["P0001","22007","22023","22P02","22003","23514"].includes(m.code)?400:503);if(d.headersSent){d.destroyed||d.end();return}v(p,{error:p===401?"identity_session_invalid":p===403?"identity_not_authorized":p===409?"identity_conflict_reload":p===404?"identity_unavailable":p===503?"identity_service_unavailable":"identity_request_invalid"})}finally{if(_)try{let m=await _;await Promise.allSettled(m.map(p=>p.result))}catch{}S&&u()}}}var st=new TextEncoder,H=new TextDecoder,Lt=2**32;function Me(e){if(Uint8Array.fromBase64)return Uint8Array.fromBase64(e);let o=atob(e),r=new Uint8Array(o.length);for(let t=0;t<o.length;t++)r[t]=o.charCodeAt(t);return r}function oe(e){if(Uint8Array.fromBase64)return Uint8Array.fromBase64(typeof e=="string"?e:H.decode(e),{alphabet:"base64url"});let o=e;o instanceof Uint8Array&&(o=H.decode(o)),o=o.replace(/-/g,"+").replace(/_/g,"/");try{return Me(o)}catch{throw new TypeError("The input to be decoded is not correctly encoded.")}}var ae=class extends Error{static code="ERR_JOSE_GENERIC";code="ERR_JOSE_GENERIC";constructor(o,r){super(o,r),this.name=this.constructor.name,Error.captureStackTrace?.(this,this.constructor)}};var L=class extends ae{static code="ERR_JWT_INVALID";code="ERR_JWT_INVALID"};var De=class extends ae{[Symbol.asyncIterator];static code="ERR_JWKS_MULTIPLE_MATCHING_KEYS";code="ERR_JWKS_MULTIPLE_MATCHING_KEYS";constructor(o="multiple matching keys found in the JSON Web Key Set",r){super(o,r)}};var ct=e=>typeof e=="object"&&e!==null;function ie(e){if(!ct(e)||Object.prototype.toString.call(e)!=="[object Object]")return!1;if(Object.getPrototypeOf(e)===null)return!0;let o=e;for(;Object.getPrototypeOf(o)!==null;)o=Object.getPrototypeOf(o);return Object.getPrototypeOf(e)===o}function me(e){let o;if(typeof e=="string"){let r=e.split(".");(r.length===3||r.length===5)&&([o]=r)}else if(typeof e=="object"&&e)if("protected"in e)o=e.protected;else throw new TypeError("Token does not contain a Protected Header");try{if(typeof o!="string"||!o)throw new Error;let r=JSON.parse(H.decode(oe(o)));if(!ie(r))throw new Error;return r}catch{throw new TypeError("Invalid Token or Protected Header formatting")}}function ne(e){if(typeof e!="string")throw new L("JWTs must use Compact JWS serialization, JWT must be a string");let{1:o,length:r}=e.split(".");if(r===5)throw new L("Only JWTs using Compact JWS serialization can be decoded");if(r!==3)throw new L("Invalid JWT");if(!o)throw new L("JWTs must contain a payload");let t;try{t=oe(o)}catch{throw new L("Failed to base64url decode the payload")}let a;try{a=JSON.parse(H.decode(t))}catch{throw new L("Failed to parse the decoded payload as JSON")}if(!ie(a))throw new L("Invalid JWT Claims Set");return a}var ze=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,Z=()=>Object.assign(new Error("competition_session_invalid"),{status:401}),se=()=>Object.assign(new Error("competition_auth_unavailable"),{status:503});function We(e,o){try{let r=me(e),t=ne(e),a=Math.floor(Date.now()/1e3);if(r.typ!=="JWT"||!["HS256","ES256","RS256"].includes(r.alg)||r.jku||r.x5u||t.iss!==o||!(t.aud==="authenticated"||Array.isArray(t.aud)&&t.aud.includes("authenticated"))||t.role!=="authenticated"||t.is_anonymous===!0||!ze.test(t.sub)||!ze.test(t.session_id)||!Number.isSafeInteger(t.iat)||!Number.isSafeInteger(t.exp)||t.iat>a||t.exp<=a||t.exp<=t.iat||t.nbf!==void 0&&(!Number.isSafeInteger(t.nbf)||t.nbf>a))throw Z();return t}catch{throw Z()}}function Ue({projectRef:e,publishableKey:o},r=fetch){if(!/^[a-z]{20}$/.test(e||""))throw Error("competition_auth_configuration_invalid");let t=typeof o=="string"&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(o);try{t||=ne(o).role==="anon"}catch{}if(!t)throw Error("competition_public_api_key_required");let a="https://"+e+".supabase.co/auth/v1",i=a+"/user";return async f=>{if(typeof f!="string"||f.length>16e3||!/^Bearer [A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$/.test(f))throw Z();let n=f.slice(7),s=We(n,a),u;try{u=await r(i,{method:"GET",headers:{apikey:o,Authorization:f},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5e3)})}catch{throw se()}if([401,403].includes(u.status))throw await u.body?.cancel(),Z();if(u.status!==200||u.redirected)throw await u.body?.cancel(),se();let l;try{let d=await u.text();if(d.length>256e3)throw se();l=JSON.parse(d)}catch{throw se()}let c=We(n,a);if(l?.id!==s.sub||l.is_anonymous===!0)throw Z();return Object.freeze({userId:c.sub,sessionId:c.session_id,expiresAt:c.exp})}}import I from"node:assert/strict";var He=ee.replace("/auth/v1","/rest/v1"),D=()=>Object.assign(Error("identity_service_unavailable"),{status:503});async function Ge(e){let o=e.body?.getReader();if(!o)throw D();let r=0,t=[];try{for(;;){let{value:a,done:i}=await o.read();if(i)break;if(r+=a.byteLength,r>262144)throw D();t.push(Buffer.from(a))}return JSON.parse(Buffer.concat(t).toString("utf8"))}catch{throw await o.cancel().catch(()=>{}),D()}}function $e({workerId:e,getToken:o,publishableKey:r},t=fetch){return I.equal(typeof o,"function"),I.ok(W(r)),async(a,i)=>{if(!["request","cleanup","public_alias_avatar"].includes(a))throw D();let f=JSON.stringify(i);if(!f||Buffer.byteLength(f)>16384)throw D();let n;try{let u=await o();X(u,e);let l={apikey:r,Authorization:"Bearer "+u},c=await t(He+"/http_request_queue?select=id&limit=0",{method:"GET",headers:{...l,"Accept-Profile":"net"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(1e4)}),d=await Ge(c);if(c.status!==406||c.redirected||d.code!=="PGRST106")throw D();n=await t(He+"/rpc/"+a,{method:"POST",headers:{...l,"Content-Type":"application/json","Accept-Profile":"famo_identity_api","Content-Profile":"famo_identity_api"},body:f,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15e3)})}catch{throw D()}let s=await Ge(n);if(n.redirected)throw D();if(!n.ok)throw n.status===409&&s?.code==="PT409"?Object.assign(Error("identity_conflict_reload"),{code:"40001"}):["28000","42501","22023","P0002","23505","40001"].includes(s?.code)?Object.assign(Error("identity_request_denied"),{code:s.code}):D();return s}}var ft=new Set(["identities","avatar_object","owner_avatar_object","visibility","avatar"]);function Ve({rpc:e,verify:o,seriesId:r}){return I.equal(typeof e,"function"),I.equal(typeof o,"function"),I.match(r,/^[0-9a-f-]{36}$/i),async(t,a,i={},f={})=>{let n=await o(t),s={p_actor:n.userId,p_session:n.sessionId,p_exp:new Date(n.expiresAt*1e3).toISOString(),p_series:r,p_op:a,p_input:i};if(ft.has(a)){let l=async()=>{let d=await Promise.allSettled([o(t),e("request",s)]);for(let S of d)if(S.status==="rejected")throw S.reason;return I.deepEqual(d[0].value,n),d[1].value},c=await l();return a==="identities"&&f.onAuthorizedRead?.(c),l()}return I.deepEqual(await o(t),n),await e("request",s)}}function Fe({rpc:e,verify:o,seriesId:r}){return I.equal(typeof e,"function"),I.equal(typeof o,"function"),I.match(r,/^[0-9a-f-]{36}$/i),async(t,a,i,f)=>{I.ok(["avatar_object","owner_avatar_object"].includes(a)),I.equal(typeof f,"function");let n=await o(t),s={p_actor:n.userId,p_session:n.sessionId,p_exp:new Date(n.expiresAt*1e3).toISOString(),p_series:r,p_op:a,p_input:i},u=async()=>{let _=await Promise.allSettled([o(t),e("request",s)]);for(let v of _)if(v.status==="rejected")throw v.reason;return I.deepEqual(_[0].value,n),_[1].value},l=()=>Object.assign(Error("identity_unavailable"),{status:404}),c=await u();if(!c)throw l();let d=await f(c),S=await u();if(!S||["kind","asset_id","reference","object_key","sha256"].some(_=>S[_]!==c[_]))throw l();return d}}var dt="wymywyrdahtahkfxxkkt";function ut({worker:e,mediaWorker:o,publishableKey:r}){let t=pe({...e,publishableKey:r});try{let a=pe({...o,publishableKey:r}),i=O("rest_probe",fetch),f=O("rest_request",fetch),n=$e({workerId:e.workerId,getToken:O("worker_auth",t.getToken),publishableKey:r},(c,d)=>(c.includes("/http_request_queue?")?i:f)(c,d)),s=ke({getToken:O("media_auth",a.getToken),publishableKey:r,nativeWorkerId:o.workerId}),u=O("rpc",n),l=Object.freeze({read:O("storage_read",s.read),put:O("storage_put",s.put),remove:O("storage_remove",s.remove)});return{rpc:u,store:l,close:()=>{t.close(),a.close()}}}catch(a){throw t.close(),a}}
// Approved metadata-first identity service; original image helpers and queues are shared.
var __FAMO_UNIFIED_SERVICE__ = ((__FAMO_DEPLOYED__) => {
var __FAMO_APPROVED__ = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // output/identity-unified-release/service/integration-entry.mjs
  var integration_entry_exports = {};
  __export(integration_entry_exports, {
    createMetadataFirstService: () => createMetadataFirstService
  });

  // deployed:assert
  var assert_default = __FAMO_DEPLOYED__.assert;

  // deployed:normalizer
  var normalizeAvatar = __FAMO_DEPLOYED__.normalizeAvatar;
  var UPLOAD_MAX_BYTES = __FAMO_DEPLOYED__.UPLOAD_MAX_BYTES;
  var compactDeliveryWebP = __FAMO_DEPLOYED__.compactDeliveryWebP;

  // deployed:sha
  var sha256 = __FAMO_DEPLOYED__.sha256;

  // output/identity-unified-local/service/metadata-first-transport.mjs
  var base = "/api/competitions/identity";
  var U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  var uuid = new RegExp("^" + U + "$", "i");
  var identities = new RegExp("^" + base + "/competitions/(" + U + ")/leaderboards/(sender|receiver)/identities$", "i");
  var media = new RegExp("^/competition-identity-media/(" + U + ")/(sender|receiver)/(" + U + ")/(" + U + ")\\.png$", "i");
  var ownMedia = new RegExp("^" + base + "/avatar/image/(" + U + ")\\.png$", "i");
  var aliasMedia = new RegExp("^" + base + "/alias-avatar/(" + U + ")\\.png$", "i");
  var fail = (status) => {
    throw Object.assign(Error("identity_request_invalid"), { status });
  };
  async function bytes(req, max) {
    const length = req.headers["content-length"];
    if (length !== void 0 && (!/^\d+$/.test(length) || Number(length) > max))
      fail(413);
    if (req.body !== void 0) {
      if (!Buffer.isBuffer(req.body))
        fail(400);
      if (req.body.length > max)
        fail(413);
      return req.body;
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > max)
        fail(413);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  async function json(req, allowed) {
    if (req.headers["content-type"]?.split(";")[0] !== "application/json")
      fail(415);
    let value;
    if (req.body !== void 0 && !Buffer.isBuffer(req.body)) {
      let raw;
      try {
        raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      } catch {
        fail(400);
      }
      if (typeof raw !== "string")
        fail(400);
      if (Buffer.byteLength(raw) > 4096)
        fail(413);
      try {
        value = JSON.parse(raw);
      } catch {
        fail(400);
      }
    } else {
      try {
        value = JSON.parse((await bytes(req, 4096)).toString("utf8"));
      } catch (e) {
        if (e.status)
          throw e;
        fail(400);
      }
    }
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((k) => !allowed.includes(k)))
      fail(400);
    return value;
  }
  var isPNG = (b) => Buffer.isBuffer(b) && b.length >= 8 && b.length <= 65536 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  function createMetadataFirstIdentityTransport({ rpc, call, store, profileStore, readMedia, readPodium, readMetadataFirst, renderDelivery = compactDeliveryWebP, origin, validateRequest, bundleImageBudgetMs = 2e3, bundleImageHardBudgetMs = 6e3 }) {
    assert_default.equal(typeof call, "function");
    assert_default.equal(typeof validateRequest, "function");
    assert_default.equal(new URL(origin).origin, origin);
    let active = 0, imageJobsActive = 0;
    const MAX_ACTIVE_REQUESTS = 16, MAX_IMAGE_JOBS = 4;
    const metadataQueue = [];
    const release = () => {
      active--;
      while (active < MAX_ACTIVE_REQUESTS && metadataQueue.length)
        metadataQueue.shift().start();
    };
    const enter = async (queueable, res) => {
      if (active < MAX_ACTIVE_REQUESTS) {
        active++;
        return;
      }
      if (!queueable || metadataQueue.length >= MAX_ACTIVE_REQUESTS)
        fail(429);
      await new Promise((resolve, reject) => {
        const remove = () => {
          const i = metadataQueue.indexOf(waiter);
          if (i >= 0)
            metadataQueue.splice(i, 1);
          clearTimeout(timer);
          res.removeListener?.("close", closed);
        };
        const closed = () => {
          remove();
          reject(Object.assign(Error("identity_disconnected"), { status: 503 }));
        };
        const waiter = { start: () => {
          remove();
          if (res.destroyed) {
            reject(Object.assign(Error("identity_disconnected"), { status: 503 }));
            return;
          }
          active++;
          resolve();
        } };
        const timer = setTimeout(() => {
          remove();
          reject(Object.assign(Error("identity_busy"), { status: 503 }));
        }, 4e3);
        metadataQueue.push(waiter);
        res.once?.("close", closed);
      });
    };
    return async (req, res) => {
      let entered = false, preparation = null;
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Authorization, Origin, Accept");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const respond = (status, value) => {
        if (!res.destroyed) {
          res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify(value));
        }
      };
      try {
        if (!validateRequest(req))
          fail(403);
        if (typeof req.url !== "string" || !req.url.startsWith("/") || req.url.startsWith("//") || /[\\%?#]/.test(req.url))
          fail(400);
        const path = new URL(req.url, origin);
        if (path.origin !== origin)
          fail(400);
        await enter(req.method === "GET", res);
        entered = true;
        const invoke = (op, input = {}) => call(req.headers.authorization, op, input);
        const projection = req.method === "GET" && path.pathname.match(identities), avatar = req.method === "GET" && path.pathname.match(media), own = req.method === "GET" && path.pathname.match(ownMedia), aliasOwn = req.method === "GET" && path.pathname.match(aliasMedia);
        if (aliasOwn) {
          if (!store || typeof rpc !== "function")
            fail(503);
          const entry = await rpc("public_alias_avatar", { p_asset: aliasOwn[1] });
          if (!entry || typeof entry.object_key !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256 || ""))
            fail(404);
          const png = await store.read(entry.object_key);
          if (!isPNG(png) || sha256(png) !== entry.sha256)
            fail(503);
          const webp = req.headers.accept === "image/webp, image/png";
          const body = webp ? await renderDelivery(png, { podium: true }) : png;
          if (!res.destroyed) {
            res.writeHead(200, { "Content-Type": webp ? "image/webp" : "image/png", "Content-Length": body.length, "Content-Security-Policy": "default-src 'none'; sandbox" });
            res.end(body);
          }
          return;
        }
        const readImage = async (op, args, webp, podium = false, progressive = false) => {
          if (!store)
            fail(503);
          const read = async (before2) => {
            const profile = before2.kind === "profile";
            if (profile && (!profileStore || op === "owner_avatar_object"))
              fail(404);
            const png2 = profile ? await profileStore.read(before2.reference) : await store.read(before2.object_key);
            if (!isPNG(png2) || !profile && sha256(png2) !== before2.sha256)
              fail(503);
            if (progressive) {
              const [preview, full] = await Promise.all([renderDelivery(png2, { preview: true }), renderDelivery(png2, { podium: true })]);
              return { preview, full };
            }
            return webp ? renderDelivery(png2, { podium }) : png2;
          };
          if (readMedia)
            return readMedia(req.headers.authorization, op, args, read);
          const before = await invoke(op, args);
          if (!before)
            fail(404);
          const png = await read(before);
          const after = await invoke(op, args);
          if (!after || ["kind", "asset_id", "reference", "object_key", "sha256"].some((k) => after[k] !== before[k]))
            fail(404);
          return png;
        };
        let value;
        if (avatar || own) {
          const webp = !own && req.headers.accept === "image/webp, image/png";
          const op = own ? "owner_avatar_object" : "avatar_object", args = own ? { asset: own[1] } : { cycle: avatar[1], mode: avatar[2], target: avatar[3], asset: avatar[4] };
          const png = await readImage(op, args, webp);
          if (!res.destroyed) {
            res.writeHead(200, { "Content-Type": webp ? "image/webp" : "image/png", "Content-Length": png.length, "Content-Security-Policy": "default-src 'none'; sandbox" });
            res.end(png);
          }
          return;
        } else if (projection) {
          if (readMetadataFirst && req.headers.accept === "application/vnd.famo.identity-progressive+json") {
            const abort = new AbortController();
            const disconnected = () => abort.abort(new DOMException("Disconnected", "AbortError"));
            res.once?.("close", disconnected);
            const deadline = setTimeout(disconnected, 8e3);
            try {
              let emitted = false, total = 0;
              const expected = /* @__PURE__ */ new Set();
              const onMetadata = (metadata) => {
                abort.signal.throwIfAborted();
                if (res.destroyed)
                  return;
                if (emitted || metadata?.available !== true || !uuid.test(metadata.viewer_id) || !Array.isArray(metadata.identities) || metadata.identities.length > 201 || !Array.isArray(metadata.avatar_previews) || metadata.avatar_previews.length > 3)
                  fail(503);
                const rows = metadata.identities.map((row) => {
                  if (!uuid.test(row.user_id) || row.visible !== true || typeof row.display_name !== "string" || [...row.display_name].length > 160)
                    fail(503);
                  const avatar2 = row.avatar_url ?? null;
                  if (avatar2 !== null) {
                    const m = typeof avatar2 === "string" && avatar2.match(media);
                    if (!m || m[1] !== projection[1] || m[2] !== projection[2] || m[3] !== row.user_id)
                      fail(503);
                  }
                  return { user_id: row.user_id, visible: true, display_name: row.display_name, avatar_url: avatar2, profile_hidden: row.profile_hidden === true };
                });
                if (new Set(rows.map((r) => r.user_id)).size !== rows.length)
                  fail(503);
                for (const src of metadata.avatar_previews) {
                  if (typeof src !== "string" || expected.has(src) || !rows.some((r) => r.avatar_url === src))
                    fail(503);
                  expected.add(src);
                }
                const line = JSON.stringify({ available: true, viewer_id: metadata.viewer_id, identities: rows, avatar_previews: [...expected], preview_version: 2 }) + "\n";
                const maximumFrames = [...expected].reduce((sum, src) => sum + 2 * (Buffer.byteLength(JSON.stringify({ src, data: "", upgrade: true })) + 21848 + 1), 0);
                total = Buffer.byteLength(line);
                if (total + maximumFrames > 262144)
                  fail(503);
                res.writeHead(200, { "Content-Type": "application/x-ndjson", "X-Accel-Buffering": "no" });
                res.write(line);
                res.flushHeaders?.();
                emitted = true;
              };
              const result = await readMetadataFirst(req.headers.authorization, { cycle: projection[1], mode: projection[2] }, async (descriptors) => {
                const ready = [], timers = /* @__PURE__ */ new Set();
                let accepting = true, allFinished = false, firstSuccess;
                const began = performance.now(), firstReady = new Promise((resolve) => firstSuccess = resolve);
                const delay = (ms) => new Promise((resolve) => {
                  const timer = setTimeout(() => {
                    timers.delete(timer);
                    resolve();
                  }, Math.max(0, ms));
                  timers.add(timer);
                });
                let cancelled;
                const cancellation = new Promise((resolve) => cancelled = resolve);
                abort.signal.addEventListener("abort", cancelled, { once: true });
                if (abort.signal.aborted)
                  cancelled();
                const jobs = descriptors.slice(0, Math.max(0, MAX_IMAGE_JOBS - imageJobsActive)).map(async (item) => {
                  imageJobsActive++;
                  try {
                    abort.signal.throwIfAborted();
                    const before = item.source, profile = before.kind === "profile";
                    const png = profile ? await profileStore.read(before.reference, { signal: abort.signal }) : await store.read(before.object_key, { signal: abort.signal });
                    if (!isPNG(png) || !profile && sha256(png) !== before.sha256)
                      fail(503);
                    const preview = await renderDelivery(png, { preview: true });
                    const full = await renderDelivery(png, { podium: true });
                    abort.signal.throwIfAborted();
                    if (accepting) {
                      ready.push({ ...item, preview, full });
                      firstSuccess();
                    }
                  } catch {
                  } finally {
                    imageJobsActive--;
                  }
                });
                const allJobs = Promise.allSettled(jobs).then(() => {
                  allFinished = true;
                });
                try {
                  await Promise.race([allJobs, delay(bundleImageBudgetMs), cancellation]);
                  if (!abort.signal.aborted && !allFinished && ready.length === 0)
                    await Promise.race([allJobs, delay(bundleImageHardBudgetMs - (performance.now() - began)), firstReady.then(() => delay(100)), cancellation]);
                  abort.signal.throwIfAborted();
                } finally {
                  for (const timer of timers)
                    clearTimeout(timer);
                  abort.signal.removeEventListener("abort", cancelled);
                  accepting = false;
                }
                return ready;
              }, { signal: abort.signal, onMetadata });
              abort.signal.throwIfAborted();
              if (res.destroyed)
                return;
              const frames = result?.frames;
              if (!emitted || !Array.isArray(frames) || frames.length > 3)
                fail(503);
              const actual = /* @__PURE__ */ new Set();
              for (const f of frames) {
                if (!expected.has(f.src) || actual.has(f.src))
                  fail(503);
                actual.add(f.src);
                for (const bytes2 of [f.preview, f.full])
                  if (!Buffer.isBuffer(bytes2) || bytes2.length < 12 || bytes2.length > 16384 || bytes2.toString("ascii", 0, 4) !== "RIFF" || bytes2.toString("ascii", 8, 12) !== "WEBP")
                    fail(503);
              }
              const lines = [
                ...[...expected].map((src) => {
                  const f = frames.find((item) => item.src === src);
                  return JSON.stringify(f ? { src, data: f.preview.toString("base64") } : { src, unavailable: true }) + "\n";
                }),
                ...frames.map((f) => JSON.stringify({ src: f.src, data: f.full.toString("base64"), upgrade: true }) + "\n")
              ];
              if (total + lines.reduce((n, line) => n + Buffer.byteLength(line), 0) > 262144)
                fail(503);
              for (const line of lines) {
                if (res.destroyed)
                  return;
                res.write(line);
              }
              res.flushHeaders?.();
              if (!res.destroyed)
                res.end();
              return;
            } finally {
              clearTimeout(deadline);
              res.removeListener?.("close", disconnected);
            }
          }
          const progressive = req.headers.accept === "application/vnd.famo.identity-progressive+json";
          const bundle = (progressive || req.headers.accept === "application/vnd.famo.identity-preview+json") && typeof readPodium === "function";
          const podium = bundle ? Promise.resolve().then(() => readPodium(req.headers.authorization, projection[1], projection[2])).catch(() => null) : null;
          const prepare = (draft) => {
            if (!preparation && bundle && draft?.available === true && Array.isArray(draft.identities)) {
              preparation = (async () => {
                const board = await podium;
                const ids = new Set(board?.user_id === draft.viewer_id && Array.isArray(board.rows) ? board.rows.filter((r) => /^[123]$/.test(String(r.rank))).slice(0, 3).map((r) => r.user_id) : []);
                return draft.identities.filter((r) => r.visible === true && ids.has(r.user_id) && typeof r.avatar_url === "string").slice(0, Math.min(3, Math.max(0, MAX_IMAGE_JOBS - imageJobsActive))).flatMap((row) => {
                  const m = row.avatar_url.match(media);
                  if (!m || m[1] !== projection[1] || m[2] !== projection[2] || m[3] !== row.user_id)
                    return [];
                  const src = row.avatar_url, args = { cycle: m[1], mode: m[2], target: m[3], asset: m[4] };
                  imageJobsActive++;
                  const result = readImage("avatar_object", args, true, true, progressive).then((bytes2) => progressive ? { src, data: bytes2.full.toString("base64"), preview: bytes2.preview.toString("base64") } : { src, data: bytes2.toString("base64") }, () => ({ src, unavailable: true })).finally(() => {
                    imageJobsActive--;
                  });
                  return [{ src, viewer: draft.viewer_id, result }];
                });
              })();
              preparation.catch(() => {
              });
            }
          };
          value = await call(req.headers.authorization, "identities", { cycle: projection[1], mode: projection[2] }, { onAuthorizedRead: prepare });
          if (bundle && value?.available === true && Array.isArray(value.identities)) {
            prepare(value);
            const prepared = await preparation;
            const visible = new Set(value.identities.filter((r) => r.visible === true).map((r) => r.avatar_url));
            const selected = prepared.filter((r) => r.viewer === value.viewer_id && visible.has(r.src));
            if (res.destroyed)
              return;
            res.writeHead(200, { "Content-Type": "application/x-ndjson", "X-Accel-Buffering": "no" });
            res.write(JSON.stringify({ ...value, avatar_previews: selected.map((r) => r.src), ...progressive ? { preview_version: 2 } : {} }) + "\n");
            res.flushHeaders?.();
            const upgrades = [];
            await Promise.allSettled(selected.map(async ({ result }) => {
              const frame = await result;
              if (!res.destroyed) {
                if (progressive && frame.preview) {
                  res.write(JSON.stringify({ src: frame.src, data: frame.preview }) + "\n");
                  upgrades.push({ src: frame.src, data: frame.data, upgrade: true });
                } else
                  res.write(JSON.stringify(frame) + "\n");
              }
            }));
            for (const frame of upgrades)
              if (!res.destroyed)
                res.write(JSON.stringify(frame) + "\n");
            if (!res.destroyed)
              res.end();
            return;
          }
        } else if (path.pathname === base + "/privacy" && ["GET", "POST"].includes(req.method))
          value = await invoke(req.method === "GET" ? "visibility" : "set_visibility", req.method === "GET" ? {} : await json(req, ["audience", "display", "alias_enabled", "alias_name"]));
        else if (path.pathname === base + "/avatar" && ["GET", "POST", "DELETE"].includes(req.method)) {
          if (req.method === "GET")
            value = await invoke("avatar");
          else {
            const key = req.headers["idempotency-key"], match = req.headers["if-match"];
            if (!uuid.test(key || "") || typeof match !== "string" || !/^"(?:none|[0-9a-f-]{36})"$/i.test(match))
              fail(400);
            const expected = match === '"none"' ? null : match.slice(1, -1);
            if (expected !== null && !uuid.test(expected))
              fail(400);
            if (req.method === "DELETE")
              value = await invoke("delete_avatar", { key, expected });
            else {
              if (!store)
                fail(503);
              await invoke("avatar");
              const type = req.headers["content-type"]?.split(";")[0];
              if (!["image/png", "image/jpeg", "image/webp"].includes(type))
                fail(415);
              const input = await bytes(req, UPLOAD_MAX_BYTES), png = await normalizeAvatar(input, type), digest = sha256(png);
              const pending = await invoke("begin_upload", { key, expected, inputSha: sha256(input), sha: digest });
              if (pending.complete)
                value = pending.receipt;
              else {
                await store.put(pending.object_key, png, digest);
                value = await invoke("finish_upload", { key, asset: pending.asset_id });
              }
            }
          }
        } else
          fail(404);
        respond(200, value);
      } catch (e) {
        const status = e.status || (e.code === "28000" ? 401 : e.code === "42501" ? 403 : ["40001", "40P01", "55P03"].includes(e.code) ? 409 : e.code === "P0002" ? 404 : ["P0001", "22007", "22023", "22P02", "22003", "23514"].includes(e.code) ? 400 : 503);
        if (res.headersSent) {
          if (!res.destroyed)
            res.end();
          return;
        }
        respond(status, { error: status === 401 ? "identity_session_invalid" : status === 403 ? "identity_not_authorized" : status === 409 ? "identity_conflict_reload" : status === 404 ? "identity_unavailable" : status === 503 ? "identity_service_unavailable" : "identity_request_invalid" });
      } finally {
        if (preparation)
          try {
            const jobs = await preparation;
            await Promise.allSettled(jobs.map((j) => j.result));
          } catch {
          }
        if (entered)
          release();
      }
    };
  }

  // output/identity-unified-local/service/metadata-first-reader.mjs
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var denied = () => Object.assign(Error("identity_bundle_unavailable"), { status: 503 });
  var sourceKeys = ["kind", "asset_id", "reference", "object_key", "sha256"];
  var equalSource = (a, b) => a && b && sourceKeys.every((k) => a[k] === b[k]);
  var exactKeys = (v, keys) => v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  var image = (b) => Buffer.isBuffer(b) && b.length >= 12 && b.length <= 16384 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
  function check(value, principal, context) {
    if (value?.available !== true || value.viewer_id !== principal.userId || !exactKeys(value.context, Object.keys(context)) || Object.keys(context).some((k) => value.context[k] !== context[k]) || !Array.isArray(value.identities) || value.identities.length > 201 || !Array.isArray(value.media) || value.media.length > 3 || Buffer.byteLength(JSON.stringify(value)) > 262144)
      throw denied();
    const prefix = "/competition-identity-media/" + context.competition_id + "/" + context.mode + "/";
    const seen = /* @__PURE__ */ new Set();
    for (const row of value.identities) {
      if (!UUID.test(row.user_id) || seen.has(row.user_id) || row.visible !== true || typeof row.display_name !== "string" || !row.display_name.trim() || [...row.display_name].length > 160)
        throw denied();
      if (row.avatar_url !== null && row.avatar_url !== void 0) {
        const asset = row.avatar_url?.slice?.(-40, -4);
        if (!UUID.test(asset) || row.avatar_url !== prefix + row.user_id + "/" + asset + ".png")
          throw denied();
      }
      seen.add(row.user_id);
    }
    const mediaSeen = /* @__PURE__ */ new Set(), ranks = /* @__PURE__ */ new Set();
    for (const item of value.media) {
      const s = item.source, row = value.identities.find((r) => r.user_id === item.user_id);
      if (!row || mediaSeen.has(item.user_id) || ranks.has(item.rank) || ![1, 2, 3].includes(item.rank) || !s || !UUID.test(s.asset_id) || item.avatar_url !== row.avatar_url || item.avatar_url !== prefix + item.user_id + "/" + s.asset_id + ".png")
        throw denied();
      if (s.kind === "profile") {
        if (!exactKeys(s, ["kind", "asset_id", "reference"]) || typeof s.reference !== "string" || s.reference.length < 1 || s.reference.length > 2048)
          throw denied();
      } else if (s.kind === "private") {
        if (!exactKeys(s, ["kind", "asset_id", "object_key", "sha256"]) || typeof s.object_key !== "string" || s.object_key.length < 1 || s.object_key.length > 200 || !/^[0-9a-f]{64}$/.test(s.sha256))
          throw denied();
      } else
        throw denied();
      mediaSeen.add(item.user_id);
      ranks.add(item.rank);
    }
    return value;
  }
  function createMetadataFirstIdentityReader({ rpc, verify, seriesId }) {
    assert_default.equal(typeof rpc, "function");
    assert_default.equal(typeof verify, "function");
    assert_default.match(seriesId, UUID);
    return async (authorization, { cycle, mode }, prepare, { signal, onMetadata } = {}) => {
      if (!UUID.test(cycle) || !["sender", "receiver"].includes(mode) || typeof prepare !== "function" || typeof onMetadata !== "function")
        throw denied();
      signal?.throwIfAborted();
      const principal = structuredClone(await verify(authorization));
      if (!principal || !UUID.test(principal.userId) || !UUID.test(principal.sessionId) || !Number.isFinite(principal.expiresAt))
        throw denied();
      const context = { version: "unified-v1", series_id: seriesId, competition_id: cycle, mode };
      const args = { p_actor: principal.userId, p_session: principal.sessionId, p_exp: new Date(principal.expiresAt * 1e3).toISOString(), p_series: seriesId };
      let securityFailure = null, stopped = false;
      const active = () => {
        signal?.throwIfAborted();
        if (stopped)
          throw denied();
        if (securityFailure)
          throw securityFailure;
      };
      const fence = async (op, input) => {
        active();
        try {
          const result = await Promise.allSettled([verify(authorization), rpc("request", { ...args, p_op: op, p_input: structuredClone(input) })]);
          for (const r of result)
            if (r.status === "rejected")
              throw r.reason;
          active();
          assert_default.deepEqual(result[0].value, principal);
          return structuredClone(check(result[1].value, principal, context));
        } catch (error) {
          securityFailure ??= error;
          throw error;
        }
      };
      const before = await fence("bundle", { cycle, mode });
      const projection = { context: before.context, viewer_id: before.viewer_id, media: before.media };
      const preparation = Promise.resolve().then(() => {
        active();
        return prepare(structuredClone(before.media));
      }).then((value) => ({ value }), (error) => ({ error }));
      let metadataSnapshot = null, pending = [];
      const metadataTask = (async () => {
        const after = await fence("bundle_finish", { cycle, mode, projection });
        active();
        pending = before.media.filter((initial) => {
          const approved = after.media.find((m) => m.user_id === initial.user_id && m.avatar_url === initial.avatar_url);
          return approved && equalSource(initial.source, approved.source) && after.identities.some((r) => r.user_id === initial.user_id && r.avatar_url === initial.avatar_url);
        }).map((m) => m.avatar_url);
        metadataSnapshot = after;
        const metadata = {
          available: true,
          viewer_id: after.viewer_id,
          identities: after.identities.map((r) => ({ user_id: r.user_id, visible: true, display_name: r.display_name, avatar_url: r.avatar_url ?? null, profile_hidden: r.profile_hidden === true })),
          avatar_previews: [...pending],
          preview_version: 2
        };
        await onMetadata(metadata);
        active();
        return after;
      })();
      const imagesTask = (async () => {
        const prepared = await preparation;
        active();
        if (prepared.error)
          return { frames: [] };
        if (!Array.isArray(prepared.value) || prepared.value.length > 3)
          throw denied();
        const after = await fence("bundle_finish", { cycle, mode, projection });
        return { prepared: prepared.value, after };
      })();
      imagesTask.catch(() => {
      });
      try {
        await metadataTask;
        const result = await imagesTask;
        active();
        if (!result.prepared)
          return { frames: [] };
        const frames = [];
        for (const item of result.prepared) {
          const initial = before.media.find((r) => r.user_id === item?.user_id && r.avatar_url === item?.avatar_url);
          const metadata = metadataSnapshot.media.find((r) => r.user_id === item?.user_id && r.avatar_url === item?.avatar_url);
          const final = result.after.media.find((r) => r.user_id === item?.user_id && r.avatar_url === item?.avatar_url);
          const finalRow = result.after.identities.find((r) => r.user_id === item?.user_id && r.avatar_url === item?.avatar_url);
          if (!initial || !metadata || !final || !finalRow || !pending.includes(item.avatar_url) || !equalSource(initial.source, item.source) || !equalSource(initial.source, metadata.source) || !equalSource(initial.source, final.source))
            continue;
          if (!image(item.preview) || !image(item.full) || frames.some((r) => r.src === item.avatar_url))
            throw denied();
          frames.push({ src: item.avatar_url, preview: item.preview, full: item.full });
        }
        active();
        return { frames };
      } finally {
        stopped = true;
        await imagesTask.catch(() => {
        });
      }
    };
  }

  // output/identity-unified-local/service/wire-metadata-first.mjs
  function createMetadataFirstService({ rpc, verify, seriesId, ...existingDependencies }) {
    return createMetadataFirstIdentityTransport({
      ...existingDependencies,
      rpc,
      readMetadataFirst: createMetadataFirstIdentityReader({ rpc, verify, seriesId })
    });
  }
  return __toCommonJS(integration_entry_exports);
})();

return __FAMO_APPROVED__;
})(Object.freeze({assert:Xe,normalizeAvatar:Se,UPLOAD_MAX_BYTES:fe,compactDeliveryWebP:q,sha256:U}));
function Ke({identityWorker:e,mediaWorker:o,publishableKey:r,seriesId:t}){let a=ut({worker:e,mediaWorker:o,publishableKey:r}),i=O("member_auth",Ue({projectRef:dt,publishableKey:r})),f=O("member_call",Ve({rpc:a.rpc,verify:i,seriesId:t})),n=O("member_call",Fe({rpc:a.rpc,verify:i,seriesId:t})),s=__FAMO_UNIFIED_SERVICE__.createMetadataFirstService({rpc:a.rpc,verify:i,seriesId:t,call:f,readMedia:n,readPodium:ge({publishableKey:r}),store:a.store,profileStore:{read:O("storage_read",Oe().read)},origin:"https://getfamo.com",validateRequest:u=>u.headers.host==="getfamo.com"&&!u.headers["x-original-url"]&&(u.headers.origin==="https://getfamo.com"||u.method==="GET"&&!u.headers.origin&&(u.headers["sec-fetch-site"]==="same-origin"||typeof u.headers.referer==="string"&&u.headers.referer.startsWith("https://getfamo.com/")))});return Object.freeze({handler:Ae(s),close:a.close})}var ye,xr={api:{bodyParser:!1}};async function lt(e,o){o.setHeader("Cache-Control","private, no-store"),o.setHeader("CDN-Cache-Control","no-store"),o.setHeader("Vercel-CDN-Cache-Control","no-store");try{ye||(ye=Ke(JSON.parse(process.env.FAMO_COMPETITION_IDENTITY_CONFIG||"null"))),e.url=we(e.url),await ye.handler(e,o)}catch{o.headersSent?o.end():(o.writeHead(503,{"Content-Type":"application/json"}),o.end('{"error":"identity_service_unavailable"}'))}}export{xr as config,lt as default};

import assert from 'node:assert/strict';import {build} from 'esbuild';
await build({entryPoints:['src/features/inventory/realtime.js'],outfile:'tests/competitions/.runtime/cosmetic-realtime-unit.mjs',bundle:true,platform:'node',format:'esm',define:{'import.meta.env.DEV':'true'}});
const {installLocalCosmeticRealtime,cosmeticReadRPC}=await import('./.runtime/cosmetic-realtime-unit.mjs');
globalThis.location={hostname:'127.0.0.1',origin:'http://127.0.0.1:5555'};globalThis.window=new EventTarget();
let auth,unsub=false,invalidations=0;window.addEventListener('famo-cosmetics-changed',()=>invalidations++);
const transports=[],events=[];
const client={supabaseUrl:location.origin,auth:{onAuthStateChange(fn){auth=fn;return {data:{subscription:{unsubscribe(){unsub=true;}}}};},async getSession(){return {data:{session:null}};}}};
const factory=()=>{const t={closed:0,async setAuth(token){this.token=token;},async removeAllChannels(){this.closed++;},channel(topic,config){this.topic=topic;this.config=config;const c={on:(_type,filter,fn)=>{t.filter=filter;t.event=fn;return c;},subscribe:fn=>{t.status=fn;return c;}};return c;}};transports.push(t);return t;};
const flush=()=>new Promise(r=>setImmediate(r));const session=(id,token)=>({user:{id},access_token:token});
const dispose=installLocalCosmeticRealtime(client,{createRealtime:factory,onEvent:e=>events.push(e)});
await flush();auth('SIGNED_IN',session('A','a1'));await flush();assert.equal(transports.length,1);assert.equal(cosmeticReadRPC(client),'cosmetic_appearance_watch');
auth('SIGNED_IN',session('A','a1'));await flush();assert.equal(transports.length,1);
auth('TOKEN_REFRESHED',session('A','a2'));await flush();assert.equal(transports.length,2);assert.equal(transports[0].closed,1);assert.equal(transports[1].token,'a2');console.log('PASS refresh uses a fresh dedicated transport; duplicate auth does not churn');
const before=invalidations;transports[0].event({new:{viewer_id:'A',revision:'old'}});transports[1].event({new:{viewer_id:'B',revision:'wrong'}});assert.equal(invalidations,before);assert.equal(events.length,0);
transports[1].event({new:{viewer_id:'A',revision:'current',frame:'untrusted'}});assert.equal(events.length,1);assert.deepEqual(events[0],{viewer_id:'A',revision:'current'});console.log('PASS stale/wrong-viewer messages cannot invalidate or carry cosmetic state');
auth('SIGNED_IN',session('B','b1'));await flush();assert.equal(transports[1].closed,1);assert.equal(transports[2].topic,'cosmetic_viewer_v1:B');auth('SIGNED_OUT',null);await flush();assert.equal(transports[2].closed,1);dispose();assert(unsub);assert.equal(cosmeticReadRPC(client),'cosmetic_appearance_read');const n=invalidations;transports[2].event({new:{viewer_id:'B',revision:'late'}});assert.equal(invalidations,n);console.log('PASS account switch, logout and disposal retire old transport callbacks');

let resolveSession,lateAuth;const stale={auth:{onAuthStateChange(fn){lateAuth=fn;return {data:{subscription:{unsubscribe(){}}}};},getSession:()=>new Promise(r=>resolveSession=r)}};
const stopLate=installLocalCosmeticRealtime({...stale,supabaseUrl:location.origin},{createRealtime:factory});
lateAuth('SIGNED_OUT',null);const count=transports.length;resolveSession({data:{session:session('A','stale')}});await flush();assert.equal(transports.length,count);stopLate();console.log('PASS delayed initial session cannot resurrect a signed-out account');

await build({entryPoints:['src/features/inventory/hostedRealtime.js'],outfile:'tests/competitions/.runtime/cosmetic-hosted-unit.mjs',packages:'external',bundle:true,platform:'node',format:'esm',define:{'import.meta.env.DEV':'false'}});
const {installHostedCosmeticRealtime}=await import('./.runtime/cosmetic-hosted-unit.mjs');
assert.equal(typeof installHostedCosmeticRealtime({}), 'function');
assert.throws(()=>installHostedCosmeticRealtime({supabaseUrl:'http://untrusted.example'},{enabled:true}),/cosmetic_hosted_https_required/);
console.log('PASS hosted rollout is opt-in and requires HTTPS');

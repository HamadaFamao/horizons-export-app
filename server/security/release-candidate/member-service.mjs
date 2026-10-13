import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRestrictedMemberHTTP} from './member-http.mjs';
import {createRestrictedCleanup} from './member-client.mjs';
import {memberLogins,verifyMemberBoundary} from './member-boundary.mjs';
import {startMediaCleanupScheduler,validateCleanupSchedule} from '../local-candidate/media-cleanup-worker.mjs';
// Owns the three supplied restricted pools, listener and scheduler; never a DB/provider.
export async function startRestrictedMemberService({identityPool,readPool,cleanupPool,store,seriesId,issuer,jwks,origin,intervalMs=30000,maxBackoffMs=300000,shutdownGraceMs=20000}){
 validateCleanupSchedule({intervalMs,maxBackoffMs});assert.ok(Number.isInteger(shutdownGraceMs)&&shutdownGraceMs>=100&&shutdownGraceMs<=60000);
 const config={identityPool,readPool,seriesId,issuer,jwks,origin,store};
 const handler=createRestrictedMemberHTTP(config),cleanup=createRestrictedCleanup({pool:cleanupPool,store});
 const pools=[[identityPool,memberLogins.identity],[readPool,memberLogins.read],[cleanupPool,memberLogins.cleanup]],tasks=new Set();
 let state='starting',worker,stopping,activeRequests=0,requestFailures=0,dependencyFailures=0;
 const status=()=>({state,activeRequests,requestFailures,dependencyFailures,cleanup:worker?.status()??null});
 const server=createServer((req,res)=>{
  if(state!=='running'){res.writeHead(503,{'Cache-Control':'no-store'});res.end();return;}
  activeRequests++;const task=Promise.resolve(handler(req,res)).catch(()=>{requestFailures++;if(!res.headersSent)res.writeHead(503);if(!res.destroyed)res.end();}).finally(()=>{activeRequests--;tasks.delete(task);});tasks.add(task);
 });
 server.requestTimeout=30000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 const stop=()=>stopping??(stopping=(async()=>{
  state='stopping';const closed=new Promise(resolve=>{if(!server.listening)return resolve();server.close(resolve);server.closeIdleConnections();});
  const timer=setTimeout(()=>server.closeAllConnections(),shutdownGraceMs);timer.unref();
  try{await Promise.all([closed,worker?.stop()]);await Promise.allSettled([...tasks]);}
  finally{clearTimeout(timer);await Promise.allSettled(pools.map(([p])=>p.end()));state='stopped';}
 })());
 try{
  for(const [pool,login] of pools){assert.equal(pool.options.host,'127.0.0.1');assert.equal(pool.options.user,login);await verifyMemberBoundary({query:(s,p)=>pool.query(s,p)},login);pool.on('error',()=>dependencyFailures++);}
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
  server.on('error',()=>{dependencyFailures++;void stop();});state='running';worker=startMediaCleanupScheduler({cleanup,intervalMs,maxBackoffMs});
  return Object.freeze({url:'http://127.0.0.1:'+server.address().port,status,stop});
 }catch(e){await stop();throw e;}
}
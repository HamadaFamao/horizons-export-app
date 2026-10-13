// Loopback factory: retains the original local-only transport boundary.
import assert from 'node:assert/strict';
import {createLocalSessionVerifier} from '../local-candidate/session-bridge.mjs';
import {adminLogin} from './admin-boundary.mjs';
import {createAdminTransport} from './admin-transport.mjs';
export function createIsolatedAdminHTTP({pool,seriesId,issuer,jwks,origin,allowInstallerManagement=false,onDatabaseError=()=>{}}){
 assert.equal(pool?.options?.host,'127.0.0.1');assert.equal(pool.options.user,adminLogin);
 const url=new URL(origin);assert.equal(url.origin,origin);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');assert.ok(url.port);
 return createAdminTransport({pool,seriesId,origin,base:'/__competition_local/api',allowInstallerManagement,onDatabaseError,
  verify:createLocalSessionVerifier({issuer,jwks}),
  validateRequest:req=>req.socket.remoteAddress==='127.0.0.1'&&req.headers.host===url.host&&(req.headers.origin===origin||(req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin')),
  validateConnection:async(c,identity)=>{assert.ok(['127.0.0.1','127.0.0.1/32'].includes(identity.host));}
 });
}

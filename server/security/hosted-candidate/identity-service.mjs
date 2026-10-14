// Server-only candidate. No environment discovery, credentials or deployment side effects.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {hostedAdminPoolOptions,projectRef} from '../../competitions/hosted-candidate/admin-service.mjs';
import {createProviderSessionVerifier} from '../../competitions/hosted-candidate/provider-session.mjs';
import {createVerifiedMemberCaller} from '../release-candidate/verified-member-client.mjs';
import {memberLogins} from '../release-candidate/member-boundary.mjs';
import {createIdentityTransport} from './identity-transport.mjs';
import {createVerifiedMediaCleanup} from './media-cleanup.mjs';
const {Pool}=createRequire(new URL('../../competitions/package.json',import.meta.url))('pg');
export function hostedIdentityPoolOptions(password){
 // Reuse only the pinned TLS destination, never the Admin credential/authority.
 return {...hostedAdminPoolOptions(password),user:memberLogins.identity+'.'+projectRef,application_name:'famo_competition_identity',max:4};
}
export function hostedIdentityRequestAllowed(req){
 return req.headers.host==='getfamo.com'&&!req.headers['x-original-url']&&
  (req.headers.origin==='https://getfamo.com'||req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin');
}
export function createHostedIdentityService({password,publishableKey,seriesId,store}){
 assert.equal(typeof store?.read,'function');assert.equal(typeof store?.put,'function');
 const verify=createProviderSessionVerifier({projectRef,publishableKey}),pool=new Pool(hostedIdentityPoolOptions(password));pool.on('error',()=>{});
 const call=createVerifiedMemberCaller({pool,login:memberLogins.identity,seriesId,verify,allowInstallerManagement:true,
  validateConnection:async c=>assert.equal((await c.query('select current_database() name')).rows[0].name,'postgres')});
 const handler=createIdentityTransport({call,store,origin:'https://getfamo.com',validateRequest:hostedIdentityRequestAllowed});
 return Object.freeze({handler,close:()=>pool.end()});
}
export function createHostedIdentityCleanup({password,store}){
 const pool=new Pool({...hostedIdentityPoolOptions(password),user:memberLogins.cleanup+'.'+projectRef,application_name:'famo_identity_media_cleanup',max:2});pool.on('error',()=>{});
 const run=createVerifiedMediaCleanup({pool,store,allowInstallerManagement:true,validateConnection:async c=>assert.equal((await c.query('select current_database() name')).rows[0].name,'postgres')});
 return Object.freeze({run,close:()=>pool.end()});
}

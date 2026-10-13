// Server-only, settings-only hosted candidate. No process environment is read here.
import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import pg from 'pg';
import {createAdminTransport} from '../release-candidate/admin-transport.mjs';
import {adminLogin} from '../release-candidate/admin-boundary.mjs';
import {createProviderSessionVerifier} from './provider-session.mjs';
export const projectRef='wymywyrdahtahkfxxkkt';
export const allowedOrigins=Object.freeze(['https://getfamo.com','https://horizons-export-app.vercel.app']);
const poolerHost='aws-1-eu-north-1.pooler.supabase.com';
export function hostedAdminPoolOptions(password){
 assert.ok(typeof password==='string'&&password.length>=32&&password.length<=256&&!password.includes('\0'),'competition_admin_credential_required');
 const ca=fs.readFileSync(new URL('./certs/supabase-prod-ca-2021.crt',import.meta.url),'utf8');
 assert.equal(createHash('sha256').update(ca).digest('hex'),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7','competition_ca_drift');
 return {host:poolerHost,port:5432,database:'postgres',user:adminLogin+'.'+projectRef,password,
  ssl:{ca,rejectUnauthorized:true,servername:poolerHost},max:2,connectionTimeoutMillis:4000,idleTimeoutMillis:1000,maxLifetimeSeconds:300,
  application_name:'famo_competition_admin_settings'};
}
export function hostedAdminRequestAllowed(req){
 const origin='https://'+req.headers.host;
 return allowedOrigins.includes(origin)&&(req.headers.origin===origin||(req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin'));
}
export function createHostedAdminService({password,publishableKey,seriesId}){
 const verify=createProviderSessionVerifier({projectRef,publishableKey});
 const pool=new pg.Pool(hostedAdminPoolOptions(password));pool.on('error',()=>{});
 const handler=createAdminTransport({pool,seriesId,verify,origin:allowedOrigins[0],base:'/api/competitions/admin',allowInstallerManagement:true,allowOperations:false,
  validateRequest:hostedAdminRequestAllowed,
  validateConnection:async c=>assert.equal((await c.query('select current_database() name')).rows[0].name,'postgres')
 });
 return Object.freeze({handler,close:()=>pool.end()});
}

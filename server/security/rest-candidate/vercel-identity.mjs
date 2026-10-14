import {normalizeIdentityPath} from './route.mjs';
import {createHostedRESTIdentity} from './hosted-service.mjs';
let service;
export const config={api:{bodyParser:false}};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('CDN-Cache-Control','no-store');res.setHeader('Vercel-CDN-Cache-Control','no-store');
 try{
  if(!service)service=createHostedRESTIdentity(JSON.parse(process.env.FAMO_COMPETITION_IDENTITY_CONFIG||'null'));
  req.url=normalizeIdentityPath(req.url);
  await service.handler(req,res);
 }catch{
  if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"identity_service_unavailable"}');}
  else res.end();
 }
}

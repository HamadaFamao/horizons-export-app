import {createHash} from 'node:crypto';
import net from 'node:net';import tls from 'node:tls';import fs from 'node:fs';
const host='aws-1-eu-north-1.pooler.supabase.com',port=5432;
const ca=fs.readFileSync('server/competitions/hosted-candidate/certs/supabase-prod-ca-2021.crt','utf8');
const result={caSource:'https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',caSha256:createHash('sha256').update(ca).digest('hex'),readOnly:true,authenticationAttempted:false,host,port,verifyHostname:true,rejectUnauthorized:true};
await new Promise(resolve=>{
 const socket=net.connect({host,port});socket.setTimeout(5000);let finished=false;
 const done=(error,stream=socket)=>{if(finished)return;finished=true;if(error)result.error={code:error.code||'ERROR',message:error.message};stream.destroy();resolve();};
 socket.on('error',done);socket.on('timeout',()=>done(Error('TLS preflight timeout')));
 socket.once('connect',()=>{const request=Buffer.alloc(8);request.writeInt32BE(8);request.writeInt32BE(80877103,4);socket.write(request);});
 socket.once('data',b=>{
  if(b.toString()!=='S')return done(Error('Server did not accept PostgreSQL TLS'));
  const secure=tls.connect({socket,ca,servername:host,rejectUnauthorized:true,minVersion:'TLSv1.2'});
  secure.once('error',e=>done(e,secure));
  secure.once('secureConnect',()=>{const cert=secure.getPeerCertificate();Object.assign(result,{authorized:secure.authorized,protocol:secure.getProtocol(),subject:cert.subject,issuer:cert.issuer,validTo:cert.valid_to,fingerprint256:cert.fingerprint256});done(null,secure);});
 });
});
fs.writeFileSync('docs/competitions/evidence/weekly-defaults-2026-10-13/hosted-tls-preflight.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(!result.authorized)process.exitCode=1;

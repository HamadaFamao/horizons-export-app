// Explicit local-only runner. Supply credentials through environment, never arguments.
import {startLocalCompetitionService} from './local-service.mjs';
import {createPrivateObjectStore} from '../../security/local-candidate/private-object-store.mjs';
let service,stopping,stopRequested=false;
async function stop(){
 stopRequested=true;
 if(!service)return;
 if(!stopping)stopping=service.stop().finally(()=>{if(process.connected)process.disconnect();});
 return stopping;
}
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
// Parent-process IPC permits graceful Windows tests; no client HTTP control route.
process.on('message',message=>{if(message?.type==='stop')void stop();});
process.once('disconnect',()=>void stop());
try{
 if(process.env.COMPETITION_MEDIA_LOCAL_ONLY!=='synthetic')throw Error('local_only');
 const issuer=process.env.COMPETITION_AUTH_ISSUER,auth=new URL(issuer);
 if(auth.protocol!=='http:'||auth.hostname!=='127.0.0.1'||auth.username||auth.password||
  auth.search||auth.hash||auth.pathname!=='/'||issuer!==auth.origin)throw Error('local_auth_required');
 if(!process.env.COMPETITION_MEDIA_STORAGE_TOKEN)throw Error('worker_token_required');
 const store=createPrivateObjectStore({url:process.env.COMPETITION_MEDIA_STORAGE_URL,token:process.env.COMPETITION_MEDIA_STORAGE_TOKEN});
 const response=await fetch(issuer+'/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('local_auth_unavailable');
 const jwks=await response.json();
 service=await startLocalCompetitionService({
  localOnly:'synthetic',pgPort:Number(process.env.COMPETITION_MEDIA_PG_PORT),
  port:Number(process.env.COMPETITION_HTTP_PORT||0),origin:process.env.COMPETITION_UI_ORIGIN||undefined,
  seriesId:process.env.COMPETITION_SERIES_ID,issuer,jwks,store,
  intervalMs:Number(process.env.COMPETITION_MEDIA_INTERVAL_MS||30000),
  enablePublishedReads:process.env.COMPETITION_PUBLISHED_READS==='true',
  enableQualityWizard:process.env.COMPETITION_QUALITY_WIZARD==='true',
  onEvent:event=>process.stdout.write(JSON.stringify(event)+'\n'),
 });
 if(stopRequested)await stop();
}catch{
 // Do not serialize configuration, driver errors, tokens, user IDs or object keys.
 process.stderr.write('{"event":"local_service_start_failed"}\n');
 process.exitCode=1;await stop();if(process.connected)process.disconnect();
}

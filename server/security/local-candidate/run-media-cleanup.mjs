// Explicit LOCAL process entry point. No Cloud URL, client trigger or OS scheduler.
import {createRequire} from 'node:module';
import {createPrivateObjectStore} from './private-object-store.mjs';
import {startLocalMediaCleanupWorker} from './media-cleanup-worker.mjs';
const require=createRequire(new URL('../../competitions/package.json',import.meta.url));
const {Pool}=require('pg');
const port=Number(process.env.COMPETITION_MEDIA_PG_PORT);
if(process.env.COMPETITION_MEDIA_LOCAL_ONLY!=='synthetic'||!Number.isSafeInteger(port)||port<1024||port>65535)
 throw Error('identity_local_cleanup_configuration_required');
const store=createPrivateObjectStore({url:process.env.COMPETITION_MEDIA_STORAGE_URL,token:process.env.COMPETITION_MEDIA_STORAGE_TOKEN});
if(!process.env.COMPETITION_MEDIA_STORAGE_TOKEN)throw Error('identity_storage_worker_token_required');
const pool=new Pool({host:'127.0.0.1',port,database:'postgres',user:'competition_test',password:'',ssl:false,
 max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:1000,application_name:'competition_local_media_cleanup'});
let worker,stopping;
function stop(){return stopping??=(async()=>{if(worker)await worker.stop();await pool.end();})();}
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
try{
 worker=startLocalMediaCleanupWorker({pool,store,intervalMs:Number(process.env.COMPETITION_MEDIA_INTERVAL_MS||30000),onCycle:s=>process.stdout.write(JSON.stringify({event:'media_cleanup_cycle',...s})+'\n')});
}catch(e){await stop();throw e;}

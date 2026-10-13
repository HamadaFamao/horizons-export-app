// Independent local worker process. Config has no DB or human Auth credentials.
import fs from 'node:fs';
import path from 'node:path';
import {createPrivateKey} from 'node:crypto';
import {createLocalMachineClient,startIndependentLocalWorker} from '../local-candidate/independent-worker.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const log=value=>process.stdout.write(JSON.stringify(value)+'\n');
try{
 const file=process.env.COMPETITION_WORKER_CONFIG;
 if(!file||!path.isAbsolute(file))throw Error('config');
 const config=JSON.parse(fs.readFileSync(file,'utf8'));
 if(Object.keys(config).sort().join(',')!=='delegationId,keyId,machineId,origin,privateKeyFile'||!path.isAbsolute(config.privateKeyFile)||![config.delegationId,config.keyId,config.machineId].every(v=>uuid.test(v)))throw Error('config');
 const privateKey=createPrivateKey(fs.readFileSync(config.privateKeyFile));
 if(privateKey.asymmetricKeyType!=='ec'||privateKey.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('key');
 const client=createLocalMachineClient({...config,privateKey});
 const worker=startIndependentLocalWorker({client,delegationId:config.delegationId,onEvent:state=>log({event:'competition_worker_state',...state})});
 process.once('SIGTERM',()=>void worker.stop());process.once('SIGINT',()=>void worker.stop());
 await worker.finished;
 if(worker.status().phase!=='complete'&&['blocked','authorization_required'].includes(worker.status().phase))process.exitCode=2;
}catch{log({event:'competition_worker_start_failed'});process.exitCode=1;}

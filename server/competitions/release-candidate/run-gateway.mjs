// Local deployment-shaped entrypoint. It deliberately rejects remote hosts/origins.
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import pg from 'pg';
import {createIsolatedLocalMachineGateway,machineOrigin} from '../local-candidate/machine-gateway.mjs';
import {gatewayLogin,verifyBoundary} from './boundary.mjs';
const log=value=>process.stdout.write(JSON.stringify(value)+'\n');
let pool,server;
try{
 const filename=process.env.COMPETITION_GATEWAY_CONFIG;
 if(!filename||!path.isAbsolute(filename))throw Error('config');
 const config=JSON.parse(fs.readFileSync(filename,'utf8'));
 if(Object.keys(config).sort().join(',')!=='database,origin,passwordFile')throw Error('config');
 machineOrigin(config.origin);if(!new URL(config.origin).port)throw Error('explicit_port_required');
 const d=config.database;
 if(Object.keys(d).sort().join(',')!=='database,host,port,user'||d.host!=='127.0.0.1'||d.database!=='postgres'||d.user!==gatewayLogin||!Number.isInteger(d.port)||d.port<1||d.port>65535)throw Error('config');
 if(!path.isAbsolute(config.passwordFile))throw Error('config');
 const password=fs.readFileSync(config.passwordFile,'utf8').trim();
 if(password.length<32||password.length>256)throw Error('secret');
 pool=new pg.Pool({...d,password,ssl:false,max:4,connectionTimeoutMillis:2000,idleTimeoutMillis:1000,application_name:'competition_gateway_release_local'});
 pool.on('error',()=>log({event:'competition_gateway_database_unavailable'}));
 const c=await pool.connect();try{await verifyBoundary(c,{loginEnabled:true});}finally{c.release();}
 const handler=createIsolatedLocalMachineGateway({pool,origin:config.origin,onEvent:log});
 server=createServer({maxHeaderSize:8192,requestTimeout:5000,headersTimeout:5000,keepAliveTimeout:1000},(req,res)=>{
  if(req.method==='GET'&&req.url==='/__competition_machine_local/health'&&req.headers.host===new URL(config.origin).host&&!req.headers.origin){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({local_only:true,process:'ready',...handler.status()}));
  }
  handler(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(Number(new URL(config.origin).port),'127.0.0.1',resolve);});
 log({event:'competition_gateway_ready',localOnly:true});
 let closing=false;
 const stop=async()=>{if(closing)return;closing=true;await new Promise(r=>{server.close(r);server.closeIdleConnections();});await pool.end();log({event:'competition_gateway_stopped'});};
 process.once('SIGTERM',()=>void stop());process.once('SIGINT',()=>void stop());
}catch{
 // Do not disclose connection strings, passwords, JWTs or raw pg errors.
 log({event:'competition_gateway_start_failed'});if(server)server.close();if(pool)await pool.end();process.exitCode=1;
}

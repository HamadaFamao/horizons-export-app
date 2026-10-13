// Standalone LOCAL Admin process. Credentials/JWKS supplied by the trusted operator, never a browser.
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import pg from 'pg';
import {adminLogin,verifyAdminBoundary} from './admin-boundary.mjs';
import {createIsolatedAdminHTTP} from './admin-http.mjs';
const log=value=>process.stdout.write(JSON.stringify(value)+'\n');let pool,server;
try{
 const filename=process.env.COMPETITION_ADMIN_CONFIG;if(!filename||!path.isAbsolute(filename))throw Error('config');
 const config=JSON.parse(fs.readFileSync(filename,'utf8'));
 if(Object.keys(config).sort().join(',')!=='database,issuer,jwksFile,origin,passwordFile,seriesId')throw Error('config');
 const d=config.database;
 if(Object.keys(d).sort().join(',')!=='database,host,port,user'||d.host!=='127.0.0.1'||d.database!=='postgres'||d.user!==adminLogin||!Number.isInteger(d.port)||d.port<1||d.port>65535)throw Error('config');
 if(!path.isAbsolute(config.passwordFile)||!path.isAbsolute(config.jwksFile))throw Error('config');
 const password=fs.readFileSync(config.passwordFile,'utf8').trim();if(password.length<32||password.length>256)throw Error('config');
 const jwks=JSON.parse(fs.readFileSync(config.jwksFile,'utf8'));
 pool=new pg.Pool({...d,password,ssl:false,max:4,connectionTimeoutMillis:2000,idleTimeoutMillis:1000,application_name:'competition_admin_release_local'});
 pool.on('error',()=>log({event:'competition_admin_database_unavailable'}));
 // Construction validates origin/issuer/series and trusted public JWKS before DB access.
 const handler=createIsolatedAdminHTTP({...config,jwks,pool});
 const c=await pool.connect();try{await verifyAdminBoundary(c,{loginEnabled:true});}finally{c.release();}
 server=createServer({maxHeaderSize:20000,requestTimeout:5000,headersTimeout:5000,keepAliveTimeout:1000},(req,res)=>{
  handler(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(Number(new URL(config.origin).port),'127.0.0.1',resolve);});
 log({event:'competition_admin_ready',localOnly:true});let closing=false;
 const stop=async()=>{if(closing)return;closing=true;await new Promise(r=>{server.close(r);server.closeIdleConnections();});await pool.end();log({event:'competition_admin_stopped'});};
 process.once('SIGTERM',()=>void stop());process.once('SIGINT',()=>void stop());
}catch{
 log({event:'competition_admin_start_failed'});if(server)server.close();if(pool)await pool.end();process.exitCode=1;
}

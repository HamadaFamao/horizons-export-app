import {timingSafeEqual} from 'node:crypto';
export function cleanupRequestAllowed(req,{secret,deploymentHost}){
 const header=req.headers.authorization;
 if(typeof secret!=='string'||secret.length<32||typeof header!=='string'||Buffer.byteLength(header)!==Buffer.byteLength('Bearer '+secret)||!timingSafeEqual(Buffer.from(header),Buffer.from('Bearer '+secret)))return false;
 const trustedDeployment=typeof deploymentHost==='string'&&/^famo-[a-z0-9]+-famomediaproduction-1558s-projects\.vercel\.app$/.test(deploymentHost);
 return req.method==='GET'&&(req.headers.host==='getfamo.com'||trustedDeployment&&req.headers.host===deploymentHost);
}

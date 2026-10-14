// Explicit configuration only. No SQL credentials, service-role or JWT signing key.
import {createNativeMediaCredential} from '../hosted-candidate/native-media-credential.mjs';
import {createHostedPrivateObjectStore} from '../hosted-candidate/private-object-store.mjs';
import {createIdentityTransport} from '../hosted-candidate/identity-transport.mjs';
import {createProviderSessionVerifier} from '../../competitions/hosted-candidate/provider-session.mjs';
import {createIdentityREST,createRESTMemberCaller,createRESTCleanup} from './rest-client.mjs';
const projectRef='wymywyrdahtahkfxxkkt';
function dependencies({worker,mediaWorker,publishableKey}){
 const authority=createNativeMediaCredential({...worker,publishableKey});
 try{
  const media=createNativeMediaCredential({...mediaWorker,publishableKey});
  const rpc=createIdentityREST({workerId:worker.workerId,getToken:authority.getToken,publishableKey});
  const store=createHostedPrivateObjectStore({getToken:media.getToken,publishableKey,nativeWorkerId:mediaWorker.workerId});
  return {rpc,store,close:()=>{authority.close();media.close();}};
 }catch(e){authority.close();throw e;}
}
export function createHostedRESTIdentity({identityWorker,mediaWorker,publishableKey,seriesId}){
 const dep=dependencies({worker:identityWorker,mediaWorker,publishableKey});
 const verify=createProviderSessionVerifier({projectRef,publishableKey});
 const call=createRESTMemberCaller({rpc:dep.rpc,verify,seriesId});
 const handler=createIdentityTransport({call,store:dep.store,origin:'https://getfamo.com',validateRequest:req=>
  req.headers.host==='getfamo.com'&&!req.headers['x-original-url']&&
  (req.headers.origin==='https://getfamo.com'||req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin')});
 return Object.freeze({handler,close:dep.close});
}
export function createHostedRESTCleanup({cleanupWorker,mediaWorker,publishableKey}){
 const dep=dependencies({worker:cleanupWorker,mediaWorker,publishableKey});
 return Object.freeze({run:createRESTCleanup(dep),close:dep.close});
}

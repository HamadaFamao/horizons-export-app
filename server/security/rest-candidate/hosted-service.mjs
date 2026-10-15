import {createPodiumReader} from './podium-reader.mjs';
import {createHostedProfilePhotoStore} from './profile-object-store.mjs';
import {observed,observeIdentityHTTP} from './diagnostics.mjs';
// Explicit configuration only. No SQL credentials, service-role or JWT signing key.
import {createNativeMediaCredential} from '../hosted-candidate/native-media-credential.mjs';
import {createHostedPrivateObjectStore} from '../hosted-candidate/private-object-store.mjs';
import {createIdentityTransport} from '../hosted-candidate/identity-transport.mjs';
import {createProviderSessionVerifier} from '../../competitions/hosted-candidate/provider-session.mjs';
import {createIdentityREST,createRESTMemberCaller,createRESTMediaReader,createRESTCleanup} from './rest-client.mjs';
const projectRef='wymywyrdahtahkfxxkkt';
function dependencies({worker,mediaWorker,publishableKey}){
 const authority=createNativeMediaCredential({...worker,publishableKey});
 try{
  const media=createNativeMediaCredential({...mediaWorker,publishableKey});
  const probeFetch=observed('rest_probe',fetch),requestFetch=observed('rest_request',fetch);
  const rpc=createIdentityREST({workerId:worker.workerId,getToken:observed('worker_auth',authority.getToken),publishableKey},(url,options)=>(url.includes('/http_request_queue?')?probeFetch:requestFetch)(url,options));
  const store=createHostedPrivateObjectStore({getToken:observed('media_auth',media.getToken),publishableKey,nativeWorkerId:mediaWorker.workerId});
  const safeRPC=observed('rpc',rpc),safeStore=Object.freeze({read:observed('storage_read',store.read),put:observed('storage_put',store.put),remove:observed('storage_remove',store.remove)});
  return {rpc:safeRPC,store:safeStore,close:()=>{authority.close();media.close();}};
 }catch(e){authority.close();throw e;}
}
export function createHostedRESTIdentity({identityWorker,mediaWorker,publishableKey,seriesId}){
 const dep=dependencies({worker:identityWorker,mediaWorker,publishableKey});
 const verify=observed('member_auth',createProviderSessionVerifier({projectRef,publishableKey}));
 const call=observed('member_call',createRESTMemberCaller({rpc:dep.rpc,verify,seriesId}));
 const readMedia=observed('member_call',createRESTMediaReader({rpc:dep.rpc,verify,seriesId}));
 const handler=createIdentityTransport({call,readMedia,readPodium:createPodiumReader({publishableKey}),store:dep.store,profileStore:{read:observed('storage_read',createHostedProfilePhotoStore().read)},origin:'https://getfamo.com',validateRequest:req=>
  req.headers.host==='getfamo.com'&&!req.headers['x-original-url']&&
  (req.headers.origin==='https://getfamo.com'||req.method==='GET'&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin')});
 return Object.freeze({handler:observeIdentityHTTP(handler),close:dep.close});
}
export function createHostedRESTCleanup({cleanupWorker,mediaWorker,publishableKey}){
 const dep=dependencies({worker:cleanupWorker,mediaWorker,publishableKey});
 return Object.freeze({run:createRESTCleanup(dep),close:dep.close});
}

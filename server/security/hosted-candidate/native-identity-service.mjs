// Explicit hosted composition. Importing this file does not load environment or connect.
import {createNativeMediaCredential} from './native-media-credential.mjs';
import {createHostedPrivateObjectStore} from './private-object-store.mjs';
import {createHostedIdentityService,createHostedIdentityCleanup} from './identity-service.mjs';
function media(config){
 const credential=createNativeMediaCredential(config);
 const store=createHostedPrivateObjectStore({getToken:credential.getToken,publishableKey:config.publishableKey,nativeWorkerId:config.workerId});
 return {credential,store};
}
export function createNativeHostedIdentityService({identityPassword,seriesId,worker}){
 const {credential,store}=media(worker);
 try{
  const service=createHostedIdentityService({password:identityPassword,publishableKey:worker.publishableKey,seriesId,store});
  return Object.freeze({handler:service.handler,close:async()=>{credential.close();await service.close();}});
 }catch(e){credential.close();throw e;}
}
export function createNativeHostedIdentityCleanup({cleanupPassword,worker}){
 const {credential,store}=media(worker);
 try{
  const service=createHostedIdentityCleanup({password:cleanupPassword,store});
  return Object.freeze({run:service.run,close:async()=>{credential.close();await service.close();}});
 }catch(e){credential.close();throw e;}
}

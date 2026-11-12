import {draftScope} from './contracts.mjs';
// Immutable scope: pending writes can only finish in the account that created them.
export function createDraftSession({accountId,draftId,store,onState=()=>{}}){
 const key=draftScope(accountId,draftId);let revision=0,pending=null,running=null,closed=false,ready=false,failed=false;
 const emit=value=>{if(!closed)onState(value);};
 async function load(){const record=await store.read(key);if(closed)return null;revision=record?.revision||0;ready=true;return record?.data||null;}
 function flush(){if(running)return running;if(!ready||failed||!pending)return Promise.resolve();
 running=(async()=>{try{while(pending){const snapshot=pending;pending=null;try{revision=await store.write(key,snapshot,revision);}catch(error){pending=pending||snapshot;throw error;}}emit({saved:true,error:null});}catch(error){failed=true;emit({saved:false,error:error.message});throw error;}finally{running=null;}})();return running;}
 function change(data){if(closed||!ready)throw Error('Draft session is not active');if(failed)throw Error('Draft save failed. Retry draft save first.');pending=data;emit({saved:false,error:null});return flush();}
 function retry(){if(closed)throw Error('Draft session is not active');failed=false;return flush();}
 function close(){closed=true;return flush();}
 return {key,load,change,retry,close,get dirty(){return !!pending||!!running;}};
}

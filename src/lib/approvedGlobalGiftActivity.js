import {createApprovedGiftActivityAdapter} from './createApprovedGiftActivityAdapter.js';
// Deployment remains unavailable. Only a separate loopback development entry may install it.
let localAdapter=null;
export const approvedGlobalGiftActivity=Object.freeze({
 get status(){return localAdapter?.status||'unavailable';},
 subscribe(...args){return localAdapter?localAdapter.subscribe(...args):()=>{};},
});
export function installLocalApprovedGiftActivity(options){
 if(import.meta.env?.DEV!==true||typeof location==='undefined'||location.origin!==options.origin)
  throw Error('local_gift_activity_entry_required');
 const adapter=createApprovedGiftActivityAdapter(options);
 if(localAdapter)throw Error('local_gift_activity_already_installed');
 localAdapter=adapter;
 return ()=>{if(localAdapter===adapter)localAdapter=null;};
}

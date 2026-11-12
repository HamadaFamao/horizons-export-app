// Freshness fences presentation only; all reservation authority remains server-side.
export function createMediaPreparationReader({read,now=Date.now}){
 let generation=0,ticket=0;
 const invalidate=()=>{generation++;ticket++;};
 async function refresh(selection){
  const epoch=generation,request=++ticket,started=now();
  try{
   const value=await read({broadcastId:selection.broadcastId,pkId:selection.pkId});
   if(epoch!==generation||request!==ticket)return {ignored:true};
   if(value?.version!==1||value.pkId!==selection.pkId||value.rosterRevision!==selection.revision||value.configRevision!==selection.configRevision||value.media!=='disabled'||value.battle!=='not_started'||value.scoring!=='inactive')throw Error('pk_preparation_unavailable');
   if(typeof value.prepared!=='boolean'||typeof value.canPrepare!=='boolean'||typeof value.canCancel!=='boolean'||!['UNPREPARED','PREPARED','INVALIDATED','CANCELLED','RETIREMENT_REQUIRED'].includes(value.state))throw Error('pk_preparation_unavailable');
   if(value.canCancel&&!value.prepared||value.canPrepare&&value.state!=='UNPREPARED')throw Error('pk_preparation_unavailable');
   if(value.prepared&&(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.preparationId)||!Number.isFinite(value.validForMs)||value.state!=='PREPARED'||value.validForMs<=0||value.validForMs>3000||now()>=started+value.validForMs))throw Error('pk_preparation_unavailable');
   return {value,expiresAt:value.prepared?started+value.validForMs:null};
  }catch(error){if(epoch!==generation||request!==ticket)return {ignored:true};return {value:null,error};}
 }
 return {refresh,invalidate};
}

// Presentation freshness is not authorization for media or protected actions.
export function createArenaReader({read,now=Date.now}){
 let generation=0,ticket=0,selection=null;
 const select=next=>{selection=next;generation++;ticket++;};
 const invalidate=()=>{generation++;ticket++;};
 async function refresh(){
  const selected=selection,epoch=generation,request=++ticket,started=now();
  const current=()=>epoch===generation&&request===ticket;
  try{
   const model=await read(selected);
   if(!current())return {ignored:true};
   if(!model||model.version!==1||model.presentationOnly!==true||model.pkId!==selected.pkId||model.rosterRevision!==selected.revision||model.configRevision!==selected.configRevision||model.state!=='media_pending'||model.media?.state!=='disabled'||model.battle?.state!=='not_started'||model.scoring?.state!=='inactive'||!Number.isFinite(model.validForMs)||model.validForMs<=0||model.validForMs>3000||now()>=started+model.validForMs)throw Error('pk_arena_unavailable');
   return {model,expiresAt:started+model.validForMs};
  }catch(error){if(!current())return {ignored:true};return {model:null,error};}
 }
 return {select,invalidate,refresh};
}

// Owner-scoped adapter: no grant or purchase operation exists in the browser.
export function createInventoryAdapter(client, userId) {
 async function call(name,input,signal){
  if(!userId)throw new Error('inventory_session_required');
  let query=client.rpc(name,input);if(signal)query=query.abortSignal(signal);
  const {data,error}=await query;if(error)throw error;
  if(!data||data.user_id!==userId||!Array.isArray(data.items))throw new Error('inventory_account_mismatch');
  return data;
 }
 return {read:({signal}={})=>call('cosmetic_inventory_read',{},signal),
 equip:async({slot,awardId,revision,signal})=>{const data=await call('cosmetic_inventory_equip',{p_slot:slot,p_award:awardId,p_expected_revision:String(revision)},signal);if(typeof window!=='undefined')window.dispatchEvent(new Event('famo-cosmetics-changed'));return data;}};
}
// Requests are invalidated on refresh, logout, account change, or close. Never cache another owner.
export function createInventoryController(adapter,onChange){
 let generation=0,abort,state={loading:true,data:null,error:null,busy:false},closed=false;
 const publish=patch=>{if(!closed){state={...state,...patch};onChange(state);}};
 async function run(action){
  const version=++generation;abort?.abort();abort=new AbortController();
  publish({loading:!state.data,busy:true,error:null});
  try{const data=await action(abort.signal);if(!closed&&version===generation)publish({data,loading:false,busy:false,error:null});}
  catch(error){if(!closed&&version===generation)publish({data:null,loading:false,busy:false,error});}
 }
 return {read:()=>run(signal=>adapter.read({signal})),
 equip:(slot,awardId)=>{const revision=state.data?.revision;if(revision==null||state.busy)return Promise.resolve();return run(signal=>adapter.equip({slot,awardId,revision,signal}));},
 dispose(){closed=true;++generation;abort?.abort();}};
}

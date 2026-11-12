/** Caller supplies authenticated rpc transport. No privileged key or wallet arithmetic. */
export function createPremiumIdClient({rpc,accountId,storage=globalThis.localStorage}) {
 if(!accountId) throw new Error('authentication_required');
 const key=`famo:premium-id:pending:v1:${accountId}`;
 const pending=()=>{try{return JSON.parse(storage.getItem(key)||'null')}catch{return null}};
 const invalidCancellation=r=>r?.action==='release_offer'&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.data?.offerId||'');
 async function send(request){
  if(invalidCancellation(request))throw Object.assign(new Error('Select a pending offer before reviewing its cancellation.'),{definitive:true});
  const {data,error}=await rpc('premium_id_write',{p_action:request.action,p_request_id:request.requestId,p_data:request.data});
  if(error) { const failure=new Error(error.message||'Request failed. Retry with the saved request.'); failure.definitive=error.definitive===true||error.code==='P0001'||error.code==='42501'; throw failure; }
  storage.removeItem(key);return data;
 }
 return {
  pending,
  invalidPending:()=>invalidCancellation(pending()),
  discardInvalidPending(){const request=pending();if(!invalidCancellation(request))throw new Error('This request must be checked before it can be cleared.');storage.removeItem(key);return request;},
  async read(kind){const {data,error}=await rpc('premium_id_read',{p_kind:kind});if(error)throw new Error(error.message);return data;},
  async write(action,data){
   if(invalidCancellation({action,data}))throw new Error('Select a pending offer before reviewing its cancellation.');
   if(pending())throw new Error('Resolve the previous request before starting another.');
   const request={requestId:crypto.randomUUID(),action,data};
   // Persist BEFORE sending. Storage failure must prevent any charge.
   storage.setItem(key,JSON.stringify(request));
   return send(request);
  },
  async retry(){const request=pending();if(!request)throw new Error('No pending request.');return send(request);},
  // Only after a definitive server rejection, not a network timeout or lost response.
  clearRejected(){storage.removeItem(key);}
 };
}

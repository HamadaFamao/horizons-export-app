// Retry only an explicit SQL rejection of the ownership claim. A transport
// failure or unknown outcome is never permission to repeat a mutation.
export async function claimRuntime(claim,{sleep,now=Date.now,onBusy=()=>{},busyCode='pk_worker_busy'}){
 const started=now(),delays=[250,500,1000];
 for(let attempt=0;;attempt++){
  try{return await claim();}
  catch(error){
   if(error.message!==busyCode||error.classification!=='famo_rpc_rejected'||attempt>=delays.length||now()-started>=2000)throw error;
   onBusy(attempt+1);
   await sleep(delays[attempt]);
  }
 }
}


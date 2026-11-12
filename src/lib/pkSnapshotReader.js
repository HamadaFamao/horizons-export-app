// A UI snapshot is not a media grant. Observers independently reauthorize every lease.
export function createPkSnapshotReader({read,apply,onError,denied}){
 let epoch=0,pending=null,closed=false,followup=null;
 return {
  async refresh({fresh=false}={}){
   if(closed)return;
   if(fresh){
    // A response started before a command cannot confirm its outcome. Coalesce
    // fresh reads behind the in-flight request; never start overlapping polls.
    ++epoch;
    if(pending){
     if(!followup){const waiting=pending;followup=waiting.then(()=>{followup=null;return this.refresh();});}
     return followup;
    }
   }
   if(pending)return pending;
   const ticket=epoch;
   const task=(async()=>{try{const value=await read();if(!closed&&ticket===epoch){apply(value);onError(null);return value;}}
    catch(error){if(!closed&&ticket===epoch){onError(error);if(['pk_unavailable','pk_auth_required','pk_closed'].includes(error.message))denied();}}})();
   pending=task;try{return await task;}finally{if(pending===task)pending=null;}
  },
  close(){closed=true;epoch++;pending=null;}
 };
}

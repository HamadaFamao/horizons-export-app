// One preview transport for the entire mounted application. Transitions serialize
// disconnect/identity-scoped Leave before a newer card or full Live can enter.
export function createPreviewLease(){
 let active=null,tail=Promise.resolve(),version=0;
 const enqueue=fn=>{tail=tail.catch(()=>{}).then(fn);return tail;};
 return {
  select(key,start){const ticket=++version;return enqueue(async()=>{
   if(active?.key===key)return;
   const previous=active;active=null;await previous?.stop();
   if(ticket!==version||!key)return;
   const stop=await start();
   if(ticket!==version){await stop?.();return;}
   active={key,stop};
  });},
  stop(){++version;return enqueue(async()=>{const previous=active;active=null;await previous?.stop();});},
 };
}
export const livePreviewLease=createPreviewLease();

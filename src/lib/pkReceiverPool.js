// Original Live tracks are never owned here. Only a server-described same
// gathering may bridge receiver generations; each observer retains its own TTL.
export function createPkReceiverPool({create,onChange,onRemove=()=>{},setTimer=setTimeout,clearTimer=clearTimeout}){
 const entries=new Map(),retiring=new Set();let version=0,closed=false;
 const retire=e=>{if(e.retired)return;e.retired=true;clearTimer(e.timer);void e.receiver.disconnect();const task=Promise.resolve(e.team?e.receiver.disposeSettled():e.receiver.dispose()).catch(()=>{});const item={task,team:e.team};retiring.add(item);void task.finally(()=>retiring.delete(item));};
 const remove=(key,e)=>{if(entries.get(key)!==e)return;entries.delete(key);onRemove(key);retire(e);};
 const start=(s,ticket)=>{if(closed||ticket!==version)return;for(const targetId of s.targets){
  const key=s.pkId+':'+targetId;if(entries.has(key))continue;
  const previous=[...entries.entries()].filter(([k,e])=>k!==key&&e.targetId===targetId&&s.gatheringId&&e.gatheringId===s.gatheringId).sort((a,b)=>b[1].ticket-a[1].ticket);
  const prior=previous[0];for(const item of previous.slice(1))remove(...item);
  const e={ticket,team:s.team,gatheringId:s.gatheringId,targetId,receiver:null,retired:false,patch:{}};
  const finish=()=>{if(prior)remove(...prior);if(entries.get(key)===e)onChange(key,e.patch);};
  e.receiver=create({beforeAudio:finish,onChange:p=>{
   if(closed||entries.get(key)!==e)return;e.patch={...e.patch,...p};
   if(p.status==='connected'&&(p.tracks?.length||p.cameraOff))finish();
   const fallback=prior&&entries.get(prior[0])===prior[1]&&e.patch.status!=='connected'&&!e.patch.tracks?.length?prior[1].patch:null;
   onChange(key,fallback?{...e.patch,tracks:fallback.tracks||[],cameraOff:fallback.cameraOff}:e.patch);
  }});entries.set(key,e);void e.receiver.connect({pkId:s.pkId,primaryId:s.primaryId,targetId});
  if(prior)prior[1].timer=setTimer(finish,8000);
 }};
 return {
  sync(s){closed=false;const ticket=++version,wanted=new Set(s.targets.map(id=>s.pkId+':'+id));
   for(const [key,e] of entries){if(wanted.has(key))continue;
    const bridge=s.gatheringId&&e.gatheringId===s.gatheringId&&s.targets.includes(e.targetId);
    if(!bridge)remove(key,e);
   }
   const pending=[...retiring].filter(x=>x.team).map(x=>x.task);
   if(pending.length)return Promise.allSettled(pending).then(()=>start(s,ticket));start(s,ticket);return Promise.resolve();
  },
  stop(options){for(const e of entries.values())void e.receiver.disconnect(options);},
  retry(s,targetId){for(const [key,e] of entries)if(key.startsWith(s.pkId+':')&&(!targetId||e.targetId===targetId))void e.receiver.connect({...s,targetId:e.targetId});},
  startAudio(){for(const e of entries.values())void e.receiver.startAudio();},
  diagnostics:()=>[...entries.values()].flatMap(e=>e.receiver.diagnostics()),
  dispose(){closed=true;++version;for(const e of entries.values())retire(e);entries.clear();return Promise.allSettled([...retiring].map(x=>x.task));}
 };
}

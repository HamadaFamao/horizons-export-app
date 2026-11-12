// Scheduling only: each elected task still acquires and verifies SQL ownership.
// Results and authority are never cached after the task settles.
const pending=new Map();
export function singleFlight(key,run){
 if(pending.has(key))return pending.get(key);
 const task=Promise.resolve().then(run).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
 pending.set(key,task);return task;
}

// Serialize distinct targets sharing one database owner. Never reuse another target's result.
const queues=new Map();
export function serialFlight(key,run){
 const previous=queues.get(key)||Promise.resolve();
 const task=previous.catch(()=>{}).then(run).finally(()=>{if(queues.get(key)===task)queues.delete(key);});
 queues.set(key,task);return task;
}


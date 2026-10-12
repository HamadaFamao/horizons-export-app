// UI scenario data only. No database function, RPC, RLS or privacy evaluator is faked.
// This fixture supplies decisions to exercise the consumer, not evidence of authorization.
let records={},held=false,fail=false,wrongViewer=false,denied=false,calls=0;
const pending=[];
export const identityLab={
 setRecords:value=>{records=value;},
 hide:id=>{records[id]={...records[id],visible:false};},
 remove:id=>{delete records[id];},
 holdNext:()=>{held=true;},failNext:()=>{fail=true;},wrongViewerNext:()=>{wrongViewer=true;},denyNext:()=>{denied=true;},
 release:()=>pending.splice(0).forEach(fn=>fn()),
 stats:()=>({calls,pending:pending.length}),
 source:viewerId=>({viewerId,async read(ids){
  calls++;const value={available:true,viewer_id:wrongViewer?'different-viewer':viewerId,
   identities:ids.filter(id=>records[id]).map(user_id=>({user_id,...records[user_id]}))};
  wrongViewer=false;
  if(denied){denied=false;throw Object.assign(Error('Synthetic identity session denial'),{status:403});}
  if(fail){fail=false;throw Error('Synthetic identity outage');}
  if(held){held=false;await new Promise(r=>pending.push(r));} // Intentionally ignores abort to test the consumer.
  return value;
 }}),
};
window.__identityLab=identityLab;

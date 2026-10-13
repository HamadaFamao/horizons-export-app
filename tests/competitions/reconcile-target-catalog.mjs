// Read-only metadata reconciliation. Never emits executable Production SQL.
import fs from 'node:fs';import assert from 'node:assert/strict';
const root='.vercel/competition-release/';
const live=JSON.parse(fs.readFileSync(root+'target-preflight/approved-catalog-20261013.json'));
const local=JSON.parse(fs.readFileSync(root+'target-rehearsal/catalog-delta-inputs.json'));
const key={defaults:x=>x.slice(0,3),indexes:x=>[x.schemaname,x.indexname],views:x=>x.slice(0,2),roles:x=>x.slice(0,1),memberships:x=>x.slice(0,2),schemas:x=>x.slice(0,1),functions:x=>x.slice(0,2),relations:x=>x.slice(0,2),policies:x=>[x.schemaname,x.tablename,x.policyname]};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);const changes=[],conflicts=[];const predicted=structuredClone(live);
for(const section of Object.keys(local.before)){
 if(same(local.before[section],local.after[section]))continue;
 if(section==='database'){if(!same(live[section],local.before[section]))conflicts.push({section,prior:local.before[section],target:live[section],next:local.after[section]});else predicted[section]=local.after[section];continue;}
 assert.ok(key[section],'Unknown catalog section '+section);
 const map=x=>new Map((x||[]).map(row=>[JSON.stringify(key[section](row)),row]));
 const before=map(local.before[section]),after=map(local.after[section]),target=map(live[section]);
 for(const id of new Set([...before.keys(),...after.keys()])){
  const b=before.get(id),a=after.get(id);if(same(a,b))continue;
  changes.push({section,id,operation:b===undefined?'add':a===undefined?'remove':'change'});
  if(!same(target.get(id),b)){conflicts.push({section,id,prior:b,target:target.get(id),next:a});continue;}
  if(a===undefined)target.delete(id);else target.set(id,a);
 }
 predicted[section]=[...target.values()];
}
const report={localOnly:true,readOnlyTarget:true,productionMutation:false,executableMigration:false,changes,conflicts,compatible:conflicts.length===0};
fs.writeFileSync(root+'target-rehearsal/reconciliation.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({changes:changes.length,conflicts:conflicts.map(c=>({section:c.section,id:c.id,prior:c.section==='database'?c.prior:undefined,target:c.section==='database'?c.target:undefined})),compatible:report.compatible}));
// The predicted object is diagnostic only: not canonically sorted/hashed and not a postcondition.
if(conflicts.length===0)fs.writeFileSync(root+'target-rehearsal/predicted-catalog-diagnostic.json',JSON.stringify(predicted));

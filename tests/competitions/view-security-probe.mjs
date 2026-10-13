import fs from 'node:fs';
import {viewSecurityFixture} from './view-security-fixture.mjs';
const out='docs/competitions/evidence/view-security-2026-10-13';fs.mkdirSync(out,{recursive:true});
let f;
try{
 f=await viewSecurityFixture();
 const errors=JSON.parse(fs.readFileSync('docs/competitions/evidence/a11-advisor-2026-10-13/wizard/local-advisors.json')).filter(x=>x.level==='ERROR');
 const results=[];
 for(const view of new Set(errors.map(x=>x.metadata.name))){
  const rows={};for(const name of [null,'ordinary','owner','editor','viewer'])rows[name??'anon']=await f.rest('/'+view+'?select=*&limit=10',name);
  results.push({view,rows});console.log(view,Object.fromEntries(Object.entries(rows).map(([k,r])=>[k,r.status===200?r.data.length:r.data.code])));
 }
 fs.writeFileSync(out+'/baseline-probe.json',JSON.stringify({localOnly:true,ids:f.ids,users:Object.fromEntries(Object.entries(f.users).map(([k,v])=>[k,v.id])),results},null,2)+'\n');
}catch(e){console.error(e.stack);process.exitCode=1;}finally{if(f)await f.stop();}

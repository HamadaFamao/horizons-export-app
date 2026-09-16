import fs from 'node:fs';
import crypto from 'node:crypto';
const live=JSON.parse(fs.readFileSync('.vercel/phase-a-cutover-readonly.json','utf8').replace(/^\uFEFF/,'')).rows[0].preflight;
const before=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
const differences=[];
for(const f of before){
 const current=live.functions.find(x=>x.schema===f.schema&&x.name===f.name&&x.args===f.args);
 if(!current||current.hash!==crypto.createHash('md5').update(f.definition).digest('hex')||current.anon!==f.anon||current.authenticated!==f.authenticated)differences.push({schema:f.schema,name:f.name,args:f.args,missing:!current});
}
const result={checkedAt:live.checked_at,compared:before.length,differences};
fs.writeFileSync('.vercel/phase-a-live-drift-result.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
if(differences.length)process.exitCode=1;

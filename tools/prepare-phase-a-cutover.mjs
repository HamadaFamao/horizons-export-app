import fs from 'node:fs';
import crypto from 'node:crypto';
const root='.vercel/phase-a-release';
fs.mkdirSync(root,{recursive:true});
const files=fs.readdirSync('supabase/migrations').filter(n=>/^\d+_phase_a_.*\.sql$/.test(n)).sort();
const manifest=[];
const chunks=["BEGIN;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='120s';"];
chunks.push(`DO $preflight$BEGIN
 IF EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE name LIKE 'phase_a_%') THEN
 RAISE EXCEPTION 'phase_a_already_started_review_migration_history'; END IF;
END $preflight$;`);
for(const [i,file] of files.entries()){
 const raw=fs.readFileSync('supabase/migrations/'+file,'utf8');
 if(!/^BEGIN;\s*$/im.test(raw)||!/COMMIT;\s*$/i.test(raw))throw new Error('Unexpected transaction wrapper: '+file);
 const body=raw.replace(/^BEGIN;\s*$/im,'').replace(/COMMIT;\s*$/i,'');
 const version=file.split('_')[0],name=file.slice(version.length+1,-4),tag=`$phase_history_${i}$`;
 if(raw.includes(tag))throw new Error('History delimiter collision');
 chunks.push(`-- ${file}\n${body}\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES('${version}','${name}',ARRAY[${tag}${raw}${tag}]);`);
 manifest.push({file,sha256:crypto.createHash('sha256').update(raw).digest('hex')});
}
chunks.push('COMMIT;\n');
fs.writeFileSync(root+'/cutover.sql',chunks.join('\n'));
fs.writeFileSync('docs/security-review/phase-a/migration-manifest-local.json',JSON.stringify({status:'local-only-not-deployed',migrations:manifest},null,2)+'\n');
console.log(`Prepared ${files.length}-migration atomic candidate; no SQL executed.`);

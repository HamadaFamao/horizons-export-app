import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const name='competition_identity_rest_authority',version='20261014061620',dir='docs/competitions/evidence/identity-rest-2026-10-14';
const source=fs.readFileSync('server/security/rest-candidate/'+version+'_'+name+'.sql','utf8');
assert.equal(createHash('sha256').update(source).digest('hex'),'1d137e82e952ad98a96e4fdb8771b5407046f3c8a0af7c94f53bfb48bf29f66a');
assert.ok(!source.includes('$identity_release_record$'));
const file=path.resolve('.vercel/competition-release/identity-migration-transaction.sql');
fs.writeFileSync(file,"begin;\n"+source+"\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('"+version+"','"+name+"',array[$identity_release_record$"+source+"$identity_release_record$]);\ncommit;\n");
const {stdout}=await promisify(execFile)(process.execPath,[path.join(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','query','--linked','--project-ref','wymywyrdahtahkfxxkkt','--file',file,'--output','json'],{windowsHide:true,timeout:60000,maxBuffer:1048576});
fs.writeFileSync(dir+'/migration-applied.json',JSON.stringify({version,name,sha256:createHash('sha256').update(source).digest('hex'),at:new Date().toISOString(),transport:'official Supabase CLI Management API, atomic transaction and migration receipt',result:stdout.trim()},null,2));console.log({name,version,applied:true});

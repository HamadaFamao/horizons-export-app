// LOCAL REHEARSAL ONLY. Immutable local bundles rebased onto approved target metadata.
// This compiler deliberately does not emit a Production migration.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {overlayTarget,targetMeta} from './target-structure.fixture.mjs';
import {verifyAdminBoundary} from '../../server/competitions/release-candidate/admin-boundary.mjs';
import {verifyMemberBoundary,memberLogins} from '../../server/security/release-candidate/member-boundary.mjs';
import {assertRuntimeMemberships,readRuntimeMemberships} from '../../server/competitions/release-candidate/role-management.mjs';
import {fingerprint,assertSQL,localGuard,catalogSQL} from '../../server/competitions/release-candidate/catalog.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const out='docs/competitions/evidence/weekly-defaults-2026-10-13';
const units=[
 ['server/competitions/release-candidate/complete-manifest.json','migrations'],
 ['server/security/local-candidate/management-session-manifest.json'],
 ['server/security/release-candidate/identity-rooms-manifest.json'],
 ['server/security/release-candidate/member-connections-manifest.json'],
 ['server/competitions/release-candidate/weekly-defaults-manifest.json']
].flatMap(([file,key])=>{const m=JSON.parse(fs.readFileSync(file)),dir=file.slice(0,file.lastIndexOf('/')+1);return (key?m[key]:[{file:m.file,sha256:m.sha256}]).map(x=>({file:dir+x.file,sha256:x.sha256}));});
const staffContract=JSON.parse(fs.readFileSync('server/competitions/local-candidate/staff-eligibility-contract.json'));
units.push({file:'server/competitions/local-candidate/staff-eligibility.sql',sha256:staffContract.bridgeSha256});
const viewsContract=JSON.parse(fs.readFileSync('server/competitions/local-candidate/staff-room-view-integration.json'));
units.push({file:'server/competitions/local-candidate/'+viewsContract.file,sha256:viewsContract.sha256});
const audit=[];
function compile(unit){
 const raw=fs.readFileSync(unit.file,'utf8');assert.equal(sha(raw),unit.sha256,'source hash mismatch');
 let sql=raw,checks=0,guards=0;
 sql=sql.replace(/do \$release_check\$ begin[\s\S]*?end \$release_check\$;/gi,()=>{checks++;return '-- Local archive fingerprint superseded by exact target rehearsal guard.';});
 sql=sql.replace(/do \$\$begin\s+if session_user\s*<>\s*'competition_test'[\s\S]{0,250}?end\s*\$\$;/gi,()=>{guards++;return '-- Outer local target rehearsal owns host/actor guard.';});
 sql=sql.replaceAll('set local role competition_test;','set local role postgres;');
 const mark='-- Preserve all existing role access, excluding the machine host. New roles require review.';
 if(sql.includes(mark)){
  const start=sql.indexOf(mark),end=sql.indexOf('revoke usage on schema public from public;',start);
  assert.ok(end>start);
  const roleNames=targetMeta().authority.roles.map(r=>r.name).concat('famo_competition_grant_host');
  sql=sql.slice(0,start)+'-- Preserve all currently observed target roles; restrict newly introduced runtime identities.\n'+roleNames.map(n=>'grant usage on schema public to "'+n.replaceAll('"','""')+'";').join('\n')+'\n'+sql.slice(end);
 }
 assert.ok(!sql.includes('competition_test'),'remaining fixture authority reference '+unit.file);
 if(unit.file.endsWith('competition_member_connections.sql')){
  const authGrant='grant usage on schema public,auth,famo_member_api to famo_identity_name_writer;';
  assert.equal(sql.split(authGrant).length,2);
  sql=sql.replace(authGrant,'grant usage on schema public,famo_member_api to famo_identity_name_writer;');
  const nameFunction=sql.match(/create function famo_member_api\.save_name\(p_name text\)[\s\S]*?end\$\$;/)?.[0];assert.ok(nameFunction);
  const actorFunction="create function famo_member_api.name_writer_actor() returns uuid language sql stable security definer set search_path='' as $$select auth.uid()$$;\nrevoke all on function famo_member_api.name_writer_actor() from public,anon,authenticated,service_role,famo_competition_read_login,famo_identity_login,famo_media_cleanup_login;\ngrant execute on function famo_member_api.name_writer_actor() to famo_identity_name_writer;\n";
  sql=sql.replace(nameFunction,()=>actorFunction+nameFunction.replaceAll('auth.uid()','famo_member_api.name_writer_actor()'));
  const transfer='alter function famo_member_api.save_name(text) owner to famo_identity_name_writer;';assert.equal(sql.split(transfer).length,2);
  sql=sql.replace(transfer,()=> 'grant famo_identity_name_writer to postgres with inherit false,set true;\ngrant create on schema famo_member_api to famo_identity_name_writer;\n'+transfer+'\nset local role famo_identity_name_writer;\nrevoke all on function famo_member_api.save_name(text) from public,anon,authenticated,service_role,famo_competition_read_login,famo_identity_login,famo_media_cleanup_login;\ngrant execute on function famo_member_api.save_name(text) to postgres with grant option;\nset local role postgres;\nrevoke create on schema famo_member_api from famo_identity_name_writer;\nrevoke famo_identity_name_writer from postgres granted by postgres;');
 }
 audit.push({...unit,archiveChecksRebased:checks,loopbackGuardsRelocated:guards,compiledSha256:sha(sql)});
 return sql;
}
export async function installTargetRehearsal(db,{report={localOnly:true,productionMutation:false,passed:false,units:audit}}={}){
  report.overlay=await overlayTarget(db);
  const c=await db.pool.connect();
  try{
   await c.query("begin;set local role postgres;set local search_path=public;set local lock_timeout='3s'");
   report.before=await fingerprint(c);
   const beforeCatalog=(await c.query(catalogSQL)).rows[0].value;
   report.installer=(await c.query('select current_user,session_user,(select rolsuper from pg_roles where rolname=current_user) superuser')).rows[0];assert.equal(report.installer.superuser,false);
   const all=[];
   for(const unit of units){const sql=compile(unit);all.push(sql);try{await c.query(sql);}catch(e){report.failureUnit=unit.file;report.failurePosition=e.position;if(e.position)report.failureStatement=sql.slice(Math.max(0,Number(e.position)-200),Number(e.position)+300);throw e;}}
   report.boundaries=[];
   report.boundaries.push(await verifyAdminBoundary(c,{allowInstallerManagement:true}));
   for(const login of Object.values(memberLogins))report.boundaries.push(await verifyMemberBoundary(c,login,{loginEnabled:false,allowInstallerManagement:true}));
   assertRuntimeMemberships(await readRuntimeMemberships(c,['famo_identity_name_writer']),[],{allowInstallerManagement:true});
   assert.equal((await c.query("select has_schema_privilege('famo_identity_name_writer','famo_member_api','CREATE') allowed")).rows[0].allowed,false);
   await c.query('savepoint membership_test;grant authenticated to famo_competition_read_login');
   await assert.rejects(()=>verifyMemberBoundary(c,memberLogins.read,{loginEnabled:false,allowInstallerManagement:true}));
   await c.query('rollback to savepoint membership_test');
   report.deniedUnexpectedMembership=true;
   report.after=await fingerprint(c);
   const afterCatalog=(await c.query(catalogSQL)).rows[0].value;
   fs.mkdirSync('.vercel/competition-release/target-rehearsal',{recursive:true});
   fs.writeFileSync('.vercel/competition-release/target-rehearsal/catalog-delta-inputs.json',JSON.stringify({before:beforeCatalog,after:afterCatalog}));
   const current=(await c.query("select p.oid::regprocedure::text signature,md5(pg_get_functiondef(p.oid)) body_md5,pg_get_userbyid(p.proowner) owner,p.proacl::text[] acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private','staff_fairness_lab')")).rows;
   report.preservedTargetAdditions=targetMeta().definitions.filter(f=>!['is_staff_member()'].includes(f.signature)).map(f=>{const found=current.find(x=>x.signature===f.signature);assert.equal(found?.body_md5,f.body_md5,'target definition overwritten '+f.signature);assert.equal(found.owner,f.owner,'target owner overwritten '+f.signature);assert.deepEqual([...(found.acl||[])].sort(),[...(f.acl||[])].sort(),'target grants overwritten '+f.signature);return f.signature;});
   fs.mkdirSync('.vercel/competition-release/target-rehearsal',{recursive:true});fs.writeFileSync('.vercel/competition-release/target-rehearsal/combined-local-only.sql','-- LOCAL REHEARSAL ONLY. NOT A PRODUCTION MIGRATION.\nbegin;\n'+localGuard+'\nset local role postgres;\n'+assertSQL(report.before,'target_rehearsal_predecessor')+'\n'+all.join('\n')+'\n'+assertSQL(report.after,'target_rehearsal_postcondition')+'\ncommit;\n');
   await c.query('commit');report.passed=true;
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 return report;
}

if(process.argv[1]?.replaceAll('\\','/').endsWith('/target-installer-rehearsal.mjs')){
 const report={localOnly:true,productionMutation:false,passed:false,units:audit};let fixture;
 try{fixture=await fullAuthFixture({a11FullComposition:true,initialCycleDate:'2030-01-07',installCompetition:db=>installTargetRehearsal(db,{report})});}
 catch(e){report.error={message:e.message,code:e.code,detail:e.detail,hint:e.hint};console.error(JSON.stringify(report.error));process.exitCode=1;}
 finally{await fixture?.stop();fs.writeFileSync(out+'/target-installer-rehearsal.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
}

// Deterministic triage of the retained full-composition advisor output; never suppress a finding.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pinnedA11Functions} from '../../server/security/local-candidate/install-a11-advisor.mjs';
const baselinePath='docs/competitions/evidence/a11-quality-2026-10-13/wizard/local-advisors.json';
const directory='docs/competitions/evidence/a11-advisor-2026-10-13';
const baseline=JSON.parse(fs.readFileSync(baselinePath)),after=JSON.parse(fs.readFileSync(directory+'/wizard/local-advisors.json'));
const counts=rows=>Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.level)).map(([k,v])=>[k,v.length]));
assert.deepEqual(counts(baseline),{ERROR:28,WARN:626});
const directTables=new Set(['profiles','user_bans','blocks','user_follows','wallets','staff_user_permissions','admin_role_permissions']);
const reviewedViews={
 v_users_admin:['retained_guard_verified','Existing require_user_management_access gates Auth email and legacy photos. Real Data API denies anon/ordinary/unprivileged Staff; allows authorized actor and immediately denies revoked capability/active ban. No private object references are joined.'],
 v_user_profile_with_wallet:['retained_guard_verified','A11 intentionally uses owner context and security_barrier for private self fields. Data API proves auth.uid binding and cross-account exclusion. Converting to invoker would break accepted hydration/Staff policy lookups.'],
 v_staff_users:['fixed_access_warning_retained','Revoked anonymous access and all client mutations; authenticated read requires own row or the existing is_staff_member predicate, matching the existing staff_user_permissions read policy. Static owner-context warning remains. Not a new Staff capability model.'],
 v_user_profile_public:['retained_contract_source_review','Accepted public projection/derived badges and quality_can_read_profile; no famo_identity join or private object key. Broad legacy profile visibility remains its existing contract, not the private-image authorization contract.'],
 v_profiles_discover:['legacy_surface_review_required','Quality-gated legacy Discover projection; not used by the new private-image reader. Broad discovery/account-visibility audit is separate and remains open. No private media reference is written into avatar_url.'],
 vw_discover:['legacy_surface_review_required','Quality-gated legacy Discover projection; no private-image reference. Block/deletion semantics for global legacy discovery remain an external review item.'],
 v_posts_with_stats:['legacy_surface_review_required','Existing shared_post_visible predicate protects post rows; owner-context profile join/legacy avatar disclosure requires separate Posts review. Not exercised by Wizard.'],
 v_live_room_messages:['legacy_surface_review_required','Existing room_admission_access guard and security_barrier; owner-context profile join/legacy avatar disclosure requires separate Rooms review. Not exercised by Wizard.'],
 v_active_vip:['legacy_surface_review_required','Legacy public entitlement projection overlaps fields in the accepted public profile contract, but has independent row visibility. No private media join; not a VIP grant or Wizard path.'],
};
const ledger=baseline.map((finding,index)=>{
 const n=finding.metadata.name;let disposition,reason,scope='other application surfaces';
 if(finding.name==='rls_disabled_in_public'&&n==='counters'){
  disposition='fixed_local';scope='legacy profile allocator adjacency';reason='Confirmed anonymous write and old RPC before fix. Enable RLS, revoke all client table grants and old RPC execute. Actual profile_id_seq and signup remain unchanged and tested.';
 }else if(finding.name==='function_search_path_mutable'&&pinnedA11Functions.includes(n)){
  disposition='fixed_local';scope='A11 profile triggers / Staff reader dependency';reason='Pin pg_catalog, public, pg_temp with public CREATE denied to client roles; preserve body, owner, execute grants and SECURITY DEFINER status. Reproduced and rejected temp-table shadow for Staff helper.';
 }else if(finding.level==='ERROR'){
  [disposition,reason]=reviewedViews[n]??['legacy_surface_review_required','Owner-context view in another feature. Source definition and grants recorded below; access model was not changed or declared safe. Broad Room/Gift/Agency/Finance visibility requires its own compatibility audit.'];
  scope=['v_users_admin','v_user_profile_with_wallet','v_user_profile_public','v_staff_users'].includes(n)?'A11 identity / Admin reader':'legacy display adjacency';
 }else if(finding.categories.includes('PERFORMANCE')){
  disposition='performance_deferred';scope=directTables.has(n)?'A11 / identity dependency':'other or legacy tables';
  reason='Performance advice, not evidence of granted access. No observed bottleneck in this bounded local flow. Policy consolidation/InitPlan/index removal deferred; preserve accepted OR semantics, column grants and constraints. This is not a security clearance of these policies.';
 }else if(finding.name==='rls_policy_always_true'&&n==='profiles'){
  disposition='retained_guard_verified';scope='A11 Staff profile edit';
  reason='WITH CHECK true is paired with restrictive Staff USING, A11 column grants and protected-field triggers. Real API permits existing Staff presentation edit and denies ordinary cross-user, role/VIP/identity writes. Do not replace existing Staff authority.';
 }else if(finding.name==='function_search_path_mutable'&&n==='next_profile_id'){
  disposition='client_path_closed_warning_retained';scope='unused legacy allocator';
  reason='Function body retained for server compatibility, but PUBLIC/anon/authenticated execute and underlying table grants revoked. Search-path warning remains; production allocator is profile_id_seq.';
 }else if(finding.name==='extension_in_public'){
  disposition='provider_extension_review_deferred';reason='Archived pg_trgm placement. Relocation needs dependency/provider verification outside this local integration; no extension version or schema change performed.';
 }else{
  disposition='security_review_deferred';reason='Outside the tested Wizard/private-avatar dependency path. Mutable lookup or permissive policy remains a Security follow-up; no blanket false-positive claim. Legacy photo-table findings do not describe the separate private Storage service.';
 }
 return {index:index+1,...finding,scope,disposition,reason,stillReported:after.some(a=>a.cache_key===finding.cache_key)};
});
assert.equal(ledger.length,654);
const support=JSON.parse(fs.readFileSync('tests/competitions/a11-archive/cloud-support.json'));
const errors=ledger.filter(x=>x.level==='ERROR').map(x=>({...x,sourceView:support.types.views.find(v=>v.name===x.metadata.name)??null}));
const remainingKeys=new Set(after.map(x=>x.cache_key));
const output={localOnly:true,baseline:{path:baselinePath,sha256:createHash('sha256').update(fs.readFileSync(baselinePath)).digest('hex'),counts:counts(baseline)},
 after:{path:directory+'/wizard/local-advisors.json',counts:counts(after),identityFindings:after.filter(x=>x.metadata.schema==='famo_identity').length},
 byRule:Object.fromEntries(Object.entries(Object.groupBy(ledger,x=>x.name)).map(([k,v])=>[k,v.length])),
 dispositions:Object.fromEntries(Object.entries(Object.groupBy(ledger,x=>x.disposition)).map(([k,v])=>[k,v.length])),
 removed:baseline.filter(x=>!remainingKeys.has(x.cache_key)).map(x=>x.cache_key),
 newFindings:after.filter(x=>!baseline.some(b=>b.cache_key===x.cache_key)),
 limitations:['Archived metadata, not current Production audit','Local role inventory affects performance finding multiplicity','Deferred does not mean safe','Private Storage runs in its own actual local provider; archived legacy storage policies are structural evidence only'],
 ledger,errors};
assert.deepEqual(counts(after),{ERROR:27,WARN:620});
assert.equal(output.newFindings.length,0);
assert.equal(output.removed.length,7);
fs.writeFileSync(directory+'/triage.json',JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({baseline:output.baseline.counts,after:output.after.counts,dispositions:output.dispositions,removed:output.removed,newFindings:output.newFindings.length},null,2));

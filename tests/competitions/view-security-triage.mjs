import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const root='docs/competitions/evidence/view-security-2026-10-13';
const baselinePath='docs/competitions/evidence/a11-advisor-2026-10-13/wizard/local-advisors.json';
const baseline=JSON.parse(fs.readFileSync(baselinePath)),after=JSON.parse(fs.readFileSync(root+'/wizard/local-advisors.json'));
const scope=JSON.parse(fs.readFileSync('server/security/local-candidate/view-disclosure-scope.json'));
const probe=JSON.parse(fs.readFileSync(root+'/after-probe.json'));
const counts=rows=>Object.fromEntries(Object.entries(Object.groupBy(rows,x=>x.level)).map(([k,v])=>[k,v.length]));
const reasons={
 v_users_admin:'Retained A11 require_user_management_access, owner context and security_barrier. Auth email/photo reader denies guest, ordinary and unprivileged Staff, grants current approved capability, and denies after revocation/refresh. Static auth_users_exposed also retained; no universal safety claim.',
 v_user_profile_with_wallet:'Retained self-only auth.uid and Quality gate. Owner context is intentional for private self columns and existing policy dependencies; converting to invoker would break the accepted A11 contract.',
 v_user_profile_public:'Retained approved public projection/derived badges with Quality filter and barrier. This is the legacy public-profile contract, not the private-avatar authorization contract. No private object key joins.',
 v_staff_users:'Retained previous checkpoint guard: current Staff/self reader and no anonymous or client write grants. No new Staff capability invented.',
 v_profiles_discover:'Retained existing Quality-browse/complete and is_blocked predicates. No uncovered row bypass in tested Quality cases. Legacy discovery privacy/deletion/block semantics remain the accepted existing model; this review is not a global privacy clearance.',
 v_user_agency:'Preserved public Family badge; now active/unbanned Family and A11 Quality-visible subject only. Owner context preserves public badge use despite private membership RLS.',
 v_agencies_with_members_count:'Staff or Family owner only, using existing is_staff_member predicate. Exact active member count retained; outsiders no longer see ban reasons and management fields.',
 v_agency_chat_map:'Authenticated existing chat_role required; mapping uses the actual chat agency_id rather than all Families owned by the same legacy agent. Same-owner historical Family regression tested. Owner context is intentionally retained because agency_chats policies refer back to this map; blindly making it invoker would recurse. Real API membership loss/rejoin tested.',
 v_posts_with_stats:'Existing shared_post_visible row gate, privacy/block and aggregate semantics preserved. Identity now comes from approved A11 public projection, hiding Quality-ineligible names/avatars.',
 v_live_room_messages:'Existing room_admission_access and deleted-message gate retained. Identity joins now use the A11 public reader.',
 v_active_vip:'Invoker plus A11 public reader closes the alternative Quality bypass. No entitlement or VIP grant changes.',
 v_active_recharge_agents_dropdown:'Invoker and authenticated read-only privileges enforce the existing own-agent RLS. Private contact no longer anonymous/outsider-readable. Existing contact-free agent RPC remains usable.',
 v_live_room_participants:'Invoker and approved identity source restore existing room visibility RLS; anonymous access removed. Public-room roster access retains existing policy (not changed to Gift admission semantics).',
 v_live_room_mic_requests:'Invoker and approved identity source restore existing room visibility RLS; anonymous access removed. Existing policies still permit registered viewers to inspect requests/notes of active public rooms, including locked rooms. Restricting notes further needs its own Product decision.',
 vw_discover:'Invoker preserves Quality filter and now also applies original profile column grants/RLS.',
 v_gift_catalog:'Public active catalog, invoker and read-only client grants; positive guest/member reads tested.',
 v_active_gift_catalog:'Public active catalog, invoker and read-only client grants; positive guest/member reads tested.',
};
for(const name of scope.invoker)if(!reasons[name])reasons[name]='Invoker, read-only authenticated grants, and existing room_admission_access for history/ranking. Added restrictive base-event SELECT policy prevents permissive OR policies from reopening history. Explicit admission filters protect room/seat aggregates. No event/settlement mutation.';
const ledger=baseline.filter(x=>x.level==='ERROR').map(f=>{
 const data=probe.results.find(p=>p.view===f.metadata.name);assert.ok(data);assert.ok(reasons[f.metadata.name]);
 return {...f,disposition:scope.invoker.includes(f.metadata.name)?'fixed_invoker_local':scope.owner.includes(f.metadata.name)?'guard_hardened_owner_context_retained':'accepted_reader_retained_tested',
  stillReported:after.some(a=>a.cache_key===f.cache_key),reason:reasons[f.metadata.name],
  localAccess:Object.fromEntries(Object.entries(data.rows).map(([role,r])=>[role,{status:r.status,...(r.status===200?{rows:r.data.length}:{code:r.data.code})}]))};
});
assert.equal(ledger.length,27);assert.equal(after.filter(x=>x.level==='ERROR').length,11);
const otherBefore=baseline.filter(x=>x.level!=='ERROR'),otherAfter=after.filter(x=>x.level!=='ERROR');
const output={localOnly:true,archivedBaselineNotProduction:true,baseline:{path:baselinePath,sha256:createHash('sha256').update(fs.readFileSync(baselinePath)).digest('hex'),counts:counts(baseline)},after:{counts:counts(after)},
 removed:baseline.filter(x=>!after.some(y=>x.cache_key===y.cache_key)).map(x=>({name:x.name,entity:x.metadata.name,level:x.level})),
 newFindings:after.filter(x=>!baseline.some(y=>x.cache_key===y.cache_key)),
 nonErrorChanges:{before:otherBefore.length,after:otherAfter.length},ledger,
 boundaries:['No Cloud query/migration/deployment or real data.','No Gift settlement, economy, VIP, Staff capability, private media or Auth function body changed.','Global client broadcast quarantined; trusted public feed and server Realtime authorization remain absent. Older clients are not revoked by a UI patch.','Mic-note access and broader legacy public discovery/privacy remain separate contracts.','Internal lr_ room Broadcast is still configured without private:true in source; actual provider authorization is unverified and is not proved by SQL/Data API RLS.','No actual Realtime transport, physical device, or paid send evidence.','Retained owner-context warnings were not suppressed; only tested caller paths are verified.']};
fs.writeFileSync(root+'/triage.json',JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({before:output.baseline.counts,after:output.after.counts,removed:output.removed.length,newFindings:output.newFindings.length,reviewed:ledger.length}));

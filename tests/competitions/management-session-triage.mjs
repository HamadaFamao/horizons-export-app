import fs from 'node:fs';import assert from 'node:assert/strict';
const root='docs/competitions/evidence/management-session-2026-10-13/';
const before=JSON.parse(fs.readFileSync(root+'advisors-before.json')),after=JSON.parse(fs.readFileSync(root+'advisors-after.json'));
const results=JSON.parse(fs.readFileSync(root+'results.json'));assert.equal(results.complete,true);
const dispositions={
 v_users_admin:['session_guard_added','Existing live user-management capability plus new session/account guard; only authorized users can read email/photo projection. Auth join warning remains.'],
 v_staff_users:['session_guard_added','Existing Staff/self rule preserved; new session/account guard closes logged-out, blocked or deleted Staff reads.'],
 v_agencies_with_members_count:['session_guard_added','Existing Family owner/Staff rule and member aggregate preserved; new session/account guard.'],
 v_user_profile_with_wallet:['existing_guard_retained','Self-only trusted reader, Quality gate, security barrier. Broader role/column grants would defeat A11 private projection.'],
 v_user_profile_public:['existing_guard_retained','Existing Quality-filtered public projection and derived badges; no private object-key join. Not a general block/deletion privacy redesign.'],
 v_profiles_discover:['existing_guard_retained','Existing Quality browse/complete and blocked-subject exclusion. Broader legacy discovery semantics remain separate review.'],
 v_user_agency:['existing_guard_retained','Public active/unbanned Family badge with Quality-visible subject; membership table stays private.'],
 v_agency_chat_map:['existing_guard_retained','Existing current membership/chat_role gate, correct agency mapping and no recursion through agency_chats RLS.'],
 v_posts_with_stats:['existing_guard_retained','Existing visible-post/privacy/block predicate and approved profile projection; aggregate semantics preserved.'],
 v_live_room_messages:['existing_guard_retained','Existing room admission and nondeleted-message gate, approved profile projection.']
};
const count=rows=>Object.fromEntries(['ERROR','WARN','INFO'].map(level=>[level,rows.filter(x=>x.level===level).length]));
const key=x=>x.cache_key;assert.deepEqual(before.map(key).sort(),after.map(key).sort());
const ledger=after.filter(x=>x.level==='ERROR').map(f=>{assert.ok(dispositions[f.metadata.name]);const [disposition,reason]=dispositions[f.metadata.name];return {finding:f.name,entity:f.metadata.name,cache_key:f.cache_key,disposition,reason,releaseDisposition:'Requires explicit target review; static finding retained, not waived.'};});
assert.equal(ledger.length,11);
const result={localOnly:true,countsBefore:count(before),countsAfter:count(after),added:[],removed:[],ledger,
 coverage:'Real local GoTrue/PostgREST and synthetic rows. Seven unchanged flagged views and three hardened management views exercised. No live Production access.',
 limits:['No blanket clearance of legacy public profile/discovery privacy, unrelated RPC/table paths or in-flight response cancellation.','Owner-context warnings remain visible; no linter suppression or broad underlying grants.']};
fs.writeFileSync(root+'triage.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({before:result.countsBefore,after:result.countsAfter,reviewed:ledger.length}));

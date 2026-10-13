// One selected account, database-operator release step. No HTTP handler or connection creation.
import assert from 'node:assert/strict';
const key='weekly-gift-settings-200152-v1';
const permissions=Object.freeze({can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:false,can_review_competition_results:false});
const columns=Object.keys(permissions);
export async function assignSettingsAdmin(client) {
 let open=false;
 try {
  await client.query("begin isolation level read committed;set local lock_timeout='3s';set local statement_timeout='10s'");
  open=true;
  const actor=(await client.query("select session_user::text,current_user::text,nullif(current_setting('request.jwt.claim.sub',true),'') claim_sub,nullif(current_setting('request.jwt.claims',true),'') claims")).rows[0];
  assert.equal(actor.session_user,'postgres','competition_assignment_operator_required');
  assert.equal(actor.current_user,'postgres','competition_assignment_operator_required');
  assert.equal(actor.claim_sub,null,'competition_assignment_no_impersonation');
  assert.equal(actor.claims,null,'competition_assignment_no_impersonation');
  // Include absent override/ban rows and prevent simultaneous account deletion/role changes.
  await client.query('lock table public.staff_user_permissions,public.user_bans in share row exclusive mode');
  const targets=(await client.query("select p.id,p.staff_role,p.is_blocked,a.deleted_at,(a.banned_until is not null and a.banned_until>clock_timestamp()) auth_banned,public.is_admin(p.id) admin,exists(select 1 from public.user_bans b where b.user_id=p.id and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp())) banned from public.profiles p join auth.users a on a.id=p.id where p.profile_id=200152 for update of p for share of a")).rows;
  assert.equal(targets.length,1,'competition_assignment_target_missing_or_ambiguous');
  const t=targets[0];
  assert.ok(t.staff_role==='manager'&&t.admin===true&&!t.is_blocked&&!t.deleted_at&&!t.banned&&!t.auth_banned,'competition_assignment_target_ineligible');
  const before=(await client.query('select to_jsonb(s) value from public.staff_user_permissions s where user_id=$1',[t.id])).rows[0]?.value;
  assert.ok(before,'competition_assignment_existing_overrides_required');
  const expected=JSON.stringify(permissions);
  const receipt=(await client.query('select * from famo_competition_admin.settings_assignments where assignment_key=$1 for update',[key])).rows[0];
  if(receipt){
   assert.equal(receipt.target_user_id,t.id,'competition_assignment_identity_conflict');
   assert.deepEqual(receipt.permissions,permissions,'competition_assignment_context_conflict');
   assert.ok(columns.every(c=>before[c]===permissions[c]),'competition_assignment_revoked_or_changed');
   await client.query('commit');open=false;return {profileId:200152,alreadyApplied:true,permissions};
  }
  assert.ok(columns.every(c=>before[c]===null),'competition_assignment_existing_capabilities_conflict');
  await client.query('update public.staff_user_permissions set can_view_competitions=true,can_manage_competitions=true,can_publish_competitions=false,can_review_competition_results=false,updated_at=clock_timestamp(),updated_by=null where user_id=$1',[t.id]);
  const after=(await client.query('select to_jsonb(s) value from public.staff_user_permissions s where user_id=$1',[t.id])).rows[0].value;
  const unchanged=x=>Object.fromEntries(Object.entries(x).filter(([k])=>![...columns,'updated_at','updated_by'].includes(k)));
  assert.deepEqual(unchanged(after),unchanged(before),'competition_assignment_unrelated_permission_changed');
  await client.query('insert into famo_competition_admin.settings_assignments(assignment_key,target_user_id,profile_id,permissions,database_actor) values($1,$2,200152,$3::jsonb,session_user)',[key,t.id,expected]);
  await client.query('commit');open=false;return {profileId:200152,alreadyApplied:false,permissions};
 } catch(e){if(open)await client.query('rollback');throw e;}
}

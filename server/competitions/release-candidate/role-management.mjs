import assert from 'node:assert/strict';
// A non-superuser PostgreSQL 17 creator retains role management only.
// No SET/INHERIT path is permitted from that management membership.
export function assertRuntimeMemberships(rows,expected=[],{allowInstallerManagement=false}={}){
 const runtime=rows.filter(row=>{
  if(allowInstallerManagement&&row.member==='postgres'){
   assert.equal(row.admin_option,true,'installer admin option');
   assert.equal(row.inherit_option,false,'installer must not inherit');
   assert.equal(row.set_option,false,'installer temporary SET must be revoked');
   return false;
  }
  return true;
 });
 assert.deepEqual(runtime,expected);
}
export async function readRuntimeMemberships(c,roles){
 return (await c.query('select pg_get_userbyid(roleid) role,pg_get_userbyid(member) member,admin_option,inherit_option,set_option from pg_auth_members where member=any($1::regrole[]) or roleid=any($1::regrole[]) order by 1,2',[roles])).rows;
}

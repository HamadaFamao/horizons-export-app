import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
const out='docs/competitions/evidence/management-session-2026-10-13';fs.mkdirSync(out,{recursive:true});
let f;const results=[];
try {
 f=await fullAuthFixture({a11FullComposition:true,installCompetition:installCompletePackage});
 const sessions={};for(const n of ['owner','editor']){const r=await f.auth('/token?grant_type=password',{data:f.credentials[n]});assert.equal(r.status,200);sessions[n]=r.data;}
 const q=(s,p)=>f.db.pool.query(s,p);
 await q("insert into agencies(name,owner_user_id,is_active,ban_reason) values('Synthetic managed family',$1,true,'SYNTHETIC_PRIVATE_REASON')",[f.users.owner.id]);
 await q('insert into staff_user_permissions(user_id,can_manage_users) values($1,true)',[f.users.editor.id]);
 const read=async(view,actor)=>{const r=await fetch(f.restURL+'/'+view+'?select=*',{headers:{Authorization:'Bearer '+sessions[actor].access_token}});const data=await r.json();return {status:r.status,rows:Array.isArray(data)?data.length:null,code:data.code};};
 for(const v of ['v_users_admin','v_staff_users','v_agencies_with_members_count'])results.push({phase:'active',view:v,result:await read(v,'editor')});
 const logout=await f.auth('/logout',{token:sessions.owner.access_token,method:'POST'});assert.equal(logout.status,204);
 results.push({phase:'provider_logout_old_access_token',view:'v_users_admin',result:await read('v_users_admin','owner')});
 await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[f.users.editor.id]);
 results.push({phase:'soft_deleted_account',view:'v_users_admin',result:await read('v_users_admin','editor')});
 await q('update auth.users set deleted_at=null where id=$1',[f.users.editor.id]);
 await q('update profiles set is_blocked=true where id=$1',[f.users.editor.id]);
 for(const v of ['v_users_admin','v_staff_users','v_agencies_with_members_count'])results.push({phase:'blocked_account',view:v,result:await read(v,'editor')});
 const names=JSON.parse(fs.readFileSync('docs/competitions/evidence/admin-connection-2026-10-13/advisors-after.json')).filter(x=>x.level==='ERROR').map(x=>x.metadata.name);
 const views=(await q("select relname name,pg_get_viewdef(oid) definition,reloptions options,relacl::text[] acl from pg_class where relnamespace='public'::regnamespace and relname=any($1::text[]) order by relname",[names])).rows;
 fs.writeFileSync(out+'/baseline-probe.json',JSON.stringify({localOnly:true,sourceCheckpoint:'803396866ef6116ba0df135e653ec6c26c801a93',results,views},null,2)+'\n');
 console.log(JSON.stringify(results,null,2));
}finally{await f?.stop();}

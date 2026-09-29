import fs from 'node:fs';import assert from 'node:assert/strict';
export async function musicCases({sql,uid,bids}){
 let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};const bid=bids[0],qa=uid(1),guest=uid(2),normal=uid(90);
 const other="select md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' order by p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private') and p.prokind='f' and p.proname<>'broadcast_music_allowed'";
 const security="select md5(string_agg(c.relrowsecurity::text||c.relforcerowsecurity::text||coalesce(c.relacl::text,''),'' order by c.oid)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and c.relkind='r'";
 const before=await sql(other),acl=await sql(security);
 await sql("update famo_private.broadcast_config set classic_public_enabled=true,qa_creation_only=false,creation_enabled=true");
 const allowed=(a=qa,b=bid)=>sql("select famo_private.broadcast_music_allowed('"+b+"','"+a+"')");
 eq(await allowed(),'f');
 const migration=fs.readFileSync('supabase/migrations/20260929090707_broadcast_music_entitlement_decoupling.sql','utf8');
 await assert.rejects(()=>sql(migration.replace('06546b6ca3770f8b567de58c4eb11713','00000000000000000000000000000000')),/music_entitlement_provenance_mismatch/);checks++;
 await sql(migration);eq(await allowed(),'t');eq(await sql(other),before);eq(await sql(security),acl);
 for(const [field,value] of [['music_qa_enabled','false'],['qa_creation_only','true'],['qa_creation_only','false']]){await sql('update famo_private.broadcast_config set '+field+'='+value);eq(await allowed(),'f');}
 await sql('update famo_private.broadcast_config set music_qa_enabled=true');eq(await allowed(),'t');
 const deny=async(change,restore,a=qa)=>{await sql(change);eq(await allowed(a),'f');await sql(restore);};
 await deny("update famo_private.broadcast_qa_accounts set expires_at=now()-interval '1 second' where user_id='"+qa+"'","update famo_private.broadcast_qa_accounts set expires_at='infinity' where user_id='"+qa+"'");
 await deny("update public.profiles set is_blocked=true where id='"+qa+"'","update public.profiles set is_blocked=false where id='"+qa+"'");
 for(const field of ['media_suspended','mic_blocked'])await deny("update famo_private.broadcast_members set "+field+"=true where broadcast_id='"+bid+"' and user_id='"+qa+"'","update famo_private.broadcast_members set "+field+"=false where broadcast_id='"+bid+"' and user_id='"+qa+"'");
 await deny("update famo_private.broadcasts set host_away=true where id='"+bid+"'","update famo_private.broadcasts set host_away=false where id='"+bid+"'");
 await deny("update famo_private.broadcasts set stage_presentation='{}' where id='"+bid+"'","update famo_private.broadcasts set stage_presentation='{\"mode\":\"classic\"}' where id='"+bid+"'");
 eq(await allowed(guest),'f');
 await sql("insert into famo_private.broadcast_members(broadcast_id,user_id,role,admitted,moderator,seat,joined_at) values('"+bid+"','"+guest+"','guest',true,true,1,now()) on conflict(broadcast_id,user_id) do update set role='guest',admitted=true,moderator=true,seat=1,joined_at=now()");eq(await allowed(guest),'t');
 await deny("update famo_private.broadcast_members set moderator=false where broadcast_id='"+bid+"' and user_id='"+guest+"'","update famo_private.broadcast_members set moderator=true where broadcast_id='"+bid+"' and user_id='"+guest+"'",guest);
 eq(await sql("select famo_private.broadcast_classic_allowed('"+normal+"')"),'f');
 await sql("insert into public.profiles(id,profile_id,name,avatar_url,is_blocked) values('"+normal+"',90,'Normal','photo',false)");eq(await sql("select famo_private.broadcast_classic_allowed('"+normal+"')"),'t');eq(await allowed(normal),'f');eq(await sql("select famo_private.live_pk_enabled('"+normal+"')"),'f');eq(await sql("select famo_private.live_pk_team_enabled('"+normal+"')"),'f');
 eq(await sql("select bool_and(not has_function_privilege(r,'famo_private.broadcast_music_allowed(uuid,uuid)','execute')) from unnest(array['anon','authenticated','service_role']) r"),'t');
 eq(await sql("select classic_public_enabled and not qa_creation_only and creation_enabled from famo_private.broadcast_config"),'t');
 console.log('PASS '+checks+' Music entitlement/isolation checks; other functions/ACL/RLS unchanged');
}

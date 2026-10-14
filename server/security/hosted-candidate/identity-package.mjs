// Isolated app-schema candidate. No connection or automatic deployment.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const read=file=>fs.readFileSync(new URL('../local-candidate/'+file,import.meta.url),'utf8');
const member=fs.readFileSync(new URL('../release-candidate/20261013155447_competition_member_connections.sql',import.meta.url),'utf8');
function memberFunction(name){const start=member.indexOf('create function famo_member_api.'+name+'(');assert.ok(start>=0);const end=member.indexOf('end$$;',start);assert.ok(end>start);return member.slice(start,end+6);}
export const identityCandidateFile='20261014005821_competition_identity_hosted_candidate.sql';
export function identityCandidateSQL(){
 const preflight=`-- Candidate only: no buckets, credentials, users, profile backfill or lifecycle changes.
do $preflight$ begin
 if to_regnamespace('famo_identity') is not null or to_regnamespace('famo_member_api') is not null then raise exception 'identity_namespace_conflict';end if;
 if exists(select 1 from pg_roles where rolname in('famo_identity_host','famo_identity_gc','famo_identity_login','famo_media_cleanup_login')) then raise exception 'identity_role_conflict';end if;
 if not exists(select 1 from pg_proc where oid='famo_private.quality_complete(uuid)'::regprocedure and md5(pg_get_functiondef(oid))='841d2322fd57f28e9cee1e8fe323d879' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}') then raise exception 'identity_quality_predecessor_drift';end if;
end $preflight$;
`;
 const setup=`
create role famo_identity_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
create role famo_media_cleanup_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
alter role famo_identity_login set search_path=pg_catalog;
alter role famo_media_cleanup_login set search_path=pg_catalog;
alter role famo_identity_login set statement_timeout='10s';
alter role famo_media_cleanup_login set statement_timeout='10s';
alter role famo_identity_login set idle_in_transaction_session_timeout='15s';
alter role famo_media_cleanup_login set idle_in_transaction_session_timeout='15s';
create schema famo_member_api authorization postgres;
revoke all on schema famo_member_api from public,anon,authenticated,service_role;
create table famo_member_api.commit_checks(id uuid primary key default gen_random_uuid(),login text not null,actor uuid,session_id uuid,expires_at timestamptz);
alter table famo_member_api.commit_checks enable row level security;
revoke all on famo_member_api.commit_checks from public,anon,authenticated,service_role;
`;
 const request=`
create function famo_member_api.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; allowed text[];
begin
 if session_user<>'famo_identity_login' then raise exception 'member_connection_denied' using errcode='42501';end if;
 if p_op is null or p_input is null or jsonb_typeof(p_input)<>'object' or p_series is null then raise exception 'member_request_invalid' using errcode='22023';end if;
 allowed:=case p_op when 'identities' then array['cycle','mode'] when 'avatar_object' then array['cycle','mode','target','asset'] when 'owner_avatar_object' then array['asset'] when 'visibility' then array[]::text[] when 'set_visibility' then array['audience','display'] when 'avatar' then array[]::text[] when 'begin_upload' then array['key','expected','inputSha','sha'] when 'finish_upload' then array['key','asset'] when 'delete_avatar' then array['key','expected'] else null end;
 if allowed is null then raise exception 'member_operation_denied' using errcode='42501';end if;
 if p_input-allowed<>'{}'::jsonb then raise exception 'member_request_invalid' using errcode='22023';end if;
 perform famo_member_api.check_access(session_user,p_actor,p_session,p_exp);
 if p_op='identities' then result:=famo_identity.read_identities(p_series,(p_input->>'cycle')::uuid,p_input->>'mode');
 elsif p_op='avatar_object' then result:=famo_identity.read_avatar_object(p_series,(p_input->>'cycle')::uuid,p_input->>'mode',(p_input->>'target')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='owner_avatar_object' then result:=famo_identity.read_my_avatar_object((p_input->>'asset')::uuid);
 elsif p_op='visibility' then result:=famo_identity.my_visibility();
 elsif p_op='set_visibility' then result:=famo_identity.set_visibility(p_input->>'audience',p_input->>'display');
 elsif p_op='avatar' then result:=famo_identity.my_avatar();
 elsif p_op='begin_upload' then result:=famo_identity.begin_avatar_upload((p_input->>'key')::uuid,(p_input->>'expected')::uuid,p_input->>'inputSha',p_input->>'sha');
 elsif p_op='finish_upload' then result:=famo_identity.finish_avatar_upload((p_input->>'key')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='delete_avatar' then result:=famo_identity.delete_avatar((p_input->>'key')::uuid,(p_input->>'expected')::uuid);
 end if;
 insert into famo_member_api.commit_checks(login,actor,session_id,expires_at) values(session_user,p_actor,p_session,p_exp);
 return result;
end$$;
`;
 const grants=`
create constraint trigger member_commit_check after insert on famo_member_api.commit_checks deferrable initially deferred for each row execute function famo_member_api.commit_check();
revoke all on all functions in schema famo_member_api from public,anon,authenticated,service_role,famo_identity_login,famo_media_cleanup_login;
grant usage on schema famo_member_api to famo_identity_login,famo_media_cleanup_login;
grant execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_identity_login;
grant execute on function famo_member_api.cleanup(text,uuid) to famo_media_cleanup_login;
`;
 return preflight+read('20261012210612_competition_identity_local_candidate.sql')+'\n'+read('20261012213031_competition_private_storage_local_candidate.sql')+'\n'+read('20261012221205_private_avatar_profile_quality_local_candidate.sql')+'\n'+read('20261012223658_private_quality_wizard_owner_read_local_candidate.sql')+'\n'+setup+memberFunction('check_access').replace("'famo_competition_read_login',",'')+'\n'+memberFunction('commit_check')+'\n'+request+memberFunction('cleanup')+'\n'+grants;
}
export function materializeIdentityCandidate(){
 const sql=identityCandidateSQL();fs.writeFileSync(new URL(identityCandidateFile,import.meta.url),sql);
 return {file:identityCandidateFile,sha256:createHash('sha256').update(sql).digest('hex'),bytes:Buffer.byteLength(sql)};
}
export async function installIsolatedIdentityCandidate(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const sql=fs.readFileSync(new URL(identityCandidateFile,import.meta.url),'utf8');
 assert.equal(sql,identityCandidateSQL(),'identity_materialized_candidate_drift');
 const c=await db.pool.connect();
 try{await c.query("begin;set local role postgres;set local lock_timeout='3s';set local statement_timeout='15s'");await c.query(sql);await c.query('commit');}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

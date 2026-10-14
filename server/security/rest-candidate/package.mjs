// Supported HTTP-only authority candidate. Importing this module has no side effects.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {identityCandidateSQL} from '../hosted-candidate/identity-package.mjs';
const hosted=name=>fs.readFileSync(new URL('../hosted-candidate/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n');
export const candidateFile='20261014061620_competition_identity_rest_authority.sql';
export function nativeRESTAuthoritySQL(){
 let sql=hosted('20261014013541_competition_native_media_auth_candidate.sql');
 sql=sql.replace("and nspname<>'storage'","and nspname not in('storage','net')");
 sql=sql.replace('id uuid primary key, enabled', "id uuid primary key, purpose text not null default 'media' check(purpose in('media','identity','cleanup')), enabled");
 sql=sql.replace('if new.id<>old.id or', 'if new.purpose<>old.purpose or new.id<>old.id or');
 sql=sql.replace('create function famo_media_auth.session_allowed() returns boolean','create function famo_media_auth.require_worker(p_purpose text,p_claims jsonb,p_seal boolean default false) returns boolean');
 sql=sql.replace('language plpgsql stable security definer','language plpgsql volatile security definer');
 sql=sql.replace("claims:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;",`claims:=p_claims;
 if not exists(select 1 from pg_roles where rolname='famo_media_worker' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit and not rolcreaterole and not rolcreatedb and not rolreplication)
 or has_schema_privilege('famo_media_worker','public','USAGE')
 then raise exception 'media_worker_role_drift' using errcode='42501';end if;
 if p_purpose in('identity','cleanup') and (
 not has_schema_privilege('famo_media_worker','famo_identity_api','USAGE') or
 not has_function_privilege('famo_media_worker',case when p_purpose='identity' then 'famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)' else 'famo_identity_api.cleanup(text,uuid)' end,'EXECUTE'))
 then raise exception 'media_worker_authority_withdrawn' using errcode='42501';end if;`);
 sql=sql.replace(' select exists(select 1 from famo_media_auth.workers',` if p_seal then
  perform 1 from famo_media_auth.workers where id=actor for share;
  perform 1 from auth.users where id=actor for share;
  perform 1 from auth.sessions where id=sid for share;
  perform 1 from auth.refresh_tokens where session_id=sid and not revoked order by id for share;
 end if;
 select exists(select 1 from famo_media_auth.workers`);
 sql=sql.replace('where w.id=actor and w.enabled', 'where w.id=actor and w.purpose=p_purpose and w.enabled');
 sql=sql.replaceAll('statement_timestamp()', 'clock_timestamp()');
 sql=sql.replace('revoke all on all functions in schema famo_media_auth',()=>`create function famo_media_auth.session_allowed() returns boolean
language sql volatile security definer set search_path='' as $$
 select famo_media_auth.require_worker('media',nullif(current_setting('request.jwt.claims',true),'')::jsonb)
$$;
revoke all on all functions in schema famo_media_auth`);
 return sql;
}
export function identityRESTCandidateSQL(){
 const original=identityCandidateSQL().replaceAll('\r\n','\n');
 const member=fs.readFileSync(new URL('../release-candidate/20261013155447_competition_member_connections.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
 const bodyStart=member.indexOf(' if p_actor is null'),bodyEnd=member.indexOf('end$$;',bodyStart);
 assert.ok(bodyStart>0 && bodyEnd>bodyStart);
 const coreEnd=original.indexOf('create role famo_identity_login');
 assert.ok(coreEnd>0);
 const requestStart=original.indexOf('create function famo_member_api.request(');
 const requestEnd=original.indexOf('end$$;',requestStart);
 let request=original.slice(requestStart,requestEnd+6)
  .replace('famo_member_api.request','famo_identity_api.request')
  .replace('declare result jsonb; allowed text[];', "declare result jsonb; allowed text[]; worker_claims jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;")
  .replace("if session_user<>'famo_identity_login'", "if session_user<>'authenticator'")
  .replace(' perform famo_member_api.check_access(session_user,p_actor,p_session,p_exp);', " perform famo_media_auth.require_worker('identity',worker_claims);\n perform famo_identity_server.check_member(p_actor,p_session,p_exp);")
  .replace('insert into famo_member_api.commit_checks(login,actor,session_id,expires_at) values(session_user,p_actor,p_session,p_exp);', "insert into famo_identity_server.commit_checks(purpose,worker_claims,actor,session_id,expires_at) values('identity',worker_claims,p_actor,p_session,p_exp);");
 request=request.replace(' return result;\nend$$;',()=> " return result;\nexception when serialization_failure then raise sqlstate 'PT409' using message='identity_conflict_reload';\nend$$;");
 request=request.replace(" insert into famo_identity_server.commit_checks",()=> " if p_op in('avatar','visibility','set_visibility') then result:=result||jsonb_build_object('session_id',p_session);end if;\n insert into famo_identity_server.commit_checks");
 const boundary=`-- Supported Data API candidate. No pg_net ACL changes; no SQL LOGIN worker.
-- PUBLIC usage on public is replaced with equivalent access for all existing roles.
do $boundary$
declare r record;
begin
 if to_regnamespace('famo_identity_api') is not null or to_regnamespace('famo_identity_server') is not null
 or exists(select 1 from pg_roles where rolname in('famo_media_worker','famo_identity_login','famo_media_cleanup_login'))
 then raise exception 'identity_rest_predecessor_conflict';end if;
 if exists(select 1 from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 where n.nspname not like 'pg_%' and n.nspname not in('information_schema','public','net') and a.grantee=0 and a.privilege_type='USAGE')
 then raise exception 'identity_rest_unexpected_public_schema';end if;
 if exists(select 1 from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') then
  for r in select rolname from pg_roles loop execute format('grant usage on schema public to %I',r.rolname);end loop;
  revoke usage on schema public from public;
  if exists(select 1 from pg_roles where not has_schema_privilege(oid,'public','USAGE')) then raise exception 'identity_rest_existing_access_changed';end if;
 end if;
end $boundary$;
`;
 const api=`
create schema famo_identity_server authorization postgres;
create schema famo_identity_api authorization postgres;
revoke all on schema famo_identity_server,famo_identity_api from public,anon,authenticated,service_role;
create table famo_identity_server.commit_checks(id uuid primary key default gen_random_uuid(),purpose text not null,worker_claims jsonb not null,actor uuid,session_id uuid,expires_at timestamptz);
alter table famo_identity_server.commit_checks enable row level security;
revoke all on famo_identity_server.commit_checks from public,anon,authenticated,service_role,famo_media_worker;
create function famo_identity_server.check_member(p_actor uuid,p_session uuid,p_exp timestamptz,p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' as $$begin
`+member.slice(bodyStart,bodyEnd+6)+`
create function famo_identity_server.commit_check() returns trigger
language plpgsql volatile security definer set search_path='' as $$begin
 perform famo_media_auth.require_worker(new.purpose,new.worker_claims,true);
 if new.purpose='identity' then perform famo_identity_server.check_member(new.actor,new.session_id,new.expires_at,true);end if;
 delete from famo_identity_server.commit_checks where id=new.id;return null;
end$$;
create constraint trigger identity_commit_check after insert on famo_identity_server.commit_checks deferrable initially deferred for each row execute function famo_identity_server.commit_check();
`+request+`
create function famo_identity_api.cleanup(p_op text,p_asset uuid default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; worker_claims jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
 if session_user<>'authenticator' then raise exception 'identity_connection_denied' using errcode='42501';end if;
 perform famo_media_auth.require_worker('cleanup',worker_claims);
 if p_op='claim' and p_asset is null then result:=famo_identity.claim_media_cleanup();
 elsif p_op='ack' and p_asset is not null then perform famo_identity.finish_media_cleanup(p_asset);result:='{"acknowledged":true}';
 else raise exception 'identity_operation_denied' using errcode='42501';end if;
 insert into famo_identity_server.commit_checks(purpose,worker_claims) values('cleanup',worker_claims);
 return result;
end$$;
revoke all on all functions in schema famo_identity_server,famo_identity_api from public,anon,authenticated,service_role,famo_media_worker;
grant usage on schema famo_identity_api to famo_media_worker;
grant execute on function famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb),famo_identity_api.cleanup(text,uuid) to famo_media_worker;
-- Expose ONLY famo_identity_api through Data API settings after review.
-- net, famo_identity, famo_identity_server and famo_media_auth MUST remain unexposed.
`;
 return boundary+original.slice(0,coreEnd)+hosted('20261014010948_competition_identity_storage_policy_candidate.sql')+nativeRESTAuthoritySQL()+api;
}
export function materializeIdentityREST(){
 const sql=identityRESTCandidateSQL();fs.writeFileSync(new URL(candidateFile,import.meta.url),sql);
 return {file:candidateFile,bytes:Buffer.byteLength(sql),sha256:createHash('sha256').update(sql).digest('hex')};
}
export async function installIdentityREST(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const sql=fs.readFileSync(new URL(candidateFile,import.meta.url),'utf8');
 assert.equal(sql,identityRESTCandidateSQL(),'identity_rest_materialized_drift');
 const c=await db.pool.connect();
 try{await c.query("begin;set local role postgres;set local lock_timeout='3s';set local statement_timeout='15s'");await c.query(sql);await c.query('commit');}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

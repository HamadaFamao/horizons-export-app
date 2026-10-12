// Test issuer and account/session rows only; no production login or substitute permission guard.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { localPostgres } from './local-postgres.mjs';
import { loadStaffBaseline } from './staff-authority-baseline.mjs';
import { installStaffAuthority } from '../../server/competitions/local-candidate/install-staff-authority.mjs';
import { createCompetitionRepository } from '../../server/competitions/repository.mjs';
const require = createRequire(new URL('../../server/competitions/package.json', import.meta.url));
const { SignJWT, generateKeyPair, exportJWK } = await import(pathToFileURL(require.resolve('jose')));
export const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
export const seriesId = uid(100), issuer = 'http://127.0.0.1:9999/auth/v1';
export async function authenticatedFixture() {
  const db = await localPostgres(process.cwd());
  try {
    await loadStaffBaseline(db); const installed = await installStaffAuthority(db);
    await db.pool.query(fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql','utf8'));
    // Relevant Supabase Auth schema surface, not a replacement Auth server. Official sources:
    // auth/migrations/20220811173540_add_sessions_table.up.sql; auth/internal/models/sessions.go.
    // id/user_id/created_at/updated_at + not_after. Actual target metadata remains a rollout gate.
    await db.pool.query('create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz,updated_at timestamptz,not_after timestamptz);alter table auth.sessions enable row level security;revoke all on auth.sessions from public,anon,authenticated,service_role');
    await db.pool.query('create table auth.refresh_tokens(id bigint generated always as identity primary key,session_id uuid references auth.sessions(id) on delete cascade,revoked boolean not null);alter table auth.refresh_tokens enable row level security;revoke all on auth.refresh_tokens from public,anon,authenticated,service_role');
    const c = await db.pool.connect();
    try {
      await c.query('begin;set local session_replication_role=replica');
      for (let n=1;n<=6;n++) {
        await c.query('insert into auth.users(id) values($1)',[uid(n)]);
        await c.query('insert into profiles(id,profile_id,name,isadmin,is_blocked,staff_role) values($1,$2,$3,$4,false,$5)',
          [uid(n),83000+n,'Synthetic session actor '+n,n===1,n>=3?'moderator':null]);
        await c.query('insert into auth.sessions(id,user_id,created_at) values($1,$2,clock_timestamp())',[uid(200+n),uid(n)]);
      }
      await c.query('insert into auth.refresh_tokens(session_id,revoked) select id,false from auth.sessions');
      await c.query("insert into gift_catalog(id,code,name_en,name_ar,cost,gems_awarded,is_active) values(1,'auth-rose','Rose','وردة',10,5,true),(2,'auth-star','Star','نجمة',20,10,true)");
      await c.query('commit');
    } finally { await c.query('rollback'); c.release(); }
    await db.pool.query("insert into admin_role_permissions(role) values('moderator')");
    const setPermission = async (actor, flags) => {
      const c = await db.pool.connect();
      try {
        await c.query('begin;set local role authenticated');
        await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid(1)]);
        await c.query('select famo_private.set_competition_staff_overrides($1,$2::jsonb)',[uid(actor),JSON.stringify(flags)]);
        await c.query('commit');
      } catch(e) { await c.query('rollback');throw e; } finally { c.release(); }
    };
    await setPermission(3,{can_view_competitions:true});
    await setPermission(4,{can_view_competitions:true,can_manage_competitions:true});
    await setPermission(5,{can_publish_competitions:true,can_review_competition_results:true});
    await setPermission(6,{can_manage_competitions:true});
    await db.pool.query("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) values($1,'auth_preview','Weekly Gift Championship','UTC',0,'00:00')",[seriesId]);
    await db.pool.query('insert into famo_competitions.gift_pool values($1,1,true,1),($1,2,true,2)',[seriesId]);
    // Warm PostgreSQL's real timezone catalog before timed commands on Windows.
    // This changes neither the guard nor its ten-second runtime statement timeout.
    await db.pool.query('select count(*) from pg_catalog.pg_timezone_names');
    const repo=createCompetitionRepository({pool:db.pool,seriesId});
    const draft=(await repo.createWeeklyDraft({cycleDate:'2030-01-06'})).draft;
    const {privateKey,publicKey}=await generateKeyPair('ES256');
    const jwks={keys:[{...await exportJWK(publicKey),kid:'local-session-test-key',alg:'ES256',use:'sig'}]};
    const issue = async (n, overrides={}, options={}) => new SignJWT({
      sub:uid(n),session_id:uid(200+n),role:'authenticated',is_anonymous:false,
      iss:issuer,aud:'authenticated',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+900,...overrides,
    }).setProtectedHeader({alg:'ES256',typ:'JWT',kid:'local-session-test-key',...options.header}).sign(options.key||privateKey);
    return {db,repo,draft,jwks,issuer,seriesId,issue,setPermission,installed};
  } catch(e) {await db.stop();throw e;}
}

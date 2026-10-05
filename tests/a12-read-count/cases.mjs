import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
export async function runReadCounts({sql,candidateRoot}) {
 const read=f=>fs.readFileSync(path.join(candidateRoot,f),'utf8');
 const scalar=q=>sql(q).split(/\r?\n/).at(-1),json=q=>JSON.parse(scalar(q));
 const actor='00000000-0000-4000-8000-000000012002';
 const as=(q,role='authenticated')=>`BEGIN;SET LOCAL ROLE ${role};SELECT set_config('request.jwt.claim.sub','${actor}',true);${q};ROLLBACK;`;
 const funcs=()=>json("SELECT jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_array(pg_get_functiondef(p.oid),p.proacl::text,p.proconfig,pg_get_userbyid(p.proowner))) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('public','famo_private','net') AND p.prokind='f'");
 const snapshot=()=>json(read('tests/a12-read-count/inventory.sql'));
 const rows=()=>scalar("SELECT jsonb_build_array((SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM post_shares t),(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM post_comments t),(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM post_likes t))");
 const unrelated=()=>scalar("SELECT jsonb_build_object('catalog',(SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM gift_catalog g),'relations',(SELECT jsonb_object_agg(c.oid::regclass::text,jsonb_build_array(c.relacl::text,c.relrowsecurity,c.relforcerowsecurity)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN('public','famo_private','storage','net') AND c.relkind IN('r','v','p','S') AND c.oid<>'public.post_shares'::regclass),'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname) FROM pg_policies p WHERE NOT(schemaname='public' AND tablename='post_shares')),'triggers',(SELECT jsonb_agg(jsonb_build_array(tgrelid::regclass::text,tgname,pg_get_triggerdef(oid),tgenabled) ORDER BY tgrelid::regclass::text,tgname) FROM pg_trigger WHERE NOT tgisinternal))");
 const before=snapshot(),functions=funcs(),data=rows(),preserved=unrelated();let tests=0;
 const test=(name,fn)=>{fn();tests++;console.log('PASS READCOUNT '+name);};
 const migration=read('supabase/migrations/20261005100559_security_residual_c_a12_read_counts.sql');
 console.log('READCOUNT SQL SHA256 '+createHash('sha256').update(migration).digest('hex'));
 test('ACL drift fails closed',()=>assert.throws(()=>sql('BEGIN;REVOKE DELETE ON post_shares FROM anon;'+migration),/predecessor drift/));
 test('dependency ACL drift fails closed',()=>assert.throws(()=>sql('BEGIN;GRANT EXECUTE ON FUNCTION public.toggle_post_like(bigint) TO anon;'+migration),/dependency drift/));
 sql(migration);
 test('additive reader leaves old frontend table contracts exact',()=>assert.deepEqual(snapshot(),before));
 const closure=read('supabase/migrations/20261005101832_security_residual_c_a12_share_read_closure.sql');
 console.log('READCOUNT CLOSURE SHA256 '+createHash('sha256').update(closure).digest('hex'));
 test('closure rejects reader authority drift',()=>assert.throws(()=>sql('BEGIN;GRANT EXECUTE ON FUNCTION get_post_engagement_counts(bigint[]) TO PUBLIC;'+closure),/unexpected authority/));
 sql(closure);
 test('closure replay rejected',()=>assert.throws(()=>sql(closure),/predecessor drift/));
 test('reapplication fails closed',()=>assert.throws(()=>sql(migration),/predecessor drift|already exists/));
 test('historical shares/comments/likes untouched',()=>assert.equal(rows(),data));
 test('all installed functions unchanged',()=>{const after=funcs();delete after['get_post_engagement_counts(bigint[])'];assert.deepEqual(after,functions);});
 test('comments and likes authority unchanged',()=>{const after=snapshot();assert.deepEqual(after.post_comments,before.post_comments);assert.deepEqual(after.post_likes,before.post_likes);});
 test('shares only SELECT ACL and read policy removed',()=>{const after=snapshot().post_shares;assert.deepEqual(after.policies,before.post_shares.policies.filter(p=>p.cmd!=='SELECT'));for(const k of ['columns','owner','rls','force','constraints','triggers'])assert.deepEqual(after[k],before.post_shares[k]);});
 for(const role of ['anon','authenticated'])test(role+' cannot read shares rows',()=>assert.throws(()=>sql(as('SELECT * FROM post_shares',role)),/permission denied/));
 test('service historical access preserved',()=>assert.doesNotThrow(()=>sql(as('SELECT count(*) FROM post_shares','service_role'))));
 test('null and empty batches return no rows',()=>{for(const arg of ['NULL','ARRAY[]::bigint[]'])assert.equal(scalar(as(`SELECT count(*) FROM get_post_engagement_counts(${arg})`)),'0');});
 test('bounded batch rejects 101 entries',()=>assert.throws(()=>sql(as('SELECT * FROM get_post_engagement_counts(array_fill(12001::bigint,ARRAY[101]))')),/at most 100/));
 test('missing IDs omitted',()=>assert.equal(scalar(as('SELECT count(*) FROM get_post_engagement_counts(ARRAY[999999999::bigint])')),'0'));
 test('duplicate IDs return one row',()=>assert.equal(scalar(as('SELECT count(*) FROM get_post_engagement_counts(ARRAY[12001::bigint,12001])')),'1'));
 test('counts match privileged aggregate for visible post',()=>{
  const expected=json('SELECT jsonb_build_object(\'post_id\',12001,\'like_count\',(SELECT count(*) FROM post_likes WHERE post_id=12001),\'comment_count\',(SELECT count(*) FROM post_comments WHERE post_id=12001 AND is_active))');
  assert.deepEqual(json(as('SELECT to_jsonb(x) FROM get_post_engagement_counts(ARRAY[12001::bigint]) x')),expected);
 });
 test('no identity or share columns returned',()=>assert.equal(scalar("SELECT pg_get_function_result('get_post_engagement_counts(bigint[])'::regprocedure)"),'TABLE(post_id bigint, like_count bigint, comment_count bigint)'));
 test('total likes independent of own-like rows',()=>{
  const other='00000000-0000-4000-8000-000000012003';
  const actual=json(`BEGIN;INSERT INTO post_likes(post_id,user_id) VALUES(12001,'${other}');SET LOCAL ROLE authenticated;SELECT set_config('request.jwt.claim.sub','${actor}',true);SELECT jsonb_build_array((SELECT like_count FROM get_post_engagement_counts(ARRAY[12001::bigint])),(SELECT count(*) FROM post_likes WHERE post_id=12001));ROLLBACK;`);
  assert.deepEqual(actual,[2,1]);
 });
 test('anonymous counts available without like identities',()=>{
  const actual=json("BEGIN;SET LOCAL ROLE anon;SELECT set_config('request.jwt.claim.sub','',true);SELECT jsonb_build_array((SELECT like_count FROM get_post_engagement_counts(ARRAY[12001::bigint])),(SELECT count(*) FROM post_likes WHERE post_id=12001));ROLLBACK;");
  assert.deepEqual(actual,[1,0]);
 });
 test('blocked actor cannot obtain aggregate',()=>{
  assert.equal(scalar(`BEGIN;INSERT INTO blocks(blocker,blocked) VALUES('${actor}','00000000-0000-4000-8000-000000012001');SET LOCAL ROLE authenticated;SELECT set_config('request.jwt.claim.sub','${actor}',true);SELECT count(*) FROM get_post_engagement_counts(ARRAY[12001::bigint]);ROLLBACK;`),'0');
 });
 test('private and inactive targets filtered in same transaction',()=>{
  assert.equal(scalar(`BEGIN;UPDATE posts SET visibility='private' WHERE id=12001;SET LOCAL ROLE authenticated;SELECT set_config('request.jwt.claim.sub','${actor}',true);SELECT count(*) FROM get_post_engagement_counts(ARRAY[12001::bigint]);ROLLBACK;`),'0');
  assert.equal(scalar(`BEGIN;UPDATE posts SET is_active=false WHERE id=12001;SET LOCAL ROLE authenticated;SELECT set_config('request.jwt.claim.sub','${actor}',true);SELECT count(*) FROM get_post_engagement_counts(ARRAY[12001::bigint]);ROLLBACK;`),'0');
 });
 test('no add_post_share created',()=>assert.equal(scalar("SELECT count(*) FROM pg_proc WHERE proname='add_post_share'"),'0'));
 test('all test data rolled back',()=>assert.equal(rows(),data));
 test('all unrelated security relations policies triggers and catalog preserved',()=>assert.equal(unrelated(),preserved));
 test('reader has fixed empty search path and no PUBLIC execute',()=>{assert.deepEqual(json("SELECT to_jsonb(proconfig) FROM pg_proc WHERE oid='get_post_engagement_counts(bigint[])'::regprocedure"),['search_path=""']);assert.equal(scalar("SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='get_post_engagement_counts(bigint[])'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE'"),'0');});
 console.log('READCOUNT TOTAL '+tests+' PASS');
}

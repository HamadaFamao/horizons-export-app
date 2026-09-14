// Isolated PostgreSQL regression; never connects to Production.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
const { PGlite } = await import(process.env.FAMO_PGLITE_MODULE || '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js');
const db = new PGlite();
try {
  const directory = 'supabase/migrations/';
  const files = (await readdir(directory)).filter(name => name.endsWith('_rooms_public_id_sequence_reference.sql'));
  assert.equal(files.length, 1);
  const migration = await readFile(directory + files[0], 'utf8');
  const rollback = await readFile('supabase/rollbacks/rooms-public-id-sequence-reference.sql', 'utf8');
  await db.exec(`create sequence public.live_rooms_public_id_seq start 1011;
    create table public.live_rooms(public_room_id bigint);
    create function public.create_test_room(p_id bigint default null) returns bigint
    language plpgsql security definer set search_path='' as $$
    declare result bigint; begin
      insert into public.live_rooms(public_room_id) values(p_id) returning public_room_id into result;
      return result; end $$;`);
  await db.exec(rollback);
  await db.exec('create trigger assign_public_id before insert on public.live_rooms for each row execute function public.set_public_room_id()');
  await assert.rejects(db.query('select public.create_test_room()'), /relation "live_rooms_public_id_seq" does not exist/);
  console.log('PASS reproduces original empty-search-path failure');
  const before = (await db.query('select last_value,is_called from public.live_rooms_public_id_seq')).rows;
  await db.exec(migration);
  assert.deepEqual((await db.query('select last_value,is_called from public.live_rooms_public_id_seq')).rows, before);
  console.log('PASS migration preserves existing sequence state');
  assert.equal(Number((await db.query('select public.create_test_room() id')).rows[0].id), 1011);
  assert.equal(Number((await db.query('select public.create_test_room() id')).rows[0].id), 1012);
  console.log('PASS secure caller generates consecutive Public IDs');
  assert.equal(Number((await db.query('select public.create_test_room(777777) id')).rows[0].id), 777777);
  assert.equal(Number((await db.query('select last_value from public.live_rooms_public_id_seq')).rows[0].last_value), 1012);
  console.log('PASS explicitly supplied Public ID preserved without consuming sequence');
  await db.exec(migration);
  assert.equal(Number((await db.query('insert into public.live_rooms default values returning public_room_id')).rows[0].public_room_id), 1013);
  console.log('PASS retry is safe and normal insert remains compatible');
  await db.exec(rollback);
  await assert.rejects(db.query('select public.create_test_room()'), /relation "live_rooms_public_id_seq" does not exist/);
  console.log('PASS rollback restores exact previous behavior');
} finally { await db.close(); }

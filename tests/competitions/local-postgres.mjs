import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../server/competitions/package.json', import.meta.url));
const { Pool } = require('pg');

// A new disposable loopback cluster on every invocation. Never accepts a DB URL/credential.
export async function localPostgres(root, { trackCommitTimestamp = false } = {}) {
  const bin = process.env.COMPETITION_PG_BIN;
  const exe = name => join(bin, name + (process.platform === 'win32' ? '.exe' : ''));
  assert.ok(bin && existsSync(exe('initdb')), 'Set COMPETITION_PG_BIN to existing local PostgreSQL 17 binaries');
  const runtimeRoot = resolve(root, 'tests/competitions/.runtime');
  const run = join(runtimeRoot, randomUUID()), data = join(run, 'data');
  mkdirSync(run, { recursive: true });
  const port = await new Promise((done, reject) => {
    const socket = createServer(); socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(e => e ? reject(e) : done(p)); });
  });
  const env = {...process.env, PGHOST:'127.0.0.1',PGPORT:String(port),PGDATABASE:'postgres',
    PGUSER:'competition_test',PGPASSWORD:'',PGOPTIONS:'',PGSSLMODE:'disable'};
  const exec = (name, args, more = {}) => execFileSync(exe(name), args,
    {encoding:'utf8',env,windowsHide:true,stdio:'pipe',timeout:30000,...more});
  let pool;
  async function stop() {
    if (pool) await pool.end();
    if (existsSync(join(data,'postmaster.pid')))
      exec('pg_ctl',['-D',data,'-m','fast','-w','-t','20','stop']);
    const target = resolve(run);
    assert.ok(target.startsWith(runtimeRoot + sep) && target !== runtimeRoot);
    rmSync(target,{recursive:true,force:true});
  }
  try {
    exec('initdb',['-D',data,'-U','competition_test','-A','trust','--encoding=UTF8','--no-locale']);
    exec('pg_ctl',['-D',data,'-l',join(run,'postgres.log'),'-o',
      '-h 127.0.0.1 -p ' + port + (trackCommitTimestamp ? ' -c track_commit_timestamp=on' : ''),
      '-w','-t','20','start'],{stdio:'ignore'});
    pool = new Pool({host:'127.0.0.1',port,database:'postgres',user:'competition_test',
      password:'',ssl:false,max:6,connectionTimeoutMillis:5000,idleTimeoutMillis:1000,
      application_name:'competition_synthetic_repository_tests'});
    return {pool,stop};
  } catch (error) { await stop(); throw error; }
}

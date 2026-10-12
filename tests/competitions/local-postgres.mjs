import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../server/competitions/package.json', import.meta.url));
const { Pool } = require('pg');

// A new disposable loopback cluster on every invocation. Never accepts a DB URL/credential.
export async function localPostgres(root, { trackCommitTimestamp = false, logicalDecoding = false } = {}) {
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
  const serverOptions = '-h 127.0.0.1 -p ' + port +
    (trackCommitTimestamp ? ' -c track_commit_timestamp=on' : '') +
    (logicalDecoding ? ' -c wal_level=logical -c max_replication_slots=4' : '');
  const start = () => {
    exec('pg_ctl',['-D',data,'-l',join(run,'postgres.log'),'-o',serverOptions,
      '-w','-t','20','start'],{stdio:'ignore'});
    pool = new Pool({host:'127.0.0.1',port,database:'postgres',user:'competition_test',
      password:'',ssl:false,max:6,connectionTimeoutMillis:5000,idleTimeoutMillis:1000,
      application_name:'competition_synthetic_repository_tests'});
  };
  async function crashRestart() {
    assert.ok(logicalDecoding, 'Crash recovery is opt-in for this isolated WAL experiment');
    assert.ok(resolve(data).startsWith(runtimeRoot + sep) && resolve(run) !== runtimeRoot);
    assert.equal(pool.totalCount, pool.idleCount, 'Release every borrowed test connection before restart');
    await pool.end(); pool = null;
    // Immediate stop exercises database crash recovery, never a user/Production server.
    exec('pg_ctl',['-D',data,'-m','immediate','-w','-t','20','stop']);
    start();
    return { stop_mode: 'immediate', recovery_log: readFileSync(join(run,'postgres.log'),'utf8')
      .split(/\r?\n/).filter(line => /was interrupted|redo starts|redo done|ready to accept/.test(line)).slice(-5) };
  }
  async function stop() {
    if (pool) await pool.end();
    if (existsSync(join(data,'postmaster.pid')))
      exec('pg_ctl',['-D',data,'-m','fast','-w','-t','20','stop']);
    const target = resolve(run);
    assert.ok(target.startsWith(runtimeRoot + sep) && target !== runtimeRoot);
    rmSync(target,{recursive:true,force:true});
  }
  try {
    // Windows fixture initialization can exceed 30s under host load; no request/SQL timeout is changed.
    exec('initdb',['-D',data,'-U','competition_test','-A','trust','--encoding=UTF8','--no-locale'],{timeout:120000});
    start();
    return {get pool() { return pool; }, stop, crashRestart};
  } catch (error) { await stop(); throw error; }
}

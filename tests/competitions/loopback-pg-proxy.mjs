// Test-only TCP fault injection. Accepts only an already-created disposable localPostgres pool.
// No remote address, connection string, TLS, credentials or application route is accepted.
import assert from 'node:assert/strict';
import { createServer, createConnection } from 'node:net';
import { once } from 'node:events';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../server/competitions/package.json', import.meta.url));
const { Client } = require('pg');

export async function loopbackPgProxy(db) {
  const options = db.pool.options;
  assert.equal(options.host, '127.0.0.1');
  assert.equal(options.user, 'competition_test');
  assert.equal(options.database, 'postgres');
  let downstream, upstream, held = false;
  let chunks = [], heldBytes = 0;
  const server = createServer(socket => {
    assert.equal(downstream, undefined, 'One disposable client per fault proxy');
    downstream = socket;
    upstream = createConnection({ host: '127.0.0.1', port: options.port });
    upstream.on('error', () => downstream.destroy());
    downstream.on('error', () => upstream.destroy());
    downstream.on('close', () => upstream.destroy());
    upstream.on('close', () => downstream.destroy());
    downstream.on('data', bytes => upstream.write(bytes));
    upstream.on('data', bytes => {
      if (held) { chunks.push(bytes); heldBytes += bytes.length; }
      else downstream.write(bytes);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new Client({
    host: '127.0.0.1', port: server.address().port, database: 'postgres',
    user: 'competition_test', password: '', ssl: false,
    connectionTimeoutMillis: 5000, application_name: 'competition_local_acceptance_fault'
  });
  client.on('error', () => {}); // Expected disconnect; each query promise still reports its error.
  await client.connect();
  const cut = () => { downstream?.destroy(); upstream?.destroy(); };
  return {
    client,
    hold() { assert.ok(!held); held = true; chunks = []; heldBytes = 0; },
    get heldBytes() { return heldBytes; },
    heldCommandTags() {
      const bytes = Buffer.concat(chunks);
      const tags = [];
      for (let offset = 0; offset + 5 <= bytes.length;) {
        const length = bytes.readUInt32BE(offset + 1);
        assert.ok(length >= 4);
        if (offset + 1 + length > bytes.length) break;
        if (bytes[offset] === 67) // PostgreSQL CommandComplete ('C'), including COMMIT/ROLLBACK.
          tags.push(bytes.toString('utf8', offset + 5, offset + length));
        offset += 1 + length;
      }
      return tags;
    },
    release() {
      held = false;
      for (const bytes of chunks) downstream.write(bytes);
      chunks = [];
    },
    cut,
    async stop() {
      cut();
      await client.end().catch(() => {});
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  };
}

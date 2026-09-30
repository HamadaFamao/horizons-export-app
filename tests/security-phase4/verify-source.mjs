import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';import{fileURLToPath}from'node:url';import path from'node:path';
const base=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(base,'../..'),m=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'))),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const f of m.source)assert.equal(hash(fs.readFileSync(path.join(repo,f.file),'utf8').replaceAll('\r\n','\n')),f.candidateSHA256LF,f.file);
assert.equal(hash(fs.readFileSync(path.join(repo,m.migration.local))),m.migration.sha256);
console.log('PASS final source and migration SHA256');

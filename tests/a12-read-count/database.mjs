import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'../..');
const fixture=process.env.A12_FIXTURE_ROOT;
assert.ok(fixture,'A12_FIXTURE_ROOT must point to accepted 808bd66 checkpoint');
const head=spawnSync('git',['-C',fixture,'rev-parse','HEAD'],{encoding:'utf8'});
assert.equal(head.stdout.trim(),'808bd66d0d5b5940433cf4c90f1238235bc4356a');
let script=fs.readFileSync(path.join(fixture,'tests/residual-c-a12/database.mjs'),'utf8');
script=script.replace("path.resolve(import.meta.dirname,'../..')",JSON.stringify(fixture));
const anchor='source=imports+source.replace(anchor,anchor+calls);';
assert.ok(script.includes(anchor));
script=script.replace(anchor,`imports += ${JSON.stringify('import {runReadCounts} from '+JSON.stringify(pathToFileURL(path.join(root,'tests/a12-read-count/cases.mjs')).href)+';\n')};
calls += ${JSON.stringify('\n await runReadCounts({sql, candidateRoot:'+JSON.stringify(root)+'});')};
${anchor}`);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a12-count-suite-'));
try {const file=path.join(dir,'run.mjs');fs.writeFileSync(file,script);const r=spawnSync(process.execPath,[file],{stdio:'inherit',windowsHide:true});if(r.status)process.exitCode=r.status;}
finally {fs.rmSync(dir,{recursive:true,force:true});}

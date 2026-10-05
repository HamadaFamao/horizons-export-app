import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'../..');let source=fs.readFileSync(path.join(root,'tests/voice-authority-n2/browser.mjs'),'utf8');
assert.ok(source.includes('[390,1366]'));source=source.replace('[390,1366]','[320]');
source=source.replace("new URL('../../src/lib/voiceSeatCleanup.js',import.meta.url)",JSON.stringify(path.join(root,'src/lib/voiceSeatCleanup.js')));
source=source.replace("const errors=[];page.on", "await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());const errors=[];page.on");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-browser-320-'));try{const f=path.join(tmp,'test.mjs');fs.writeFileSync(f,source);const r=spawnSync(process.execPath,[f],{stdio:'inherit',env:process.env,windowsHide:true});process.exitCode=r.status??1;}finally{fs.rmSync(tmp,{recursive:true,force:true});}

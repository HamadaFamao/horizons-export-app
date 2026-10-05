import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'../..');
const file=path.join(root,'tests/security-phase3a-complete/consumers.mjs');
let source=fs.readFileSync(file,'utf8');
const anchor='return {state,join:vm.runInNewContext';
assert.equal(source.split(anchor).length,2);
source="import {createVoiceSeatCleanupGate} from '"+pathToFileURL(path.join(root,'src/lib/voiceSeatCleanup.js')).href+"';\n"+source;
source=source.replace(anchor,"c.seatCleanupGateRef={current:createVoiceSeatCleanupGate()}; c.seatCleanupGateRef.current.setContext(c.roomId,c.user.id);\n  "+anchor);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-admission-adapter-'));
try{const target=path.join(temp,'test.mjs');fs.writeFileSync(target,source);const r=spawnSync(process.execPath,[target],{stdio:'inherit',env:{...process.env,SECURITY_SOURCE_DIR:root},windowsHide:true});process.exitCode=r.status??1;}finally{fs.rmSync(temp,{recursive:true,force:true});}

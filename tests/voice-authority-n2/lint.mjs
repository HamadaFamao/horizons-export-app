import assert from 'node:assert/strict';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import eslintApi from 'eslint/use-at-your-own-risk';
const root=path.resolve(import.meta.dirname,'../..'),lint=new eslintApi.FlatESLint({cwd:root});let warnings=0;
for(const f of ['src/pages/LiveRoomPage.jsx','src/pages/LandingPage.jsx']){const a=(await lint.lintFiles([f]))[0];const source=execFileSync('git',['-c','safe.directory='+root,'show','79b26b77611d507d436f3582171e8ecc5294d0fd:'+f],{encoding:'utf8'});const b=(await lint.lintText(source,{filePath:path.join(root,f)}))[0];const key=x=>JSON.stringify([x.ruleId,x.severity,x.message]);assert.deepEqual(a.messages.map(key).sort(),b.messages.map(key).sort());assert.equal(a.errorCount,0);warnings+=a.warningCount;}
const helper=(await lint.lintFiles(['src/lib/voiceSeatCleanup.js']))[0];assert.equal(helper.errorCount,0);assert.equal(helper.warningCount,0);console.log(JSON.stringify({files:3,errors:0,preExistingWarnings:warnings,newDiagnostics:0}));

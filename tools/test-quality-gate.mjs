import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profileComplete, qualityMode, qualityError } from '../src/lib/qualityGate.js';
test('new incomplete accounts cannot use Later',()=>assert.equal(qualityMode({enabled:true,existing:false,complete:false},true),'required'));
test('legacy accounts can defer onboarding but do not become complete',()=>{const s={enabled:true,existing:true,complete:false};assert.equal(qualityMode(s),'optional');assert.equal(qualityMode(s,true),'browse');assert.equal(s.complete,false);});
test('complete users enter directly',()=>assert.equal(qualityMode({enabled:true,complete:true}),'open'));
test('disabled deployment stays compatible',()=>assert.equal(qualityMode({enabled:false}),'open'));
test('both nonblank name and photo required',()=>{assert.equal(profileComplete({name:'  ',avatar_url:'x'}),false);assert.equal(profileComplete({name:'A',avatar_url:' '}),false);assert.equal(profileComplete({name:'A',avatar_url:'https://example.test/a.jpg'}),true);});
test('database errors become friendly guidance',()=>{assert.match(qualityError({message:'room_cover_required'}),/helps people/);assert.match(qualityError({message:'profile_quality_required'}),/recognize/);assert.doesNotMatch(qualityError({message:'SQLSTATE private internal'}),/SQLSTATE/);});

import test from 'node:test';import assert from 'node:assert/strict';
import {invitationStatus,invitationLabel,invitationTime} from '../src/lib/collaborationInvitations.js';
test('pending expires locally without deleting history',()=>assert.equal(invitationStatus({status:'pending',valid_until:'2026-09-01'},Date.parse('2026-09-02')),'expired'));
test('accepted and declined remain their terminal states after expiration',()=>{for(const status of ['accepted','declined'])assert.equal(invitationStatus({status,expires_at:'2020-01-01'}),status);});
test('legacy revoked maps to Cancelled',()=>assert.equal(invitationStatus({status:'revoked'}),'cancelled'));
test('labels cover all five states in English and Arabic',()=>{for(const status of ['pending','accepted','declined','expired','cancelled']){assert.ok(invitationLabel(status,false));assert.ok(invitationLabel(status,true));}});
test('invalid timestamps do not crash notification rendering',()=>assert.equal(invitationTime(undefined,false),''));

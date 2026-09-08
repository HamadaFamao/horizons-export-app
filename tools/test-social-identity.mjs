import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPrivacy, normalizePrivacy, friendState, sectionDisplay, PRIVACY_SECTIONS } from '../src/lib/socialIdentityModel.js';

test('saved and liked collections are private by default', () => {
  const defaults = defaultPrivacy();
  assert.equal(defaults.saved.audience,'nobody');
  assert.equal(defaults.liked.audience,'nobody');
  assert.equal(defaults.friends.audience,'everyone');
  defaults.friends.audience='nobody';
  assert.equal(defaultPrivacy().friends.audience,'everyone');
});
test('privacy drafts ignore unknown fields and invalid audience values', () => {
  const result = normalizePrivacy({admin:{audience:'everyone'},photos:{audience:'followers',display:'count'},vip:{audience:'mutual',display:'count'}});
  assert.equal(result.admin,undefined);
  assert.equal(result.photos.audience,'everyone');
  assert.equal(result.photos.display,'count');
  assert.equal(result.vip.audience,'mutual');
  assert.equal(result.vip.display,'full');
  assert.equal(Object.keys(result).length,PRIVACY_SECTIONS.length);
});
test('every supported privacy section survives draft round trip', () => {
  for(const [section] of PRIVACY_SECTIONS) {
    const settings=defaultPrivacy(); settings[section]={audience:'mutual',display:'hidden'};
    assert.deepEqual(normalizePrivacy(JSON.parse(JSON.stringify(settings)))[section],settings[section]);
  }
});
test('friend request response maps accepted, cancelled and rejected states correctly', () => {
  assert.equal(friendState('accepted'),'friends');
  assert.equal(friendState('pending'),'pending_sent');
  assert.equal(friendState('pending_received'),'pending_received');
  for(const status of ['cancelled','rejected','unfriended',null]) assert.equal(friendState(status),'none');
});
test('server hidden/count decisions are preserved by presentation adapter', () => {
  assert.equal(sectionDisplay({friends:{display:'hidden'}},'friends'),'hidden');
  assert.equal(sectionDisplay({photos:{display:'count'}},'photos'),'count');
});

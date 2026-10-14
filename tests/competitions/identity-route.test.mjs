import {test} from 'node:test';import assert from 'node:assert/strict';import {normalizeIdentityPath} from '../../server/security/rest-candidate/route.mjs';
const own='/api/competitions/identity/privacy',media='/competition-identity-media/11111111-1111-4111-8111-111111111111/sender/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.png';
for(const p of [own,media])test('Vercel canonical and function rewrite retain exact path '+p,()=>{
 assert.equal(normalizeIdentityPath(p),p);
 assert.equal(normalizeIdentityPath(p+'?_identity_path='+encodeURIComponent(p)),p);
 assert.equal(normalizeIdentityPath('/api/competition-identity?_identity_path='+encodeURIComponent(p)),p);
});
test('forged paths extra parameters and query credentials cannot enter transport',()=>{
 for(const p of ['//outside.invalid/'+own,own+'?token=secret',own+'?_identity_path='+media,own+'?_identity_path='+own+'&_identity_path='+own,'/api/competition-identity?_identity_path=/admin','/api/competition-identity?_identity_path='+encodeURIComponent(own+'?token=secret'),own+'#token',own+'%2f'])assert.throws(()=>normalizeIdentityPath(p));
});

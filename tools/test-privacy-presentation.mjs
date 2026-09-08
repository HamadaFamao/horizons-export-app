import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIVACY_GROUPS} from '../src/lib/privacyPresentation.js';
import {PRIVACY_SECTIONS} from '../src/lib/socialIdentityModel.js';
test('privacy presentation preserves every existing setting exactly once',()=>{const keys=PRIVACY_GROUPS.flatMap(group=>group.keys);assert.equal(new Set(keys).size,keys.length);assert.deepEqual([...keys].sort(),PRIVACY_SECTIONS.map(([key])=>key).sort());});

import {AUDIENCES, DISCLOSURES, COUNT_SECTIONS, normalizePrivacy} from '../src/lib/socialIdentityModel.js';
test('every supported profile privacy draft choice survives normalization',()=>{for(const [key] of PRIVACY_SECTIONS)for(const [audience] of AUDIENCES)for(const [display] of DISCLOSURES){if(display==='count'&&!COUNT_SECTIONS.has(key))continue;assert.deepEqual(normalizePrivacy({[key]:{audience,display}})[key],{audience,display});}});

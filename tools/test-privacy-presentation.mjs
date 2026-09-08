import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIVACY_GROUPS} from '../src/lib/privacyPresentation.js';
import {PRIVACY_SECTIONS} from '../src/lib/socialIdentityModel.js';
test('privacy presentation preserves every existing setting exactly once',()=>{const keys=PRIVACY_GROUPS.flatMap(group=>group.keys);assert.equal(new Set(keys).size,keys.length);assert.deepEqual([...keys].sort(),PRIVACY_SECTIONS.map(([key])=>key).sort());});

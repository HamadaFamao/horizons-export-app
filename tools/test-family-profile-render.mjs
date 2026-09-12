import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { build } from 'esbuild';
import { mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Render the real page and Family badges. Only unrelated dependencies and the
// async hook inputs are isolated; effects never issue requests in server render.
const fixtures = {
  '@/contexts/AuthContext': 'export const useAuth=()=>globalThis.familyProfileTest.auth;',
  '@/lib/supabaseClient': 'export const supabase={};',
  '@/lib/messagingUtils': 'export const getOrCreateThread=()=>{};',
  '@/lib/socialIdentity': 'export const socialApiEnabled=false; export const getSocialProfile=()=>{};',
  'react-i18next': "export const useTranslation=()=>({i18n:{language:'en'}});",
  '@/components/Layout': 'export default function Layout({children}) { return children; }',
  '@/components/ui/use-toast': 'export const useToast=()=>({toast:()=>{}});',
};
await mkdir('.vercel', { recursive: true });
const output = path.resolve('.vercel/family-profile-render-test.mjs');
await build({ entryPoints: ['src/pages/UserProfilePage.jsx'], outfile: output, bundle: true, format: 'esm', platform: 'node', packages: 'external', loader: { '.css': 'empty' }, logLevel: 'silent', plugins: [{ name: 'profile-render-fixtures', setup(b) {
  b.onResolve({ filter: /^react$/ }, a => a.importer.endsWith('UserProfilePage.jsx') ? { path: 'profile-state', namespace: 'fixture' } : undefined);
  b.onResolve({ filter: /supabaseClient(?:\.js)?$/ }, () => ({ path: '@/lib/supabaseClient', namespace: 'fixture' }));
  b.onResolve({ filter: /.*/ }, a => Object.hasOwn(fixtures, a.path) ? { path: a.path, namespace: 'fixture' } : undefined);
  b.onResolve({ filter: /^@\/components\// }, a => a.path === '@/components/family/FamilyBadge' || a.path.endsWith('.css') ? undefined : { path: 'empty-component', namespace: 'fixture' });
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path === 'profile-state' ? `
    import {useState as realUseState} from 'react';
    export {default, useEffect, useCallback} from 'react';
    export function useState(initial) {
      const fixture=globalThis.familyProfileTest;
      const index=fixture.stateIndex++;
      return realUseState(Object.hasOwn(fixture.states,index)?fixture.states[index]:initial);
    }` : a.path === 'empty-component' ? 'export default function Component(){return null;}' : fixtures[a.path], loader: 'js' }));
  b.onResolve({ filter: /^@\// }, a => {
    const base = path.resolve('src', a.path.slice(2));
    return { path: [base, `${base}.js`, `${base}.jsx`].find(p => existsSync(p)) || base };
  });
} }] });
const { default: Profile } = await import(pathToFileURL(output));
await unlink(output);
const family = { id: 'famo1', name: 'Famo1', ownerUserId: 'joe', isLeader: false };
const person = id => ({ id, profile_id: id === 'joe' ? 200152 : 110966, name: id });
function render({ auth = { user: { id: 'viewer' }, family }, states = {} } = {}) {
  globalThis.familyProfileTest = { auth, states, stateIndex: 0 };
  try { return renderToStaticMarkup(React.createElement(StaticRouter, { location: '/user/110966' }, React.createElement(Profile))); }
  finally { delete globalThis.familyProfileTest; }
}

test('fresh login and hard refresh: a null profile and null Family lookup render the loader without crashing', () => {
  for (const auth of [{ user: { id: 'viewer' }, family }, { user: { id: 'viewer' }, family: null }, { user: null, family: null }]) {
    assert.match(render({ auth }), /animate-spin/);
  }
});

test('a member profile renders during lookup and when membership is missing', () => {
  for (const identity of [null, undefined, { userId: 'member', family: null }, { userId: 'member' }, { userId: 'other', family }]) {
    const html = render({ states: { 0: person('member'), 1: identity, 5: false } });
    assert.match(html, /<h1[^>]*>member<\/h1>/);
    assert.ok(!html.includes('family-identity-badge') && !html.includes('Family Leader'));
  }
});

test('leader, moderator and member profiles show correct badges and enter their shared Headquarters', () => {
  for (const id of ['joe', 'moderator', 'member']) {
    const html = render({ states: { 0: person(id), 1: { userId: id, family: { ...family, isLeader: id === 'joe' } }, 5: false } });
    assert.match(html, /Famo1/);
    assert.equal(html.includes('Family Leader'), id === 'joe');
    assert.match(html, /href="\/profile\?space=family-hq"/);
  }
});

test('leaving Family removes the own-profile badge even if a previous lookup is still cached', () => {
  const states = { 0: person('member'), 1: { userId: 'member', family }, 5: false };
  assert.match(render({ auth: { user: { id: 'member' }, family }, states }), /Famo1/);
  const left = render({ auth: { user: { id: 'member' }, family: null }, states });
  assert.match(left, /<h1[^>]*>member<\/h1>/);
  assert.ok(!left.includes('Famo1') && !left.includes('Family Leader'));
});

test('visiting an unrelated Family does not link its identity to the viewer Headquarters', () => {
  const html = render({ states: { 0: person('other'), 1: { userId: 'other', family: { ...family, id: 'other-family' } }, 5: false } });
  assert.match(html, /Famo1/);
  assert.ok(!html.includes('href="/profile?space=family-hq"'));
});

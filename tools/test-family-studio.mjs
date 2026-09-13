import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { build } from 'esbuild';
import { mkdir, unlink, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { FAMILY_STUDIO_PATH, studioSpaces } from '../src/lib/familyStudio.js';
import { headquartersFamily } from '../src/lib/familyHeadquarters.js';
import { observeStudioAtmosphere } from '../src/lib/studioAtmosphere.js';

await mkdir('.vercel', { recursive: true });
const output = path.resolve('.vercel/family-studio-test.mjs');
await build({ entryPoints: ['src/components/family/FamilyStudio.jsx'], outfile: output, bundle: true, format: 'esm', platform: 'node', packages: 'external', loader: { '.css': 'empty' }, logLevel: 'silent', plugins: [{ name: 'isolated-studio', setup(b) {
  b.onResolve({ filter: /^@\/hooks\/useMeetingPreparation$/ }, () => ({path:'preparation',namespace:'preparation-fixture'}));
  b.onResolve({ filter: /^@\/lib\/supabaseClient$/ }, () => ({path:'client',namespace:'preparation-fixture'}));
  b.onLoad({ filter: /.*/, namespace:'preparation-fixture' }, a=>({contents:a.path==='client'?'export const supabase={};':'export default ()=>({data:null,loading:true});',loader:'js'}));
  b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: 'language', namespace: 'fixture' }));
  b.onResolve({ filter: /^react-helmet$/ }, () => ({ path: 'head', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path === 'language' ? "export const useTranslation=()=>({i18n:{language:globalThis.studioTestLanguage||'en'}})" : 'export const Helmet=()=>null', loader: 'js' }));
  b.onResolve({ filter: /^@\// }, a => {const base=path.resolve('src',a.path.slice(2));return {path:[base,base+'.jsx',base+'.js'].find(p=>existsSync(p)) || base};});
} }] });
const { default: Studio } = await import(pathToFileURL(output));
await unlink(output);
const render = (family, location = FAMILY_STUDIO_PATH) => renderToStaticMarkup(React.createElement(StaticRouter, { location }, React.createElement(Studio, { family })));

test('Studio opens meetings, invitations and archive while preserving the entrance layout', () => {
  const html = render({ id: 'family', name: 'Our Family' });
  assert.equal((html.match(/<article /g) || []).length, 8);
  assert.equal((html.match(/Coming soon/g) || []).length, 2);
  for (const space of studioSpaces) { assert.ok(html.includes(space.title)); assert.equal(space.href, undefined); }
  assert.ok(html.includes('This is where your Family builds together.'));
  assert.ok(!/<(?:button|input|textarea|form|iframe|video)\b/.test(html));
  assert.equal((html.match(/<a /g) || []).length, 8);
  assert.ok(html.includes('href="/profile?space=family-archive"'));
  assert.ok(html.includes('href="#studio-meetings"'));
  assert.ok(html.includes('href="/profile?space=family-meeting"'));
  assert.ok(html.includes('href="/profile?space=family-hq"'));
});
test('Family scope excludes nonmembers and does not invent an official-team or staff HQ', () => {
  for (const profile of [null, {}, { isadmin: true }, { family_name: 'Famo Team' }]) {
    const html = render(headquartersFamily(profile));
    assert.ok(!html.includes('class="family-studio"'));
    assert.ok(!html.includes('<article'));
    assert.ok(html.includes('Every Family deserves a home.'));
  }
});
test('leaders and members use the same Studio, and URL choices do not load another Family', () => {
  const profile = { family_id: 'family', family_name: 'Famo Team' };
  const html = render(headquartersFamily(profile));
  assert.equal(render(headquartersFamily({ ...profile, is_agent: true })), html);
  assert.equal(render(headquartersFamily({ ...profile, isadmin: true })), html);
  assert.equal(render(headquartersFamily(profile), `${FAMILY_STUDIO_PATH}&family=someone-else`), html);
});
test('Arabic destinations and long/markup-like Family names render safely', () => {
  assert.ok(render({ id: 'a', name: '<script>bad()</script>' }).includes('&lt;script&gt;'));
  globalThis.studioTestLanguage = 'ar-EG';
  try {
    const html = render({ id: 'a', name: 'عيلتنا' });
    assert.ok(html.includes('dir="rtl"'));
    for (const space of studioSpaces) assert.ok(html.includes(space.ar));
    assert.equal((html.match(/قريبًا/g) || []).length, 2);
  } finally { delete globalThis.studioTestLanguage; }
});

function environment({ reduced = false, hidden = false, observerSupport = true } = {}) {
  const mediaListeners = new Set();
  const pageListeners = new Set();
  const attributes = new Map();
  let callback;
  let observed = 0;
  let disconnected = 0;
  const preference = { matches: reduced, addEventListener: (_, fn) => mediaListeners.add(fn), removeEventListener: (_, fn) => mediaListeners.delete(fn) };
  const page = { hidden, addEventListener: (_, fn) => pageListeners.add(fn), removeEventListener: (_, fn) => pageListeners.delete(fn) };
  const node = { setAttribute: (key, value) => attributes.set(key, value), removeAttribute: key => attributes.delete(key) };
  const view = { matchMedia: () => preference, IntersectionObserver: observerSupport ? class {
    constructor(fn) { callback = fn; }
    observe() { observed++; }
    disconnect() { disconnected++; }
  } : undefined };
  return { node, view, page, preference, mediaListeners, pageListeners, attributes,
    enter: ratio => callback?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]),
    stats: () => ({ observed, disconnected }),
    hide() { page.hidden = true; pageListeners.forEach(fn => fn()); },
    reduce() { preference.matches = true; mediaListeners.forEach(fn => fn()); },
  };
}
test('environment starts only when sufficiently visible and cannot replay', () => {
  const e = environment(); const cleanup = observeStudioAtmosphere(e.node, e);
  e.enter(.2); assert.equal(e.attributes.has('data-alive'), false);
  e.enter(.4); assert.equal(e.attributes.get('data-alive'), 'true');
  assert.equal(e.stats().disconnected, 1);
  e.hide(); assert.equal(e.attributes.has('data-alive'), false);
  e.page.hidden = false; e.enter(1);
  assert.equal(e.attributes.has('data-alive'), false);
  cleanup();
  assert.equal(e.pageListeners.size, 0); assert.equal(e.mediaListeners.size, 0);
});
test('reduced motion, initially hidden documents and unsupported observers stay static', () => {
  for (const options of [{ reduced: true }, { hidden: true }, { observerSupport: false }]) {
    const e = environment(options); const cleanup = observeStudioAtmosphere(e.node, e);
    e.enter(1); assert.equal(e.attributes.has('data-alive'), false); assert.equal(e.stats().observed, 0); cleanup();
  }
});
test('changing to reduced motion cancels the current moment without a later replay', () => {
  const e = environment(); const cleanup = observeStudioAtmosphere(e.node, e);
  e.enter(1); e.reduce(); assert.equal(e.attributes.has('data-alive'), false);
  e.preference.matches = false; e.enter(1); assert.equal(e.attributes.has('data-alive'), false); cleanup();
});
test('unmount while offscreen removes listeners and prevents a delayed animation', () => {
  const e = environment(); const cleanup = observeStudioAtmosphere(e.node, e);
  cleanup(); e.enter(1);
  assert.equal(e.attributes.has('data-alive'), false);
  assert.equal(e.pageListeners.size, 0); assert.equal(e.mediaListeners.size, 0);
});
test('motion declarations target only four scene details and all finish in one iteration', async () => {
  const css = await readFile('src/components/family/family-studio.css', 'utf8');
  assert.ok(css.includes('@media (prefers-reduced-motion:no-preference)'));
  const animations = [...css.matchAll(/([^{}]+)\{\s*animation:([^;]+);/g)];
  assert.equal(animations.length, 4);
  for (const [, selector, value] of animations) {
    assert.ok(selector.trim().startsWith('.studio-art[data-alive] .studio-'));
    assert.match(value, /\s1(?: forwards)?$/);
    assert.ok(!value.includes('infinite'));
  }
});
test('Studio introduces no backend, media APIs, storage, presence or timer calls', async () => {
  for (const file of ['src/components/family/FamilyStudio.jsx', 'src/components/family/StudioArtwork.jsx', 'src/lib/familyStudio.js', 'src/lib/studioAtmosphere.js']) {
    const source = await readFile(file, 'utf8');
    assert.ok(!/supabase|fetch\(|\.rpc\(|getUserMedia|getDisplayMedia|localStorage|setInterval|setTimeout/.test(source), file);
  }
  const profile = await readFile('src/pages/ProfilePage.jsx', 'utf8');
  assert.ok(profile.includes("searchParams.get('space') === 'family-studio'"));
  assert.ok(profile.includes('<FamilyStudio family={family} />'));
});

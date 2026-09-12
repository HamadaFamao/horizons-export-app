import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { build } from 'esbuild';
import { mkdir, unlink, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { FAMILY_HQ_PATH, headquartersFamily, headquartersSpaces } from '../src/lib/familyHeadquarters.js';

await mkdir('.vercel', { recursive: true });
const output = path.resolve('.vercel/family-hq-test.mjs');
await build({ entryPoints: ['src/components/family/FamilyHeadquarters.jsx'], outfile: output, bundle: true, format: 'esm', platform: 'node', packages: 'external', loader: { '.css': 'empty' }, logLevel: 'silent', plugins: [{ name: 'isolated-presentation', setup(b) {
  b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: 'language', namespace: 'fixture' }));
  b.onResolve({ filter: /^react-helmet$/ }, () => ({ path: 'head', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path === 'language' ? "export const useTranslation=()=>({i18n:{language:globalThis.hqTestLanguage||'en'}})" : 'export const Helmet=()=>null', loader: 'js' }));
  b.onResolve({ filter: /^@\// }, a => ({ path: path.resolve('src', a.path.slice(2) + (path.extname(a.path) ? '' : '.js')) }));
} }] });
const { default: Headquarters, FamilyHeadquartersEntry: Entry } = await import(pathToFileURL(output));
await unlink(output);
const render = (Component, family, location = FAMILY_HQ_PATH) => renderToStaticMarkup(React.createElement(StaticRouter, { location }, React.createElement(Component, { family })));

test('only an existing Family ID yields an entrance; staff status and a name alone do not', () => {
  for (const profile of [null, {}, { is_agent: true }, { isadmin: true }, { family_name: 'Famo Team' }, { family_id: '' }]) {
    assert.equal(headquartersFamily(profile), null);
    assert.equal(render(Entry, headquartersFamily(profile)), '');
  }
});
test('existing Family and legacy Agency identity map consistently without mutations', () => {
  const profile = Object.freeze({ family_id: 'family-a', family_name: '  Our Family  ', agency_id: 'legacy' });
  assert.deepEqual(headquartersFamily(profile), { id: 'family-a', name: 'Our Family' });
  assert.deepEqual(headquartersFamily({ agency_id: 'legacy', agency_name: 'Family B' }), { id: 'legacy', name: 'Family B' });
  assert.deepEqual(headquartersFamily({ family_id: '', agency_id: 'legacy' }), { id: 'legacy', name: '' });
});
test('members, leaders and official team use one route and identical headquarters', () => {
  const profile = { family_id: 'family-a', family_name: 'Famo Team' };
  const member = render(Headquarters, headquartersFamily(profile));
  assert.equal(render(Headquarters, headquartersFamily({ ...profile, is_agent: true })), member);
  assert.equal(render(Headquarters, headquartersFamily({ ...profile, isadmin: true })), member);
  assert.ok(render(Entry, headquartersFamily(profile)).includes(`href="${FAMILY_HQ_PATH}"`));
});
test('HQ opens Family Chat, Studio and existing Members and opens Events and keeps four future previews', () => {
  const html = render(Headquarters, { id: 'a', name: 'Our Family' });
  assert.equal((html.match(/<article /g) || []).length, 8);
  assert.equal((html.match(/Coming soon/g) || []).length, 4);
  for (const space of headquartersSpaces) assert.ok(html.includes(space.name));
  assert.ok(!/<(?:button|input|textarea|form|iframe|video)\b/.test(html));
  assert.equal((html.match(/<a /g) || []).length, 6); // Profile, anchor, Chat, Studio, Members and Events.
  assert.ok(html.includes('href="/profile?space=family-events"'));
  assert.ok(html.includes('href="/profile?space=family-chat"'));
  assert.ok(html.includes('href="/profile?space=family-studio"'));
  assert.ok(!html.includes('href="/rooms'));
});
test('nonmembers following a direct URL see no Family identity or rooms', () => {
  const html = render(Headquarters, null, `${FAMILY_HQ_PATH}&family_id=someone-else`);
  assert.ok(html.includes('Every Family deserves a home.'));
  assert.ok(!html.includes('<article'));
  assert.ok(!html.includes('someone-else'));
});
test('URL parameters never replace the current Family; family text is safely escaped', () => {
  const html = render(Headquarters, { id: 'own', name: '<script>alert(1)</script>' }, `${FAMILY_HQ_PATH}&family_name=Other`);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('>Other<'));
});
test('Arabic includes all rooms and an RTL entrance', () => {
  globalThis.hqTestLanguage = 'ar-EG';
  try {
    const html = render(Headquarters, { id: 'a', name: 'عيلتنا' });
    assert.ok(html.includes('dir="rtl"'));
    for (const space of headquartersSpaces) assert.ok(html.includes(space.ar));
    assert.equal((html.match(/قريبًا/g) || []).length, 4);
    assert.ok(render(Entry, { id: 'a', name: 'عيلتنا' }).includes('مقر العيلة'));
  } finally { delete globalThis.hqTestLanguage; }
});
test('HQ modules stay presentation-only and profile integration uses existing data', async () => {
  const source = await readFile('src/components/family/FamilyHeadquarters.jsx', 'utf8');
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|\.rpc\(/.test(source));
  const profile = await readFile('src/pages/ProfilePage.jsx', 'utf8');
  assert.ok(profile.includes("searchParams.get('space') === 'family-hq'"));
  assert.ok(profile.includes('headquartersFamily(profile)'));
  assert.ok(profile.includes('<FamilyBadge name={currentFamily.name} headquarters />'));
  assert.ok(!profile.includes('<FamilyManagement') && !profile.includes('<AgencySection'));
  const home = await readFile('src/components/family/FamilyHome.jsx', 'utf8');
  assert.ok(home.includes('<FamilyManagement profile={profile} />'));
  assert.ok(home.includes('<AgencySection profile={profile} onProfileUpdate={onProfileUpdate} />'));
});

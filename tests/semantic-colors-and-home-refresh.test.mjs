import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('HomePage refresh button is separated from scrollable tablist and uses calm sky/cyan colors', () => {
  const home = read('src/pages/HomePage.jsx');
  assert.match(home, /bg-sky-50\/90 text-xs font-semibold text-sky-700/);
  assert.match(home, /flex min-w-0 flex-1 items-center gap-1\.5 overflow-x-auto/);
  assert.match(home, /border-sky-200 bg-sky-50\/90 px-2\.5 py-1 text-\[11px\] font-semibold text-sky-700/);
  assert.doesNotMatch(home, /text-rose-700 shadow-sm transition hover:bg-rose-100/);
  assert.doesNotMatch(home, /focus-visible:ring-rose-400/);
});

test('ProtectedRoute loading screen uses neutral slate + sky/cyan instead of rose', () => {
  const route = read('src/components/ProtectedRoute.jsx');
  assert.match(route, /text-sky-600 dark:text-cyan-400/);
  assert.doesNotMatch(route, /bg-rose-50 overflow-visible/);
  assert.doesNotMatch(route, /text-rose-600 font-medium animate-pulse/);
});

test('PostCard activity badge and ProfilePage eyebrow use calm semantic sky/cyan colors', () => {
  const postCard = read('src/components/PostCard.jsx');
  assert.match(postCard, /bg-sky-500\/15 text-sky-200/);
  assert.match(postCard, /bg-sky-50 text-sky-700/);

  const profile = read('src/pages/ProfilePage.jsx');
  assert.match(profile, /tracking-\[0\.2em\] text-sky-600 dark:text-cyan-400/);
  assert.doesNotMatch(profile, /tracking-\[0\.2em\] text-rose-500/);
});

test('AuthPage non-error controls use semantic sky colors while preserving red ban/error banners', () => {
  const auth = read('src/pages/AuthPage.jsx');
  assert.match(auth, /text-sky-700 shadow-sm/);
  assert.match(auth, /bg-sky-50 text-sky-700 text-xs font-semibold/);
  // Real error/ban banner remains red
  assert.match(auth, /text-red-700 font-bold mb-2/);
  assert.match(auth, /bg-red-50 border border-red-200 text-red-700/);
});

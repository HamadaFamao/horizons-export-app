import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Meta Data Deletion page exists and is mounted at /data-deletion', () => {
  const page = read('src/pages/DataDeletionPage.jsx');
  const app = read('src/App.jsx');
  const privacy = read('src/pages/PrivacyPolicy.jsx');

  assert.match(page, /data-testid="data-deletion-page"/);
  assert.match(page, /famo\.media\.production@gmail\.com/);
  assert.match(page, /public_profile/);
  assert.match(page, /Apps and Websites/);

  assert.match(app, /DataDeletionPage/);
  assert.match(app, /path="\/data-deletion"/);

  assert.match(privacy, /to="\/data-deletion"/);
});

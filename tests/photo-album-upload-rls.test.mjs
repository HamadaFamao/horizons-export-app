import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('photos staff RLS migration replaces direct profiles column subqueries with is_staff_member()', () => {
  const sql = readText('supabase/migrations/20261216030000_fix_photos_staff_rls_policies.sql');

  assert.match(sql, /DROP POLICY IF EXISTS staff_can_insert_photos ON public\.photos/);
  assert.match(sql, /CREATE POLICY staff_can_insert_photos[\s\S]*WITH CHECK \(public\.is_staff_member\(\)\)/);

  assert.match(sql, /DROP POLICY IF EXISTS staff_can_update_photos ON public\.photos/);
  assert.match(sql, /CREATE POLICY staff_can_update_photos[\s\S]*USING \(public\.is_staff_member\(\)\)/);

  assert.match(sql, /DROP POLICY IF EXISTS staff_can_delete_photos ON public\.photos/);
  assert.match(sql, /CREATE POLICY staff_can_delete_photos[\s\S]*USING \(public\.is_staff_member\(\)\)/);

  assert.doesNotMatch(sql, /profiles\.staff_role|profiles\.isadmin/i);
});

test('PhotoAlbumSection handles mobile image extensions, storage error reporting, and quality-gate messaging', () => {
  const comp = readText('src/components/profile/PhotoAlbumSection.jsx');
  assert.match(comp, /\\.\(jpe\?g\|png\|webp\|gif\|heic\|heif\|avif\)\$/i);
  assert.match(comp, /lastUploadErr/);
  assert.match(comp, /file\.type \|\| 'image\/jpeg'/);
  assert.match(comp, /profile_quality_required/);
});

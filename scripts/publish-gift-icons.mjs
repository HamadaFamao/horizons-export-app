#!/usr/bin/env node
/**
 * Batch publisher for FAMO gift tray icons (512x512 RGBA PNG/WebP/JPEG).
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/publish-gift-icons.mjs <folder>
 *
 * Expected filename pattern inside <folder>:
 *   <giftId>-<slug>.png|webp|jpg|jpeg   (e.g. 142-nile-crocodile.png)
 *
 * For each matching icon, this script:
 * 1) Uploads the image to Supabase Storage bucket `Gifts` under `icons/cinematic/`.
 * 2) Updates ONLY `icon_url` on `public.gift_catalog` (leaving video URL, duration, and metadata untouched).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const targetDir = process.argv[2];
if (!targetDir) {
  console.error('Usage: node scripts/publish-gift-icons.mjs <icons-folder>');
  process.exit(1);
}

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.');
  process.exit(1);
}

const absDir = path.resolve(targetDir);
if (!fs.existsSync(absDir)) {
  console.error(`Directory not found: ${absDir}`);
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

const files = fs
  .readdirSync(absDir)
  .filter((name) => /^\d+[-_].+\.(png|webp|jpe?g)$/i.test(name))
  .sort((a, b) => {
    const idA = Number(a.match(/^(\d+)/)[1]);
    const idB = Number(b.match(/^(\d+)/)[1]);
    return idA - idB;
  });

if (files.length === 0) {
  console.log(`No matching "<giftId>-<slug>.png|webp|jpg" files found in ${absDir}`);
  process.exit(0);
}

console.log(`Found ${files.length} gift icon(s) in ${absDir}`);

const mimeByExt = {
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

let failed = 0;

for (const fileName of files) {
  const match = fileName.match(/^(\d+)[-_].+\.(png|webp|jpe?g)$/i);
  const giftId = Number(match[1]);
  const ext = match[2].toLowerCase();
  const contentType = mimeByExt[ext] || 'image/png';
  const filePath = path.join(absDir, fileName);
  const buffer = fs.readFileSync(filePath);
  const storagePath = `icons/cinematic/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  console.log(`\n→ Uploading #${giftId}: ${fileName} (${(buffer.byteLength / 1024).toFixed(1)} KB)`);
  const { error: uploadError } = await supabase.storage
    .from('Gifts')
    .upload(storagePath, buffer, { contentType, upsert: false });

  if (uploadError) {
    console.error(`  ✗ Upload failed for #${giftId}:`, uploadError.message);
    failed++;
    continue;
  }

  const { data: urlData } = supabase.storage.from('Gifts').getPublicUrl(storagePath);
  const publicUrl = urlData?.publicUrl;
  if (!publicUrl) {
    console.error(`  ✗ Could not resolve public URL for #${giftId}`);
    failed++;
    continue;
  }

  const { data: existing, error: fetchError } = await supabase
    .from('gift_catalog')
    .select('id, name_en, name_ar')
    .eq('id', giftId)
    .maybeSingle();

  if (fetchError || !existing) {
    console.error(`  ✗ Gift #${giftId} not found:`, fetchError?.message || 'missing');
    failed++;
    continue;
  }

  const { error: updateError } = await supabase
    .from('gift_catalog')
    .update({ icon_url: publicUrl })
    .eq('id', giftId);

  if (updateError) {
    console.error(`  ✗ DB update failed for #${giftId}:`, updateError.message);
    failed++;
    continue;
  }

  console.log(`  ✓ Published icon #${giftId} (${existing.name_ar || existing.name_en}) -> ${publicUrl}`);
}

if (failed > 0) {
  console.error(`\nFinished with ${failed} failure(s).`);
  process.exit(1);
}

console.log('\nDone.');

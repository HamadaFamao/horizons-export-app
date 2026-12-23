#!/usr/bin/env node
/**
 * Batch publisher for FAMO Cinematic Stage gift videos.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/publish-cinematic-gifts.mjs <folder>
 *
 * Expected filename pattern inside <folder>:
 *   <giftId>-<slug>.mp4   (e.g. 142-nile-crocodile.mp4, 5-royal-golden-lion.mp4)
 *
 * For each matching video, this script:
 * 1) Uploads the MP4 to Supabase Storage bucket `Gifts` under `animations/cinematic/`.
 * 2) Updates `public.gift_catalog` with `animation_asset_url`, `animation_asset_type = 'video/mp4'`,
 *    and `metadata.presentation = { stage_mode: 'cinematic_stage', blend_mode: 'normal' }`
 *    (removing `alpha_layout: 'sbs_rgb_alpha'`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const targetDir = process.argv[2];
if (!targetDir) {
  console.error('Usage: node scripts/publish-cinematic-gifts.mjs <videos-folder>');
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
  .filter((name) => /^\d+[-_].+\.(mp4|webm)$/i.test(name))
  .sort();

if (files.length === 0) {
  console.log(`No matching "<giftId>-<slug>.mp4|webm" files found in ${absDir}`);
  process.exit(0);
}

console.log(`Found ${files.length} cinematic gift video(s) in ${absDir}`);

for (const fileName of files) {
  const match = fileName.match(/^(\d+)[-_].+\.(mp4|webm)$/i);
  const giftId = Number(match[1]);
  const ext = match[2].toLowerCase();
  const contentType = ext === 'webm' ? 'video/webm' : 'video/mp4';
  const filePath = path.join(absDir, fileName);
  const buffer = fs.readFileSync(filePath);
  const storagePath = `animations/cinematic/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  console.log(`\n→ Uploading #${giftId}: ${fileName} (${(buffer.byteLength / 1024 / 1024).toFixed(2)} MB)`);
  const { error: uploadError } = await supabase.storage
    .from('Gifts')
    .upload(storagePath, buffer, { contentType, upsert: false });

  if (uploadError) {
    console.error(`  ✗ Upload failed for #${giftId}:`, uploadError.message);
    continue;
  }

  const { data: urlData } = supabase.storage.from('Gifts').getPublicUrl(storagePath);
  const publicUrl = urlData?.publicUrl;
  if (!publicUrl) {
    console.error(`  ✗ Could not resolve public URL for #${giftId}`);
    continue;
  }

  const { data: existing, error: fetchError } = await supabase
    .from('gift_catalog')
    .select('id, name_en, name_ar, metadata')
    .eq('id', giftId)
    .maybeSingle();

  if (fetchError || !existing) {
    console.error(`  ✗ Gift #${giftId} not found:`, fetchError?.message || 'missing');
    continue;
  }

  const nextMeta = {
    ...(existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {}),
    presentation: {
      ...(existing.metadata?.presentation && typeof existing.metadata.presentation === 'object'
        ? existing.metadata.presentation
        : {}),
      stage_mode: 'cinematic_stage',
      blend_mode: 'normal',
    },
  };
  delete nextMeta.presentation.alpha_layout;

  const { error: updateError } = await supabase
    .from('gift_catalog')
    .update({
      animation_asset_url: publicUrl,
      animation_asset_type: contentType,
      metadata: nextMeta,
    })
    .eq('id', giftId);

  if (updateError) {
    console.error(`  ✗ DB update failed for #${giftId}:`, updateError.message);
    continue;
  }

  console.log(`  ✓ Published #${giftId} (${existing.name_ar || existing.name_en}) -> ${publicUrl}`);
}

console.log('\nDone.');

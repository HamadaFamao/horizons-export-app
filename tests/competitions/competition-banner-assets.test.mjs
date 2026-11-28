import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COMPETITION_BANNER_BUCKET,
  COMPETITION_BANNER_MAX_BYTES,
  COMPETITION_BANNER_SERIES,
  buildCompetitionBannerStoragePath,
  createEmptyCompetitionBannerMap,
  formatCompetitionDisplayTitle,
  normalizeCompetitionBannerAssets,
  resolveBannerSeriesKey,
  resolveCompetitionBannerUrl,
  validateCompetitionBannerFile,
} from '../../src/features/competitions/competitionBannerAssets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCALES_DIR = path.join(ROOT, 'src/locales');

test('resolveBannerSeriesKey maps all 5 festival & contest families cleanly', () => {
  assert.equal(resolveBannerSeriesKey({ competition_type: 'weekly_gift' }), 'weekly_gift');
  assert.equal(resolveBannerSeriesKey('weekly-gift'), 'weekly_gift');
  assert.equal(resolveBannerSeriesKey('weekly_all_gifts'), 'weekly_all_gifts');
  assert.equal(resolveBannerSeriesKey('daily_voice_rooms'), 'daily_voice_rooms');
  assert.equal(resolveBannerSeriesKey('broadcaster_daily'), 'broadcasters');
  assert.equal(resolveBannerSeriesKey('broadcaster_yearly'), 'broadcasters');
  assert.equal(resolveBannerSeriesKey('video_creator_weekly'), 'video_creators');
  assert.equal(resolveBannerSeriesKey('video-creators'), 'video_creators');
  assert.equal(resolveBannerSeriesKey('unknown'), null);
});

test('createEmptyCompetitionBannerMap & normalizeCompetitionBannerAssets sanitize URLs', () => {
  const empty = createEmptyCompetitionBannerMap();
  assert.deepEqual(Object.keys(empty), COMPETITION_BANNER_SERIES);

  const normalized = normalizeCompetitionBannerAssets([
    {
      series_key: 'weekly_gift',
      image_url: 'https://cdn.example.com/banners/weekly.webp',
      storage_path: 'weekly_gift/banner-1-abc.webp',
    },
    {
      series_key: 'broadcasters',
      image_url: 'javascript:alert(1)',
      storage_path: 'broadcasters/banner-1-bad.png',
    },
    {
      series_key: 'invalid_key',
      image_url: 'https://cdn.example.com/banners/ignore.png',
    },
  ]);

  assert.equal(normalized.bySeries.weekly_gift, 'https://cdn.example.com/banners/weekly.webp');
  assert.equal(normalized.bySeries.broadcasters, null);
  assert.equal(normalized.records.broadcasters.storage_path, null);
  assert.equal(
    resolveCompetitionBannerUrl(normalized.bySeries, { competition_type: 'weekly_gift' }, 'https://fallback.test/x.png'),
    'https://cdn.example.com/banners/weekly.webp'
  );
  assert.equal(
    resolveCompetitionBannerUrl(normalized.bySeries, { competition_type: 'broadcaster_weekly' }, 'https://fallback.test/x.png'),
    'https://fallback.test/x.png'
  );
});

test('validateCompetitionBannerFile & buildCompetitionBannerStoragePath match storage bucket rules', () => {
  assert.equal(COMPETITION_BANNER_BUCKET, 'competition-banners');

  assert.deepEqual(
    validateCompetitionBannerFile({ type: 'image/png', size: 120000, name: 'bg.png' }),
    { ok: true, ext: 'png', contentType: 'image/png' }
  );
  assert.deepEqual(
    validateCompetitionBannerFile({ type: 'image/webp', size: 240000, name: 'bg.webp' }),
    { ok: true, ext: 'webp', contentType: 'image/webp' }
  );
  assert.deepEqual(
    validateCompetitionBannerFile({ type: 'image/jpeg', size: 500000, name: 'bg.jpg' }),
    { ok: true, ext: 'jpg', contentType: 'image/jpeg' }
  );

  assert.equal(validateCompetitionBannerFile({ type: 'image/svg+xml', size: 1000 }).ok, false);
  assert.equal(validateCompetitionBannerFile({ type: 'image/png', size: 0 }).ok, false);
  assert.equal(
    validateCompetitionBannerFile({ type: 'image/png', size: COMPETITION_BANNER_MAX_BYTES + 1 }).ok,
    false
  );

  const policyRegex =
    /^(weekly_gift|weekly_all_gifts|daily_voice_rooms|broadcasters|video_creators)\/banner-[A-Za-z0-9_-]{1,64}\.(png|webp|jpg|jpeg)$/;
  for (const series of COMPETITION_BANNER_SERIES) {
    const p = buildCompetitionBannerStoragePath(series, 'webp');
    assert.match(p, policyRegex);
  }
});

test('formatCompetitionDisplayTitle renders updated Festival & Contest titles cleanly', () => {
  const arLabels = {
    's3.competitions.common.weeklyGiftChampionship': 'مهرجان الهدايا الأسبوعي',
    's3.competitions.common.grandAllGiftsChampionship': 'مهرجان الهدايا الكبير',
    's3.competitions.common.dailyVoiceRoomsChampionship': 'مسابقة نشاط الغرف',
    's3.competitions.common.liveBroadcastersChampionship': 'مسابقة المذيعين',
    's3.competitions.common.videoCreatorsChampionship': 'مسابقة صنّاع الفيديو',
    's3.competitions.broadcasters.dailyTitle': 'مسابقة المذيعين اليومية',
    's3.competitions.creators.weeklyTitle': 'مسابقة صنّاع الفيديو الأسبوعية',
  };
  const fakeT = (k) => arLabels[k] || k;

  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'weekly_gift', title: 'Weekly Gift Championship · 23 Nov 2026', state: 'active' },
      fakeT
    ),
    'مهرجان الهدايا الأسبوعي'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'weekly_gift', title: 'Weekly Gift Championship · 23 Nov 2026', state: 'active' },
      fakeT,
      undefined,
      { includeDate: true }
    ),
    'مهرجان الهدايا الأسبوعي · 23 Nov 2026'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'weekly_all_gifts', title: 'Grand All-Gifts Championship · 23 Nov 2026', state: 'active' },
      fakeT
    ),
    'مهرجان الهدايا الكبير'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'daily_voice_rooms', title: 'Daily Voice Rooms Championship · 28 Nov 2026', state: 'active' },
      fakeT
    ),
    'مسابقة نشاط الغرف'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'broadcaster_daily', title: 'Daily Live Broadcasters · 28 Nov 2026', state: 'active' },
      fakeT
    ),
    'مسابقة المذيعين'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'video_creator_weekly', title: 'Weekly Video Creators · 23 Nov 2026', state: 'active' },
      fakeT
    ),
    'مسابقة صنّاع الفيديو'
  );
  assert.equal(
    formatCompetitionDisplayTitle(
      { competition_type: 'weekly_gift', title: 'مهرجان خاص بالعيد', state: 'active' },
      fakeT
    ),
    'مهرجان خاص بالعيد'
  );
});

test('all 21 locales sync s3.competitions.banners and Arabic uses the 5 requested Festival/Contest names', () => {
  const ar = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  assert.equal(ar.s3.competitions.common.weeklyGiftChampionship, 'مهرجان الهدايا الأسبوعي');
  assert.equal(ar.s3.competitions.common.grandAllGiftsChampionship, 'مهرجان الهدايا الكبير');
  assert.equal(ar.s3.competitions.common.dailyVoiceRoomsChampionship, 'مسابقة نشاط الغرف');
  assert.equal(ar.s3.competitions.common.liveBroadcastersChampionship, 'مسابقة المذيعين');
  assert.equal(ar.s3.competitions.common.videoCreatorsChampionship, 'مسابقة صنّاع الفيديو');
  assert.equal(ar.s3.competitions.homeStrip.heading, 'المسابقات والمهرجانات الجارية');

  const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8'));
    assert.ok(parsed.s3?.competitions?.banners?.adminTitle, `${file} missing banners.adminTitle`);
    assert.ok(parsed.s3?.competitions?.banners?.slots?.weeklyGiftDesc, `${file} missing weeklyGiftDesc`);
  }
});

test('Hero and interactive cards preserve dynamic Gift artwork and interactive overlays above custom banners', () => {
  const heroSrc = fs.readFileSync(path.join(ROOT, 'src/features/competitions/ChampionshipPresentation.jsx'), 'utf8');
  assert.ok(heroSrc.includes('champ-banner-layer'), 'Hero should render decorative champ-banner-layer');
  assert.ok(heroSrc.includes('<GiftArtwork'), 'Hero must preserve dynamic <GiftArtwork />');
  assert.ok(heroSrc.includes('<ChampionshipRewardsDialog'), 'Hero must preserve prizes button');
  assert.ok(heroSrc.includes('<ChampionshipInfo'), 'Hero must preserve info trigger');

  const cardSrc = fs.readFileSync(path.join(ROOT, 'src/features/competitions/InteractiveCompetitionCard.jsx'), 'utf8');
  assert.ok(cardSrc.includes('champ-card-banner-layer'), 'Card should render decorative champ-card-banner-layer');
  assert.ok(cardSrc.includes('<GiftArtThumb'), 'Card must preserve dynamic <GiftArtThumb />');

  const bannerCss = fs.readFileSync(path.join(ROOT, 'src/features/competitions/championship-banner.css'), 'utf8');
  assert.ok(bannerCss.includes('pointer-events:none'), 'Backdrop layer must never intercept pointer clicks');
  assert.ok(bannerCss.includes('object-fit:cover'), 'Desktop hero banner must keep cover framing');
  assert.match(bannerCss, /@media\s*\(\s*max-width:\s*640px\s*\)[\s\S]*\.champ-showcase\.champ-has-custom-banner\s+\.champ-banner-layer__img[\s\S]*object-fit:\s*contain/);
  assert.match(bannerCss, /@media\s*\(\s*max-width:\s*640px\s*\)[\s\S]*\.champ-showcase\.champ-has-custom-banner\s+\.champ-banner-layer__img[\s\S]*height:\s*auto/);
  assert.match(bannerCss, /@media\s*\(\s*max-width:\s*350px\s*\)[\s\S]*\.champ-detail-page\s+\.champ-showcase--detail\.champ-has-custom-banner/);

  const carouselCss = fs.readFileSync(path.join(ROOT, 'src/features/competitions/championship-carousel.css'), 'utf8');
  assert.match(carouselCss, /@media\s*\(\s*max-width:\s*640px\s*\)[\s\S]*\.champ-icard\.champ-has-custom-banner\s+\.champ-card-banner-layer__img[\s\S]*object-fit:\s*contain/);
  assert.match(carouselCss, /@media\s*\(\s*max-width:\s*640px\s*\)[\s\S]*\.champ-cover-card\.champ-has-custom-banner\s+\.champ-card-banner-layer__img/);
});

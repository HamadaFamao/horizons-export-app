import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildStandardDurationOptions,
  computeDurationSavingsPct,
  resolveStoreDurationOptions,
} from '../src/lib/seasonalCatalog.js';
import { accessoryOffer } from '../src/features/accessories/catalog.js';
import { formatSuggestionReason } from '../src/lib/suggestedAccounts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('buildStandardDurationOptions generates 7d, 30d, and 365d tiers with progressively lower daily rates', () => {
  const tiers = buildStandardDurationOptions(2500);
  assert.equal(tiers.length, 3);
  assert.deepEqual(
    tiers.map((t) => t.days),
    [7, 30, 365]
  );
  assert.deepEqual(
    tiers.map((t) => t.label_ar),
    ['أسبوع', 'شهر', 'سنة']
  );

  const daily7 = tiers[0].price_coins / tiers[0].days;
  const daily30 = tiers[1].price_coins / tiers[1].days;
  const daily365 = tiers[2].price_coins / tiers[2].days;
  assert.ok(daily7 > daily30, `Expected 7d daily (${daily7}) > 30d daily (${daily30})`);
  assert.ok(daily30 > daily365, `Expected 30d daily (${daily30}) > 365d daily (${daily365})`);

  const save7 = computeDurationSavingsPct(tiers[0], tiers);
  const save30 = computeDurationSavingsPct(tiers[1], tiers);
  const save365 = computeDurationSavingsPct(tiers[2], tiers);
  assert.equal(save7, 0);
  assert.ok(save30 > 0, 'Monthly tier should save vs weekly daily rate');
  assert.ok(save365 > save30, 'Yearly tier should save more than monthly tier');
});

test('Store duration resolution preserves luxury differentiation and protects prize-only reward items', () => {
  const standardVehicle = {
    acquisition: 'coins',
    price_coins: 2000,
    duration_options: buildStandardDurationOptions(2000),
  };
  const luxuryVehicle = {
    acquisition: 'coins',
    price_coins: 5000,
    duration_options: buildStandardDurationOptions(5000),
  };
  const stdResolved = resolveStoreDurationOptions(standardVehicle);
  const luxResolved = resolveStoreDurationOptions(luxuryVehicle);
  assert.equal(stdResolved.length, 3);
  assert.equal(luxResolved.length, 3);
  assert.ok(luxResolved[1].price_coins > stdResolved[1].price_coins);

  const stdOffer = accessoryOffer(standardVehicle);
  assert.equal(stdOffer.kind, 'coins');
  assert.equal(stdOffer.hasMultipleDurations, true);
  assert.equal(stdOffer.price, stdResolved[0].price_coins);

  const rewardItem = {
    acquisition: 'reward',
    acquisition_mode: 'reward',
    price_coins: null,
    price_usd: null,
    duration_options: [],
  };
  assert.deepEqual(resolveStoreDurationOptions(rewardItem), []);
  assert.deepEqual(accessoryOffer(rewardItem), { kind: 'reward', price: null });
});

test('formatSuggestionReason formats mutual_friends, shared_interests, and trending signals', () => {
  assert.equal(formatSuggestionReason('mutual_friends', { mutual_count: 4 }), '4 mutual connections');
  assert.equal(formatSuggestionReason('mutual_friends', { mutual_count: 0 }), 'Mutual circle');
  assert.equal(formatSuggestionReason('shared_interests', { shared_topic: 'music' }), 'Shares #music');
  assert.equal(formatSuggestionReason('shared_interests', {}), 'Shared interests');
  assert.equal(formatSuggestionReason('trending', {}), 'Active creator');
});

test('Closure sprint wiring integrity across Crush, Admin Store, Project Notes, and HomePage', () => {
  const crushSrc = fs.readFileSync(path.join(ROOT, 'src/features/crush/CrushDiscoverDeck.jsx'), 'utf8');
  assert.ok(crushSrc.includes('recycledLiked'), 'CrushDiscoverDeck should track recycledLiked');
  assert.ok(crushSrc.includes('already_liked'), 'CrushDiscoverDeck should handle already_liked safely');
  assert.ok(!/if\s*\(direction\s*===\s*'pass'\)\s*\{\s*hasMoreCardsRef\.current\s*=\s*true/.test(crushSrc), 'hasMoreCardsRef should not be gated solely on pass');

  const adminStoreSrc = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminPremiumIds.jsx'), 'utf8');
  assert.ok(adminStoreSrc.includes('price_coins: isPurchasable ?'), 'AdminPremiumIds must clear price_coins for non-coins items');
  assert.ok(adminStoreSrc.includes('buildStandardDurationOptions'), 'AdminPremiumIds should use buildStandardDurationOptions');

  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/admin/project-notes/NoteDetailDrawer.jsx'), 'utf8');
  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/components/admin/project-notes/NoteCreateModal.jsx'), 'utf8');
  assert.ok(drawerSrc.includes('useVisualViewportKeyboard'), 'NoteDetailDrawer should use useVisualViewportKeyboard');
  assert.ok(drawerSrc.includes('useKeepFocusedInputVisible'), 'NoteDetailDrawer should use useKeepFocusedInputVisible');
  assert.ok(modalSrc.includes('useVisualViewportKeyboard'), 'NoteCreateModal should use useVisualViewportKeyboard');

  const homeSrc = fs.readFileSync(path.join(ROOT, 'src/pages/HomePage.jsx'), 'utf8');
  assert.ok(homeSrc.includes('<SuggestedAccountsStrip'), 'HomePage should render SuggestedAccountsStrip');

  const suggestionsSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/home/SuggestedAccountsStrip.jsx'),
    'utf8'
  );
  assert.ok(suggestionsSrc.includes('res?.following'), 'SuggestedAccountsStrip should read res?.following from toggleFollow');
  assert.ok(suggestionsSrc.includes('item.reason_code'), 'SuggestedAccountsStrip should read item.reason_code');
  assert.ok(suggestionsSrc.includes('item.name'), 'SuggestedAccountsStrip should read item.name');
  assert.ok(suggestionsSrc.includes('item.verified'), 'SuggestedAccountsStrip should read item.verified');
});

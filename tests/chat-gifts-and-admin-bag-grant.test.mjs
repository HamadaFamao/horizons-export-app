import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  giftMessageIcon,
  messagePreview,
  parseGiftMessagePayload,
} from '../src/lib/messagePreview.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('parseGiftMessagePayload safely parses rich gift receipt payloads and rejects untrusted icons', () => {
  const validIcon = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/rose.png';
  const body = `SENT_GIFT_JSON:${JSON.stringify({
    giftId: 1,
    giftName: 'Rose',
    giftNameEn: 'Rose',
    giftNameAr: 'وردة',
    iconUrl: validIcon,
    cost: 20,
    gemsAwarded: 20,
    sentAt: '2026-12-20T20:00:00Z',
  })}`;

  const parsed = parseGiftMessagePayload(body);
  assert.equal(parsed?.giftId, 1);
  assert.equal(parsed?.giftNameEn, 'Rose');
  assert.equal(parsed?.giftNameAr, 'وردة');
  assert.equal(parsed?.cost, 20);
  assert.equal(parsed?.iconUrl, validIcon);
  assert.equal(giftMessageIcon(body), validIcon);
  assert.equal(messagePreview(body), '🎁 Gift message · Rose');

  const badBody = `SENT_GIFT_JSON:${JSON.stringify({
    giftName: 'Bad',
    iconUrl: 'https://evil.example.com/hack.png',
    cost: 10,
  })}`;
  assert.equal(parseGiftMessagePayload(badBody)?.iconUrl, null);
  assert.equal(giftMessageIcon(badBody), null);
});

test('ChatGiftModal limits gifts to <= 100 coins with category tabs and no disabled note box', () => {
  const modal = read('src/components/ChatGiftModal.jsx');
  assert.match(modal, /export const MAX_CHAT_GIFT_COST = 100;/);
  assert.match(modal, /\.lte\('cost', MAX_CHAT_GIFT_COST\)/);
  assert.match(modal, /!g\.bag_only/);
  assert.match(modal, /data-testid="chat-gift-category-tabs"/);
  assert.match(modal, /data-testid=\{`chat-gift-tab-\$\{tab\.key\}`\}/);
  assert.doesNotMatch(modal, /giftNoteUnavailableLabel/);
});

test('ChatPage renders rich gift receipt card and migration inserts into existing DM threads', () => {
  const chat = read('src/pages/ChatPage.jsx');
  assert.match(chat, /data-testid="chat-gift-message-card"/);
  assert.match(chat, /parseGiftMessagePayload/);
  assert.match(chat, /displayGiftName/);

  const sql = read('supabase/migrations/20261220223000_chat_gift_messages_and_small_limit.sql');
  assert.match(sql, /famo\.internal_gift_receipt/);
  assert.match(sql, /INSERT INTO public\.messages/);
  assert.match(sql, /SENT_GIFT_JSON:/);
  assert.doesNotMatch(sql, /SET updated_at = now\(\)/);
});

test('AdminGiftsPage restricts bag grant modal to bag-only gifts and shows gems_awarded value', () => {
  const adminGifts = read('src/pages/AdminGiftsPage.jsx');
  assert.match(adminGifts, /const bagEligibleGifts = useMemo/);
  assert.match(adminGifts, /isBagGiftRecord\(g\) && g\.is_active !== false/);
  assert.match(adminGifts, /data-testid="admin-bag-grant-gift-select"/);
  assert.match(adminGifts, /data-testid="admin-bag-grant-gift-preview"/);
  assert.match(adminGifts, /getBagGiftReceivedValue/);
  assert.match(adminGifts, /g\?\.gems_awarded \?\? g\?\.cost \?\? 0/);
});

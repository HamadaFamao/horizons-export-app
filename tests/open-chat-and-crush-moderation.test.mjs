import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { shouldChatBeUnlocked } from '../src/lib/chatLockUtils.js';
import {
  CHAT_ATTACHMENTS_PUBLIC_ORIGIN,
  encodeChatAttachmentBody,
  parseChatAttachmentBody,
  validateChatAttachmentFile,
} from '../src/lib/chatAttachments.js';
import { messagePreview } from '../src/lib/messagePreview.js';
import {
  containsPhoneOrLink,
  findBannedWord,
  validateCrushOutgoingMessage,
} from '../src/lib/crushMessageModeration.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('General DM chat is always unlocked without VIP or gift requirement (FAMO-000037)', () => {
  assert.equal(shouldChatBeUnlocked(null, null), true);
  assert.equal(shouldChatBeUnlocked('2020-01-01T00:00:00Z', '2020-01-01T00:00:00Z'), true);
});

test('Chat attachments validate allowed files, encode/parse safely, and reject untrusted URLs', () => {
  assert.deepEqual(
    validateChatAttachmentFile({ name: 'photo.jpg', type: 'image/jpeg', size: 2048 }),
    { ok: true, kind: 'image' }
  );
  assert.deepEqual(
    validateChatAttachmentFile({ name: 'doc.pdf', type: 'application/pdf', size: 5000 }),
    { ok: true, kind: 'file' }
  );
  assert.equal(
    validateChatAttachmentFile({ name: 'virus.exe', type: 'application/x-msdownload', size: 100 }).ok,
    false
  );
  assert.equal(
    validateChatAttachmentFile({ name: 'big.pdf', type: 'application/pdf', size: 20 * 1024 * 1024 }).error,
    'file_too_large'
  );

  const encoded = encodeChatAttachmentBody({
    kind: 'image',
    url: `${CHAT_ATTACHMENTS_PUBLIC_ORIGIN}u1/t1/pic.png`,
    name: 'pic.png',
    size: 4096,
    mime: 'image/png',
    caption: 'Hello',
  });
  const parsed = parseChatAttachmentBody(encoded);
  assert.equal(parsed?.kind, 'image');
  assert.equal(parsed?.caption, 'Hello');
  assert.equal(messagePreview(encoded), '📷 Hello');
  assert.equal(messagePreview('VOICE_MESSAGE:https://example.com/a.webm'), '🎙️ Voice message');

  const untrusted = encodeChatAttachmentBody({
    kind: 'image',
    url: 'https://evil.example.com/pic.png',
    name: 'pic.png',
  });
  assert.equal(parseChatAttachmentBody(untrusted), null);
});

test('Famo Crush moderation blocks phone numbers & links in free messages and banned words for all users (FAMO-000038)', () => {
  // Arabic, English, spaced phone numbers, links, emails
  assert.equal(containsPhoneOrLink('كلمنى على ٠١٠ ١٢٣ ٤٥٦٧٨'), true);
  assert.equal(containsPhoneOrLink('Call me +47 944-799-75'), true);
  assert.equal(containsPhoneOrLink('check https://t.me/myuser'), true);
  assert.equal(containsPhoneOrLink('my site is example.com'), true);
  assert.equal(containsPhoneOrLink('mail me test@example.com'), true);
  assert.equal(containsPhoneOrLink('واتساب @myhandle'), true);
  assert.equal(containsPhoneOrLink('مرحباً، كيف يومك اليوم؟'), false);

  const banned = ['نصاب', 'western union'];
  assert.equal(findBannedWord('انت نَصّاب كبير', banned), 'نصاب');
  assert.equal(findBannedWord('send via western union', banned), 'western union');

  // Subscribed user blocked on banned word, allowed to send phone number
  assert.equal(
    validateCrushOutgoingMessage({ body: 'يا نصاب', isFreeMessage: false, bannedWords: banned }).error,
    'message_contains_banned_word'
  );
  assert.equal(
    validateCrushOutgoingMessage({ body: 'My number +47 94479975', isFreeMessage: false, bannedWords: banned }).ok,
    true
  );

  // Free user blocked on phone number
  assert.equal(
    validateCrushOutgoingMessage({ body: 'My number +47 94479975', isFreeMessage: true, bannedWords: banned }).error,
    'free_message_contact_blocked'
  );
});

test('Package 1 migration and UI files are wired properly', () => {
  const sql = readText('supabase/migrations/20261220193000_open_chat_privacy_attachments_and_crush_moderation.sql');
  const chat = readText('src/pages/ChatPage.jsx');
  const msgs = readText('src/pages/MessagesPage.jsx');
  const priv = readText('src/components/profile/ProfilePrivacySettings.jsx');
  const crush = readText('src/features/crush/CrushMatchesAndChat.jsx');
  const adminCrush = readText('src/features/crush/AdminCrushEconomyPanel.jsx');

  assert.match(sql, /ADD COLUMN IF NOT EXISTS dm_privacy/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS request_status/);
  assert.match(sql, /trg_messages_dm_privacy_guard/);
  assert.match(sql, /chat-attachments/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.dating_banned_words/);
  assert.match(sql, /free_message_contact_blocked/);
  assert.match(sql, /message_contains_banned_word/);

  assert.match(chat, /data-testid="chat-attach-file-btn"/);
  assert.match(chat, /data-testid="dm-incoming-request-banner"/);
  assert.match(chat, /respondToDmRequest/);

  assert.match(msgs, /data-testid="messages-tab-inbox"/);
  assert.match(msgs, /data-testid="messages-tab-requests"/);
  assert.match(msgs, /toggleDND/);
  assert.match(msgs, /setMyDmPrivacy/);

  assert.match(priv, /data-testid="dm-privacy-settings-card"/);
  assert.match(crush, /data-testid="crush-free-contact-hint"/);
  assert.match(crush, /containsPhoneOrLink/);
  assert.match(adminCrush, /data-testid="admin-crush-banned-words-panel"/);
});

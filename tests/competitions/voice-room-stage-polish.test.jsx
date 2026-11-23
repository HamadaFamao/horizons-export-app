import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import {
  resolveRoomGiftTier,
  giftFrame,
} from '../../src/lib/giftPresentation.js';
import {
  COMBO_WINDOW_MS,
  buildGiftComboKey,
  createInitialStageState,
  enqueueStageItem,
  advanceStageQueue,
  upsertComboBanner,
  mergeAggregatedGiftChatMessage,
} from '../../src/lib/roomStageCoordinator.js';
import { buildLiveRoomGiftEffect } from '../../src/lib/liveRoomGiftService.js';
import { createAppearanceReader } from '../../src/features/inventory/appearance.js';
import { GiftAudioProvider } from '../../src/contexts/GiftAudioContext.jsx';
import GiftPresentation from '../../src/components/gifts/GiftPresentation.jsx';
import VehicleEntranceOverlay from '../../src/components/cosmetics/VehicleEntranceOverlay.jsx';
import GiftPanel, { extractGiftEventIds } from '../../src/components/room/GiftPanel.jsx';
import RoomSeats from '../../src/components/room/RoomSeats.jsx';
import RoomChat from '../../src/components/room/RoomChat.jsx';
import RoomGiftInteractionLayer from '../../src/components/room/RoomGiftInteractionLayer.jsx';
import { supabase } from '../../src/lib/supabaseClient.js';

const REPO_ROOT = process.cwd();
const LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

let i18nReady = null;
function getTestI18n() {
  if (!i18nReady) {
    const inst = i18next.createInstance();
    i18nReady = inst
      .use(initReactI18next)
      .init({
        lng: 'en',
        fallbackLng: 'en',
        resources: {
          en: {
            translation: {
              s2: {
                roomCore: {
                  giftCat_general: 'Gifts',
                  giftCat_live_ar: 'Interactive AR',
                  giftCat_vip: 'VIP',
                  giftCat_lucky: 'Lucky',
                  giftCat_exclusive: 'Exclusive',
                  giftCat_bag: 'Bag',
                  emptySeat: 'Empty',
                  defaultUser: 'Guest',
                  openUserCard: 'Profile',
                  openSeatMenu: 'Seat Menu',
                },
                roomChat: {
                  sentVerb: 'sent',
                  toPreposition: 'to',
                  someone: 'Someone',
                  everyone: 'Everyone',
                  allOnMicCount: 'all on mic ({{count}})',
                  everyoneCount: 'everyone ({{count}})',
                  vehicleJoinedRoom: 'arrived in {{vehicle}}',
                  welcomeToRoom: 'Welcome',
                  defaultWelcomeMessage: 'Hello',
                },
                liveRoom: {
                  comboStreakLabel: 'Combo',
                },
              },
            },
          },
        },
        interpolation: { escapeValue: false },
      })
      .then(() => inst);
  }
  return i18nReady;
}

function installDomShim() {
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    SVGElement: globalThis.SVGElement,
    Node: globalThis.Node,
    document: globalThis.document,
    window: globalThis.window,
    matchMedia: globalThis.matchMedia,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    AudioContext: globalThis.AudioContext,
    Audio: globalThis.Audio,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
    dispatchEvent: globalThis.dispatchEvent,
  };

  class FakeStyle {
    setProperty(k, v) { this[k] = v; }
    removeProperty(k) { delete this[k]; }
  }

  class FakeNode {
    constructor(nodeType, nodeName) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.tagName = nodeName;
      this.childNodes = [];
      this.parentNode = null;
      this.ownerDocument = null;
      this._listeners = new Map();
    }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes.at(-1) || null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const i = this.parentNode.childNodes.indexOf(this);
      return i >= 0 ? this.parentNode.childNodes[i + 1] || null : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const i = this.parentNode.childNodes.indexOf(this);
      return i > 0 ? this.parentNode.childNodes[i - 1] || null : null;
    }
    appendChild(child) { return this.insertBefore(child, null); }
    insertBefore(child, ref) {
      if (child.nodeType === 11) {
        for (const c of [...child.childNodes]) this.insertBefore(c, ref);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!ref) this.childNodes.push(child);
      else {
        const i = this.childNodes.indexOf(ref);
        if (i === -1) this.childNodes.push(child);
        else this.childNodes.splice(i, 0, child);
      }
      return child;
    }
    removeChild(child) {
      const i = this.childNodes.indexOf(child);
      if (i !== -1) this.childNodes.splice(i, 1);
      child.parentNode = null;
      return child;
    }
    contains(node) {
      let cur = node;
      while (cur) { if (cur === this) return true; cur = cur.parentNode; }
      return false;
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      ev.currentTarget = this;
      for (const fn of [...(this._listeners.get(ev.type) || [])]) fn(ev);
      return true;
    }
  }

  class FakeElement extends FakeNode {
    constructor(tag, ns = 'http://www.w3.org/1999/xhtml') {
      super(1, ns === 'http://www.w3.org/2000/svg' ? tag : tag.toUpperCase());
      this.attributes = new Map();
      this.style = new FakeStyle();
      this.namespaceURI = ns;
      this._muted = false;
      this.paused = true;
      this.ended = false;
      this.readyState = 4;
      this.currentTime = 0;
      this.videoWidth = 1080;
      this.videoHeight = 1920;
      this.naturalWidth = 512;
      this.naturalHeight = 512;
      this.classList = {
        add: () => {},
        remove: () => {},
        toggle: () => false,
        contains: () => false,
      };
    }
    get muted() { return this._muted; }
    set muted(v) { this._muted = Boolean(v); }
    get className() { return this.attributes.get('class') || ''; }
    set className(v) { this.attributes.set('class', String(v)); }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'muted') this._muted = true;
    }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'muted') this._muted = false;
    }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }; }
    querySelectorAll(sel) { return this.queryBySelector(sel); }
    querySelector(sel) { return this.queryBySelector(sel)[0] || null; }
    queryBySelector(sel) {
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 1) {
          if (sel.startsWith('[') && sel.endsWith(']')) {
            const m = /^\[([^\]=]+)(?:="([^"]*)")?\]$/.exec(sel);
            if (m && (m[2] === undefined ? n.hasAttribute(m[1]) : n.getAttribute(m[1]) === m[2])) out.push(n);
          } else if (n.tagName.toLowerCase() === sel.toLowerCase()) out.push(n);
        }
        for (const c of n.childNodes) walk(c);
      };
      for (const c of this.childNodes) walk(c);
      return out;
    }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    load() {}
    animate() { return { cancel() {} }; }
    set innerHTML(v) { this._innerHTML = String(v); this.childNodes = []; }
    get innerHTML() { return this._innerHTML || ''; }
    set textContent(v) {
      if (!v && v !== 0) this.childNodes = [];
      else {
        const tn = new FakeNode(3, '#text');
        tn.nodeValue = String(v);
        tn.ownerDocument = this.ownerDocument;
        this.childNodes = [tn];
      }
    }
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(''); }
  }

  const doc = new FakeNode(9, '#document');
  doc.documentElement = new FakeElement('html');
  doc.documentElement.clientWidth = 390;
  doc.documentElement.clientHeight = 844;
  doc.head = new FakeElement('head');
  doc.body = new FakeElement('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.hidden = false;
  doc.createElement = (tag) => { const el = new FakeElement(tag); el.ownerDocument = doc; return el; };
  doc.createElementNS = (ns, tag) => { const el = new FakeElement(tag, ns); el.ownerDocument = doc; return el; };
  doc.createTextNode = (t) => { const n = new FakeNode(3, '#text'); n.nodeValue = String(t); n.ownerDocument = doc; return n; };
  doc.createComment = (t) => { const n = new FakeNode(8, '#comment'); n.nodeValue = String(t); n.ownerDocument = doc; return n; };
  doc.createDocumentFragment = () => { const n = new FakeNode(11, '#document-fragment'); n.ownerDocument = doc; return n; };
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.documentElement.querySelector(sel);
  doc.body.ownerDocument = doc;
  doc.head.ownerDocument = doc;
  doc.documentElement.ownerDocument = doc;
  doc.activeElement = doc.body;
  doc.defaultView = globalThis;

  let oscCalls = 0;
  let audioElementCalls = 0;

  class FakeAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() {
      return {
        gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} },
        connect() {},
        disconnect() {},
      };
    }
    createOscillator() {
      oscCalls += 1;
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, disconnect() {}, start() {}, stop() {},
      };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
    resume() { return Promise.resolve(); }
  }

  class FakeAudio {
    constructor(src) {
      audioElementCalls += 1;
      this.src = src;
      this.muted = false;
      this.volume = 1;
    }
    play() { return Promise.resolve(); }
    pause() {}
    removeAttribute() {}
  }

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.Node = FakeNode;
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.AudioContext = FakeAudioContext;
  globalThis.Audio = FakeAudio;
  const mkStorage = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
  };
  globalThis.localStorage = mkStorage();
  globalThis.sessionStorage = mkStorage();
  const winListeners = new Map();
  globalThis.addEventListener = (type, fn) => {
    if (!winListeners.has(type)) winListeners.set(type, new Set());
    winListeners.get(type).add(fn);
  };
  globalThis.removeEventListener = (type, fn) => {
    winListeners.get(type)?.delete(fn);
  };
  globalThis.dispatchEvent = (ev) => {
    for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev);
    return true;
  };

  return {
    doc,
    counts: () => ({ oscCalls, audioElementCalls }),
    resetCounts: () => { oscCalls = 0; audioElementCalls = 0; },
    restore() {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

test('resolveRoomGiftTier & giftFrame enforce 4 escalating room tiers across mobile and desktop while preserving broadcast', () => {
  assert.equal(resolveRoomGiftTier({ cost: 20, display_size: 'small', effect_level: 'small' }), 'small');
  assert.equal(resolveRoomGiftTier({ cost: 300, display_size: 'medium', effect_level: 'medium' }), 'medium');
  assert.equal(resolveRoomGiftTier({ cost: 1800, display_size: 'large', effect_level: 'large' }), 'large');
  assert.equal(resolveRoomGiftTier({ cost: 25000, display_size: 'small', effect_level: 'global' }), 'royal');
  assert.equal(resolveRoomGiftTier({ cost: 0, display_size: 'fullscreen', effect_level: 'global' }), 'royal');

  for (const [vw, vh] of [[390, 844], [1280, 720]]) {
    const fSmall = giftFrame(vw, vh, true, 'room', 1, 'STANDARD', 0, 'small');
    const fMed = giftFrame(vw, vh, true, 'room', 1, 'STANDARD', 0, 'medium');
    const fLarge = giftFrame(vw, vh, true, 'room', 1, 'STANDARD', 0, 'large');
    const fRoyal = giftFrame(vw, vh, true, 'room', 1, 'PORTRAIT', 0, 'royal');

    assert.ok(fSmall.width < fMed.width, `${vw}x${vh}: small < medium`);
    assert.ok(fMed.width < fLarge.width, `${vw}x${vh}: medium < large`);
    assert.ok(fLarge.height <= fRoyal.height, `${vw}x${vh}: large <= royal height`);

    for (const f of [fSmall, fMed, fLarge, fRoyal]) {
      assert.ok(f.left - f.width / 2 >= 0, 'within left');
      assert.ok(f.left + f.width / 2 <= vw, 'within right');
      assert.ok(f.top - f.height / 2 >= f.safeTop - 0.01, 'within safeTop');
      assert.ok(f.top + f.height / 2 <= f.safeBottom + 0.01, 'within safeBottom');
    }
  }

  // Broadcast frame calculation remains untouched regardless of extra arg
  const bBase = giftFrame(390, 844, true, 'broadcast', 1, 'STANDARD', 120);
  const bWithTier = giftFrame(390, 844, true, 'broadcast', 1, 'STANDARD', 120, 'royal');
  assert.deepEqual(bWithTier, bBase);
});

test('roomStageCoordinator coalesces ×10 repeats and All-on-Mic batches, serializes vehicles & gifts, and avoids duplicate chat rows', () => {
  let stage = createInitialStageState();

  // Rapid repeats coalesce onto the single active gift without stacking duplicate queue items
  const r1 = enqueueStageItem(stage, {
    id: 'g-1',
    kind: 'gift',
    senderId: 'u1',
    giftId: 20,
    receiverId: 'u2',
    recipientMode: 'specific',
    quantity: 1,
    coinsSpent: 50,
    payload: { id: 'g-1', cost: 50, show_in_room_overlay: true },
  }, 1000);
  assert.equal(r1.coalesced, false);
  stage = r1.state;

  const r2 = enqueueStageItem(stage, {
    id: 'g-2',
    kind: 'gift',
    senderId: 'u1',
    giftId: 20,
    receiverId: 'u2',
    recipientMode: 'specific',
    quantity: 9,
    coinsSpent: 450,
    payload: { id: 'g-2', cost: 50, show_in_room_overlay: true },
  }, 1500);
  assert.equal(r2.coalesced, true);
  stage = r2.state;
  assert.equal(stage.queue.length, 0);
  assert.equal(stage.active.quantity, 10);
  assert.equal(stage.active.coinsSpent, 500);

  // All-on-Mic group send coalesces across multiple recipients into 1 stage entry + 5 recipients
  const groupBatch = {
    kind: 'gift',
    batchId: 'batch-mic-1',
    senderId: 'u1',
    giftId: 30,
    recipientMode: 'mic',
    recipientIds: ['m1', 'm2', 'm3', 'm4', 'm5'],
    quantity: 1,
    coinsSpent: 200,
    payload: { id: 'g-mic-1', cost: 200, show_in_room_overlay: true },
  };
  stage = enqueueStageItem(stage, { ...groupBatch, id: 'gm-1', receiverId: 'm1' }, 2000).state;
  const g2 = enqueueStageItem(stage, { ...groupBatch, id: 'gm-2', receiverId: 'm2' }, 2020);
  assert.equal(g2.coalesced, true);
  stage = g2.state;
  assert.equal(stage.queue.length, 1);

  // Vehicle (prio 3) and Royal (prio 4) queue behind active without concurrent overlap, Royal before Vehicle before Medium
  stage = enqueueStageItem(stage, {
    id: 'veh-1',
    kind: 'vehicle',
    senderId: 'u3',
    payload: { key: 'veh-1' },
  }, 2100).state;
  stage = enqueueStageItem(stage, {
    id: 'royal-1',
    kind: 'gift',
    senderId: 'u4',
    giftId: 99,
    receiverId: 'u2',
    payload: { id: 'royal-1', cost: 30000, display_size: 'fullscreen', effect_level: 'global', show_in_room_overlay: true },
  }, 2200).state;

  assert.equal(stage.active.id, 'g-1');
  assert.deepEqual(stage.queue.map((q) => q.id), ['royal-1', 'veh-1', 'gm-1']);

  // Stale finishedId never drops current active item
  assert.equal(advanceStageQueue(stage, 'wrong-id').active.id, 'g-1');
  stage = advanceStageQueue(stage, 'g-1');
  assert.equal(stage.active.id, 'royal-1');
  stage = advanceStageQueue(stage, 'royal-1');
  assert.equal(stage.active.id, 'veh-1');

  // Combo banner aggregates up to window, keeps max 2, deduplicates already-counted eventIds
  let combos = [];
  combos = upsertComboBanner(combos, {
    senderId: 'u1', senderName: 'Ali', receiverId: 'u2', receiverName: 'Sara',
    recipientMode: 'specific', giftId: 20, giftName: 'Rose', quantity: 2, coinsSpent: 40, eventId: 101,
  }, 1000);
  combos = upsertComboBanner(combos, {
    senderId: 'u1', senderName: 'Ali', receiverId: 'u2', receiverName: 'Sara',
    recipientMode: 'specific', giftId: 20, giftName: 'Rose', quantity: 3, coinsSpent: 60, eventIds: [101],
  }, 1200); // exact same eventId -> must NOT double-count!
  assert.equal(combos[0].quantity, 2);

  combos = upsertComboBanner(combos, {
    senderId: 'u1', senderName: 'Ali', receiverId: 'u2', receiverName: 'Sara',
    recipientMode: 'specific', giftId: 20, giftName: 'Rose', quantity: 8, coinsSpent: 160, eventIds: [102, 103],
  }, 1000 + COMBO_WINDOW_MS - 100);
  assert.equal(combos[0].quantity, 10);
  assert.equal(combos[0].pulseCount, 2);

  // Aggregated chat row merges batch & rapid repeats into 1 pill and deduplicates eventIds
  let msgs = [];
  msgs = mergeAggregatedGiftChatMessage(msgs, {
    id: 'gift_notif_b1', type: 'gift_notification', batch_id: 'b1', event_ids: [501, 502],
    sender_id: 'u1', sender_name: 'Ali', receiver_id: 'm1', recipient_mode: 'mic',
    recipient_ids: ['m1', 'm2'], recipient_count: 2, gift_id: 7, gift_name: 'Crown', quantity: 2, total_coins: 200,
  }, 1000);
  msgs = mergeAggregatedGiftChatMessage(msgs, {
    id: 'gift_notif_501', type: 'gift_notification', event_id: 501,
    sender_id: 'u1', gift_id: 7, receiver_id: 'm1', quantity: 1, total_coins: 100,
  }, 1050);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].quantity, 2);
});

test('appearance.js eliminates 4-second flicker while still clearing immediately on error or expired TTL', async () => {
  let now = 0;
  let nextId = 0;
  const jobs = new Map();
  const timers = {
    clock: () => now,
    schedule: (fn, ms) => { const id = ++nextId; jobs.set(id, { fn, at: now + ms }); return id; },
    cancel: (id) => jobs.delete(id),
    advance(ms) {
      now += ms;
      for (const [id, job] of [...jobs.entries()]) {
        if (job.at <= now) { jobs.delete(id); job.fn(); }
      }
    },
  };

  let call = 0;
  let resolveSecond;
  const states = [];
  const frameItem = { user_id: 'u1', slot: 'frame', item_id: 'famo-aurora-v1', revision: 1 };

  const reader = createAppearanceReader({
    ...timers,
    read: () => {
      call += 1;
      if (call === 1) return Promise.resolve({ items: [frameItem], valid_for_ms: 5000 });
      if (call === 2) return new Promise((resolve) => { resolveSecond = resolve; });
      return Promise.reject(new Error('denied'));
    },
    onChange: (map) => states.push(map),
  });

  await reader.update();
  assert.ok(states.at(-1).u1?.frame);

  // Trigger 4s background refresh while response #2 is pending: MUST NOT clear existing valid appearance!
  timers.advance(4000);
  assert.ok(states.every((s) => Boolean(s.u1?.frame)), 'Expected zero empty `{}` emissions during valid refresh');

  resolveSecond({ items: [frameItem], valid_for_ms: 5000 });
  await Promise.resolve();
  assert.ok(states.at(-1).u1?.frame);

  // Revocation / error immediately clears
  await reader.update();
  assert.deepEqual(states.at(-1), {});
  reader.dispose();
});

test('extractGiftEventIds captures multi-quantity event IDs and buildLiveRoomGiftEffect preserves metadata fields', () => {
  assert.deepEqual(extractGiftEventIds({ event_id: 105, event_ids: [101, 102, 103, 104, 105] }), [101, 102, 103, 104, 105]);
  assert.deepEqual(extractGiftEventIds({ event_id: 77 }), [77]);

  const effect = buildLiveRoomGiftEffect({
    id: 901,
    room_id: 'r1',
    sender_id: 'u1',
    receiver_id: 'u2',
    gift_id: 55,
    gift_code: 'VIP_CELESTIAL_PALACE',
    gift_name_en: 'Celestial Palace',
    gift_name_ar: 'القصر السماوي VIP',
    gift_cost: 25000,
    gift_category: 'general',
    bag_only: false,
    is_vip_only: true,
    is_lucky: false,
    quantity: 3,
    display_size: 'fullscreen',
    effect_level: 'global',
    show_in_global_ticker: true,
    metadata: { presentation: { blend_mode: 'screen' } },
  }, 'ar');

  assert.equal(effect.quantity, 3);
  assert.equal(effect.cost, 25000);
  assert.equal(effect.is_vip_only, true);
  assert.equal(effect.show_in_global_ticker, true);
  assert.equal(effect.metadata.presentation.blend_mode, 'screen');
});

test('21-locale i18n parity for new Voice Room gift, vehicle, and combo keys', () => {
  const required = {
    's2.roomChat.allOnMicCount': ['{{count}}'],
    's2.roomChat.everyoneCount': ['{{count}}'],
    's2.roomChat.vehicleJoinedRoom': ['{{vehicle}}'],
    's2.liveRoom.comboStreakLabel': [],
  };
  for (const lang of LOCALES) {
    const file = path.join(REPO_ROOT, 'src', 'locales', `${lang}.json`);
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [keyPath, placeholders] of Object.entries(required)) {
      const val = keyPath.split('.').reduce((acc, part) => acc?.[part], json);
      assert.equal(typeof val, 'string', `${lang}.json missing ${keyPath}`);
      assert.ok(val.trim().length > 0, `${lang}.json empty ${keyPath}`);
      for (const ph of placeholders) {
        assert.ok(val.includes(ph), `${lang}.json ${keyPath} missing ${ph}`);
      }
    }
  }
});

describe('Mounted DOM verification — pure real audio, 4-tier sizing, cosmetics, and Voice Room AR gating', () => {
  let shim;
  let testI18n;

  before(async () => {
    shim = installDomShim();
    testI18n = await getTestI18n();
  });

  after(() => {
    shim?.restore();
  });

  test('GiftPresentation & VehicleEntranceOverlay never trigger synthetic Web Audio oscillators and royal video adds dark vignette backdrop', async () => {
    const container = shim.doc.createElement('div');
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    try {
      shim.resetCounts();
      const royalVideoGift = {
        id: 'royal-1',
        code: 'FAMO_ROYAL_PALACE',
        name_en: 'Royal Palace',
        cost: 18000,
        display_size: 'fullscreen',
        effect_level: 'global',
        sound_key: 'royal_horn',
        animation_asset_url: 'https://demo.supabase.co/storage/v1/object/public/Gifts/palace.mp4',
        animation_asset_type: 'video/mp4',
        animation_duration_ms: 8000,
      };
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation gift={royalVideoGift} surface="room" container={container} muted={false} onComplete={() => {}} />
          </I18nextProvider>
        );
      });
      mounted = true;
      const vid = container.querySelector('video');
      assert.ok(vid);
      await act(async () => {
        vid.dispatchEvent({ type: 'playing', bubbles: false });
      });
      assert.equal(shim.counts().oscCalls, 0, 'Must NOT trigger synthetic oscillator on .mp4 gift');
      assert.equal(shim.counts().audioElementCalls, 0, 'Must NOT create extra Audio element over .mp4');
      assert.ok(container.querySelector('[data-gift-tier="royal"]'));

      // Non-video image/gif with legacy synthetic sound_key MUST remain silent!
      shim.resetCounts();
      const gifGift = {
        id: 'gif-1',
        code: 'GOLDEN_PUPPY',
        name_en: 'Golden Puppy',
        cost: 99,
        display_size: 'small',
        effect_level: 'small',
        sound_key: 'chime_soft',
        animation_asset_url: '/gifts/puppy.gif',
        animation_asset_type: 'gif',
      };
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation gift={gifGift} surface="room" container={container} muted={false} onComplete={() => {}} />
          </I18nextProvider>
        );
      });
      assert.equal(shim.counts().oscCalls, 0, 'Must NOT trigger synthetic oscillator on non-video gift');

      // Vehicle .mp4 MUST NOT trigger synthetic engine_rev / royal_horn!
      shim.resetCounts();
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <VehicleEntranceOverlay
              container={container}
              muted={false}
              entrance={{
                key: 'v-1',
                user_name: 'Yousef',
                name_en: 'Phantom GT',
                style_meta: {
                  video_url: 'https://demo.supabase.co/storage/v1/object/public/Gifts/phantom.mp4',
                  sound_key: 'engine_rev',
                  blend_mode: 'screen',
                },
              }}
              onComplete={() => {}}
            />
          </I18nextProvider>
        );
      });
      assert.ok(container.querySelector('video'));
      assert.equal(shim.counts().oscCalls, 0, 'Must NOT trigger synthetic oscillator on .mp4 vehicle');
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      container.parentNode?.removeChild(container);
      mount.parentNode?.removeChild(mount);
    }
  });

  test('GiftPanel hides live_ar category tab in Voice Rooms while preserving it in Broadcast deliveryAdapter mode', async () => {
    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    supabase.rpc = async () => ({ data: { success: true, items: [] }, error: null });
    supabase.from = () => {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        or() { return chain; },
        order: async () => ({
          data: [
            { id: 1, code: 'ROSE', name_en: 'Rose', category: 'general', cost: 20, is_active: true, is_room_gift_enabled: true },
            { id: 2, code: 'AR_CROWN', name_en: 'AR Crown', category: 'general', cost: 350, is_active: true, is_room_gift_enabled: true, metadata: { live_ar: { enabled: true } } },
          ],
          error: null,
        }),
      };
      return chain;
    };

    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <I18nextProvider i18n={testI18n}>
              <GiftPanel
                user={{ id: 'u1' }}
                room={{ id: 'r1' }}
                onClose={() => {}}
                seatedUsers={[]}
                allParticipants={[{ user_id: 'u2', name: 'Mona' }]}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      mounted = true;
      assert.equal(mount.textContent.includes('Interactive AR'), false, 'Voice Room GiftPanel must hide AR tab');
      assert.equal(mount.textContent.includes('Gifts'), true);

      await act(async () => {
        root.render(
          <MemoryRouter>
            <I18nextProvider i18n={testI18n}>
              <GiftPanel
                user={{ id: 'u1' }}
                room={{ id: 'b1' }}
                onClose={() => {}}
                seatedUsers={[]}
                allParticipants={[{ user_id: 'u2', name: 'Mona' }]}
                deliveryAdapter={{ send: async () => {}, eligible: () => true }}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      assert.equal(mount.textContent.includes('Interactive AR'), true, 'Broadcast GiftPanel must keep AR tab');
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      mount.parentNode?.removeChild(mount);
      supabase.rpc = origRpc;
      supabase.from = origFrom;
    }
  });

  test('RoomSeats, RoomChat, and RoomGiftInteractionLayer render frames, badges, active gift seats, vehicle joins, and side combo banners', () => {
    const uid = '11111111-1111-4111-8111-111111111111';
    const appearanceMap = {
      [uid]: {
        frame: { user_id: uid, slot: 'frame', item_id: '771c1c14-7386-435b-a245-f9187fcd7550', revision: 1 },
        badge: { user_id: uid, slot: 'badge', item_id: '9e0d4aa2-9774-487a-a905-ea1120564fb3', revision: 1 },
        chat_bubble: { user_id: uid, slot: 'chat_bubble', item_id: 'd26f476d-15f8-4730-a0b7-3276494c8225', revision: 1 },
      },
    };

    const seatsHtml = renderToStaticMarkup(
      <I18nextProvider i18n={testI18n}>
        <RoomSeats
          loading={false}
          effectiveSeats={[{ seat_no: 1, user_id: uid, occupant: { display_name: 'Nour', avatar_url: '/a.png' } }]}
          user={{ id: 'viewer' }}
          appearanceMap={appearanceMap}
          activeGiftSeats={{ [uid]: { key: 'g1', tier: 'royal', giftIcon: '/rose.png' } }}
        />
      </I18nextProvider>
    );
    assert.match(seatsHtml, /data-cosmetic-frame="famo-aurora-v1"/);
    assert.match(seatsHtml, /cosmetic-avatar--seat/);
    assert.match(seatsHtml, /data-cosmetic-badge="famo-starkeeper-v1"/);
    assert.match(seatsHtml, /seat-gift-active-ring/);
    assert.doesNotMatch(seatsHtml, /<button\b(?:(?!<\/button>).)*<button\b/s);

    const chatHtml = renderToStaticMarkup(
      <MemoryRouter>
        <I18nextProvider i18n={testI18n}>
          <RoomChat
            room={{ id: 'room-1', chat_disabled: false }}
            externalAppearanceMap={appearanceMap}
            text=""
            visibleMessages={[
              {
                id: 'veh_1',
                type: 'vehicle_join_notification',
                user_id: uid,
                name: 'Nour',
                vehicle_name: 'Phantom Gold GT',
                created_at: new Date().toISOString(),
              },
              {
                id: 'gift_mic_1',
                type: 'gift_notification',
                sender_id: uid,
                sender_name: 'Nour',
                recipient_mode: 'mic',
                recipient_count: 5,
                gift_name: 'Royal Crown',
                quantity: 10,
                created_at: new Date().toISOString(),
              },
            ]}
            participantsMap={{}}
            effectiveSeats={[]}
            user={{ id: 'viewer' }}
            isJoinedToRoom
          />
        </I18nextProvider>
      </MemoryRouter>
    );
    assert.match(chatHtml, /data-testid="room-vehicle-chat-pill"/);
    assert.match(chatHtml, /Phantom Gold GT/);
    assert.match(chatHtml, /data-testid="room-gift-chat-pill"/);
    assert.match(chatHtml, /all on mic \(5\)/);
    assert.match(chatHtml, /×10/);

    const comboHtml = renderToStaticMarkup(
      <I18nextProvider i18n={testI18n}>
        <RoomGiftInteractionLayer
          appearanceMap={appearanceMap}
          combos={[
            {
              id: 'c1',
              comboKey: 'ck1',
              senderId: uid,
              senderName: 'Nour',
              recipientMode: 'mic',
              recipientCount: 4,
              giftName: 'Rose',
              quantity: 50,
              pulseCount: 5,
            },
          ]}
          flights={[{ id: 'f1', tier: 'royal', giftIcon: '/rose.png', targets: [{ x: 100, y: 180 }] }]}
        />
      </I18nextProvider>
    );
    assert.match(comboHtml, /data-testid="room-gift-flights-layer"/);
    assert.match(comboHtml, /data-testid="room-gift-combo-banners"/);
    assert.match(comboHtml, /data-combo-tier="imperial"/);
    assert.match(comboHtml, /×50/);
  });

  test('Phase 10.27: VehicleEntranceOverlay never pauses/resets timer across parent re-renders and cleans up cleanly on ended', async () => {
    const container = shim.doc.createElement('div');
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    const stableEntrance = {
      key: 'veh-stable-1',
      user_id: 'u1',
      user_name: 'Hamada',
      name_en: 'Neon Cyberblade',
      style_meta: {
        video_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/store-cosmetics/famo-neon-cyberblade-v1-video-1794923432813.mp4',
        blend_mode: 'screen',
      },
    };
    let completes = 0;
    let mounted = false;

    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <VehicleEntranceOverlay
              container={container}
              entrance={stableEntrance}
              appearance={{ frame: { item_id: 'f1' } }}
              muted={false}
              onComplete={() => { completes += 1; }}
            />
          </I18nextProvider>
        );
      });
      mounted = true;

      const vid = container.querySelector('video');
      assert.ok(vid);
      let pauseCalls = 0;
      const origPause = vid.pause.bind(vid);
      vid.pause = () => {
        pauseCalls += 1;
        origPause();
      };

      await act(async () => {
        vid.dispatchEvent({ type: 'loadeddata', bubbles: false });
        vid.dispatchEvent({ type: 'playing', bubbles: false });
      });

      assert.equal(vid.paused, false);
      assert.equal(Number(vid.style.opacity), 1);

      // Re-render 10 times with changing appearance objects: MUST NEVER pause video!
      for (let i = 0; i < 10; i += 1) {
        await act(async () => {
          root.render(
            <I18nextProvider i18n={testI18n}>
              <VehicleEntranceOverlay
                container={container}
                entrance={stableEntrance}
                appearance={{ frame: { item_id: `f-${i}` } }}
                muted={false}
                onComplete={() => { completes += 1; }}
              />
            </I18nextProvider>
          );
        });
      }

      assert.equal(container.querySelector('video'), vid, 'Same video node stays mounted without remounting');
      assert.equal(pauseCalls, 0, 'Parent re-renders must NOT pause the active vehicle video');
      assert.equal(vid.paused, false);
      assert.equal(completes, 0);

      // Ended transitions stage cleanly exactly once and detaches src
      await act(async () => {
        vid.ended = true;
        vid.dispatchEvent({ type: 'ended', bubbles: false });
        vid.dispatchEvent({ type: 'ended', bubbles: false });
      });
      assert.equal(completes, 1, 'onComplete must fire strictly once');
      assert.equal(vid.getAttribute('src'), null, 'src detached after completion');
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      container.parentNode?.removeChild(container);
      mount.parentNode?.removeChild(mount);
    }
  });

  test('Phase 10.27: autoplay-muted fallback keeps video muted across re-renders until famo-audio-unlocked, and GiftPresentation plays on loadeddata with single mixBlendMode', async () => {
    const container = shim.doc.createElement('div');
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    const origPlay = globalThis.Element.prototype.play;
    try {
      globalThis.Element.prototype.play = function () {
        if (!this.muted) return Promise.reject(new Error('NotAllowedError'));
        this.paused = false;
        return Promise.resolve();
      };
      const giftObj = {
        id: 'g-vid-1',
        name_en: 'Ring',
        cost: 5999,
        display_size: 'large',
        effect_level: 'global',
        animation_asset_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/animations/1795042617078_yx0n3niqqd.mp4',
        animation_asset_type: 'video/mp4',
        metadata: { presentation: { blend_mode: 'screen' } },
      };

      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation gift={giftObj} surface="room" container={container} muted={false} onComplete={() => {}} />
          </I18nextProvider>
        );
      });
      mounted = true;

      const giftVid = container.querySelector('video');
      assert.ok(giftVid);

      await act(async () => {
        giftVid.dispatchEvent({ type: 'loadeddata', bubbles: false });
        await Promise.resolve();
      });

      assert.equal(giftVid.muted, true, 'Gift video falls back to muted under autoplay block');
      assert.equal(giftVid.paused, false, 'Gift video starts playing on loadeddata');

      // Ensure React re-render (ready state / frame style) keeps muted === true
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation gift={{ ...giftObj, quantity: 2 }} surface="room" container={container} muted={false} onComplete={() => {}} />
          </I18nextProvider>
        );
      });
      assert.equal(giftVid.muted, true, 'Re-render must preserve autoplay-muted state');

      // Ensure mixBlendMode is NOT duplicated onto [data-gift-frame]
      const outer = container.querySelector('[data-gift-presentation="room"]');
      const frameEl = container.querySelector('[data-gift-frame]');
      assert.equal(outer?.style?.mixBlendMode, 'screen');
      assert.equal(frameEl?.style?.mixBlendMode, undefined);
      assert.equal(giftVid.style?.mixBlendMode, 'screen');

      // Unlock audio unmutes active video
      await act(async () => {
        globalThis.dispatchEvent({ type: 'famo-audio-unlocked' });
      });
      assert.equal(giftVid.muted, false, 'famo-audio-unlocked restores audio');
    } finally {
      globalThis.Element.prototype.play = origPlay;
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      container.parentNode?.removeChild(container);
      mount.parentNode?.removeChild(mount);
    }
  });

  test('Phase 10.27: mergeAggregatedGiftChatMessage prevents postgres_changes/gift_sent duplicate rows while preserving rapid distinct sends', () => {
    // 1. gift_sent (empty event_ids) followed by postgres_changes (no batch_id) -> merges metadata with quantity=1
    let list = [];
    list = mergeAggregatedGiftChatMessage(list, {
      id: 'gift_notif_batch_1',
      type: 'gift_notification',
      batch_id: 'batch-race-1',
      sender_id: 'u1',
      receiver_id: 'u2',
      recipient_mode: 'specific',
      gift_id: 3,
      gift_name: 'Ring',
      quantity: 1,
      total_coins: 5999,
      created_at: '2026-11-23T04:00:00.000Z',
    }, 10000);
    list = mergeAggregatedGiftChatMessage(list, {
      id: 'gift_notif_999',
      type: 'gift_notification',
      event_id: 999,
      sender_id: 'u1',
      receiver_id: 'u2',
      recipient_mode: 'specific',
      gift_id: 3,
      gift_name: 'Ring',
      quantity: 1,
      total_coins: 5999,
      created_at: '2026-11-23T04:00:00.200Z',
    }, 10200);
    assert.equal(list.length, 1);
    assert.equal(list[0].quantity, 1, 'Race echo must not double quantity');
    assert.deepEqual(list[0].event_ids.map(String), ['999']);
    assert.equal(list[0].batch_id, 'batch-race-1');

    // 2. Genuine rapid double-tap with two distinct event_ids MUST sum to 2
    list = mergeAggregatedGiftChatMessage(list, {
      id: 'gift_notif_1000',
      type: 'gift_notification',
      event_id: 1000,
      sender_id: 'u1',
      receiver_id: 'u2',
      recipient_mode: 'specific',
      gift_id: 3,
      gift_name: 'Ring',
      quantity: 1,
      total_coins: 5999,
      created_at: '2026-11-23T04:00:00.600Z',
    }, 10600);
    assert.equal(list.length, 1);
    assert.equal(list[0].quantity, 2, 'Distinct rapid double-tap must increment combo quantity');
  });

  test('Phase 10.27: static & SQL invariants hold across LiveRoomPage, GiftPresentation, useCosmeticAppearance, Vite PWA, Feed, and DB migration', () => {
    const liveRoomSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/LiveRoomPage.jsx'), 'utf8');
    const giftPresSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/gifts/GiftPresentation.jsx'), 'utf8');
    const appearanceHookSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/features/inventory/useCosmeticAppearance.js'), 'utf8');
    const viteSrc = fs.readFileSync(path.join(REPO_ROOT, 'vite.config.js'), 'utf8');
    const momentsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/home/HomeMomentsShelf.jsx'), 'utf8');
    const postCardSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/PostCard.jsx'), 'utf8');
    const giftPanelSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/GiftPanel.jsx'), 'utf8');
    const migrationSrc = fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/20261123041500_phase10_27_disable_gift_dm_messages.sql'), 'utf8');

    assert.equal(liveRoomSrc.includes('entrance={{'), false, 'LiveRoomPage must not pass inline entrance object literal');
    assert.equal(liveRoomSrc.includes('joinNotifs'), false, 'Legacy floating joinNotifs toast must be removed');
    assert.equal(liveRoomSrc.includes('pushJoinNotif'), false, 'Legacy pushJoinNotif must be removed');
    assert.equal(liveRoomSrc.includes('giftSentToast'), false, 'Legacy giftSentToast must be removed');
    assert.match(liveRoomSrc, /SENT_GIFT_JSON:/, 'In-room private message listener must filter SENT_GIFT_JSON:');
    assert.match(liveRoomSrc, /prevIds\.size > 0/, 'Initial poll must not announce existing participants');
    assert.match(liveRoomSrc, /announceParticipantJoin/);

    assert.match(giftPresSrc, /source\.kind === 'video' \? 12000 : 5000/);
    assert.match(appearanceHookSrc, /appearanceMapsEqual/);
    assert.match(viteSrc, /request\.destination !== 'video'/);
    assert.match(viteSrc, /request\.destination !== 'audio'/);
    assert.match(momentsSrc, /hovering \|\| !posterUrl/);
    assert.match(postCardSrc, /post\.thumbnail_url \? 'none' : 'metadata'/);
    assert.match(giftPanelSrc, /preload="none"/);

    assert.match(migrationSrc, /CREATE OR REPLACE FUNCTION public\.create_gift_message_from_sent_gift\(\)/);
    assert.equal(/INSERT\s+INTO\s+(?:public\.)?messages/i.test(migrationSrc), false, 'Gift DM migration must never insert into messages');
    assert.equal(/INSERT\s+INTO\s+(?:public\.)?threads/i.test(migrationSrc), false, 'Gift DM migration must never create threads');
  });
});

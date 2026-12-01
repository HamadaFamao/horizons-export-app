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
  resolveVideoAlphaLayout,
  giftFrame,
  isSeatSlapGift,
  shouldPlayGiftRepeatSound,
} from '../../src/lib/giftPresentation.js';
import AlphaMatteVideo, {
  computeSbsVisibleDimensions,
  SBS_ALPHA_FRAGMENT_SHADER,
} from '../../src/components/media/AlphaMatteVideo.jsx';
import { isLocalPilotAllowed } from '../../src/pages/AlphaPilotLabPage.jsx';
import {
  COMBO_WINDOW_MS,
  CHAT_MERGE_WINDOW_MS,
  MAX_STAGE_QUEUE,
  STAGE_STALE_TTL_MS,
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
import SeatSlapGiftLayer, {
  computeSeatSlapLayout,
  clearSeatSlapLottieCache,
} from '../../src/components/gifts/SeatSlapGiftLayer.jsx';
import VehicleEntranceOverlay from '../../src/components/cosmetics/VehicleEntranceOverlay.jsx';
import GiftPanel, { extractGiftEventIds } from '../../src/components/room/GiftPanel.jsx';
import RoomSeats from '../../src/components/room/RoomSeats.jsx';
import RoomChat from '../../src/components/room/RoomChat.jsx';
import RoomGiftInteractionLayer from '../../src/components/room/RoomGiftInteractionLayer.jsx';
import GlobalMessageBanner from '../../src/components/room/GlobalMessageBanner.jsx';
import GlobalMessageComposer from '../../src/components/room/GlobalMessageComposer.jsx';
import RoomHeader from '../../src/components/room/RoomHeader.jsx';
import VoiceEffectsPanel from '../../src/components/room/VoiceEffectsPanel.jsx';
import {
  ROOM_MAX_LEVEL,
  ROOM_LEVEL_THRESHOLDS,
  getRoomXpThresholdForLevel,
  calculateRoomLevelFromXp,
  getRoomLevelTier,
  getRoomLevelProgress,
} from '../../src/lib/roomLevelUtils.js';
import {
  VOICE_FILTERS,
  createVoiceFilterEngine,
} from '../../src/lib/voiceFilters.js';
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
    get isConnected() {
      if (this._isConnectedOverride !== undefined) return this._isConnectedOverride;
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument || cur === this.ownerDocument?.documentElement) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    set isConnected(v) {
      this._isConnectedOverride = Boolean(v);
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

  test('Stage Polish 2026-11: vehicle scrim, all-tier gift scrims, seat-targeted gift hold, dark default backdrop & universal repeat chat combo', async () => {
    assert.equal(CHAT_MERGE_WINDOW_MS, 10000);

    // 1. LiveRoomPage dark default backdrop (no bg-gray-50)
    const liveRoomSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/LiveRoomPage.jsx'), 'utf8');
    assert.equal(liveRoomSrc.includes('overflow-hidden overscroll-none bg-gray-50'), false);
    assert.equal(liveRoomSrc.includes('bg-[#090d1a]'), true);
    assert.match(liveRoomSrc, /data-testid="room-default-dark-backdrop"/);

    // 2. Universal Repeat combo merges in-place even when hidden type:'gift' PK rows sit between visible notifications and across 8s distinct batch_ids
    let msgs = [];
    msgs = mergeAggregatedGiftChatMessage(msgs, {
      id: 'gift_notif_small_b1',
      type: 'gift_notification',
      batch_id: 'repeat-batch-1',
      event_ids: [201],
      sender_id: 'u1',
      sender_name: 'Nour',
      receiver_id: 'u2',
      receiver_name: 'Sara',
      recipient_mode: 'specific',
      gift_id: 140,
      gift_name: 'الشبشب الطائر',
      quantity: 1,
      total_coins: 1,
    }, 1000);
    // Interleave hidden type:'gift' PK accounting row
    msgs.push({
      id: 'gift-201',
      type: 'gift',
      content_type: 'gift',
      sender_id: 'u1',
      receiver_id: 'u2',
      gift_id: 140,
      quantity: 1,
      total_coins: 1,
    });
    // Repeat tap #2 after 3.5s (with a fresh batch_id) -> must merge into visible notification (NOT blocked by hidden type:'gift')
    msgs = mergeAggregatedGiftChatMessage(msgs, {
      id: 'gift_notif_small_b2',
      type: 'gift_notification',
      batch_id: 'repeat-batch-2',
      event_ids: [202],
      sender_id: 'u1',
      sender_name: 'Nour',
      receiver_id: 'u2',
      receiver_name: 'Sara',
      recipient_mode: 'specific',
      gift_id: 140,
      gift_name: 'الشبشب الطائر',
      quantity: 1,
      total_coins: 1,
    }, 4500);
    // Repeat tap #3 after 4.0s (at 8500ms) for mic group mode test as well
    msgs = mergeAggregatedGiftChatMessage(msgs, {
      id: 'gift_notif_small_b3',
      type: 'gift_notification',
      batch_id: 'repeat-batch-3',
      event_ids: [203],
      sender_id: 'u1',
      sender_name: 'Nour',
      receiver_id: 'u2',
      receiver_name: 'Sara',
      recipient_mode: 'specific',
      gift_id: 140,
      gift_name: 'الشبشب الطائر',
      quantity: 1,
      total_coins: 1,
    }, 8500);

    const visibleNotifs = msgs.filter((m) => m.type === 'gift_notification');
    assert.equal(visibleNotifs.length, 1, '3 repeat taps within window must produce 1 visible chat pill');
    assert.equal(visibleNotifs[0].quantity, 3, 'Counter must increment to 3');

    // Mic-all repeat taps must also merge in-place
    let micMsgs = [];
    micMsgs = mergeAggregatedGiftChatMessage(micMsgs, {
      id: 'gift_notif_mic_1',
      type: 'gift_notification',
      batch_id: 'mic-b1',
      event_ids: [301, 302],
      sender_id: 'u1',
      gift_id: 141,
      recipient_mode: 'mic',
      recipient_ids: ['s1', 's2'],
      quantity: 2,
      total_coins: 6,
    }, 1000);
    micMsgs = mergeAggregatedGiftChatMessage(micMsgs, {
      id: 'gift_notif_mic_2',
      type: 'gift_notification',
      batch_id: 'mic-b2',
      event_ids: [303, 304],
      sender_id: 'u1',
      gift_id: 141,
      recipient_mode: 'mic',
      recipient_ids: ['s1', 's2'],
      quantity: 2,
      total_coins: 6,
    }, 5000);
    assert.equal(micMsgs.length, 1);
    assert.equal(micMsgs[0].quantity, 4);

    // 3. DOM checks: VehicleEntranceOverlay scrim + GiftPresentation small video scrim + seat-targeted positioning
    const container = shim.doc.createElement('div');
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <VehicleEntranceOverlay
              container={container}
              entrance={{
                key: 'v-scrim-test',
                user_name: 'Nour',
                name_en: 'Phantom',
                style_meta: {
                  video_url: 'https://demo.supabase.co/storage/v1/object/public/Gifts/phantom.mp4',
                  blend_mode: 'screen',
                },
              }}
              onComplete={() => {}}
            />
          </I18nextProvider>
        );
      });
      mounted = true;
      assert.ok(container.querySelector('[data-testid="vehicle-video-scrim"]'), 'Vehicle video must render dark scrim');

      const smallVideoGift = {
        id: 'small-vid-1',
        name_en: 'Rose Video',
        cost: 20,
        display_size: 'small',
        effect_level: 'small',
        animation_asset_url: 'https://demo.supabase.co/storage/v1/object/public/Gifts/rose.mp4',
        animation_asset_type: 'video/mp4',
      };
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation key="small-vid-1" gift={smallVideoGift} surface="room" container={container} muted onComplete={() => {}} />
          </I18nextProvider>
        );
      });
      assert.ok(container.querySelector('[data-testid="gift-video-scrim"]'), 'Small tier video gift must also render dark spotlight scrim');

      let seatCompleted = false;
      const slipperGift = {
        id: 140,
        code: 'FAMO_FLYING_SLIPPER',
        name_en: 'Flying Slipper',
        cost: 1,
        display_size: 'small',
        effect_level: 'small',
        animation_asset_url: '/slipper.png',
        icon_url: '/slipper.png',
        targetPosition: { x: 110, y: 185 },
      };
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftPresentation key="slipper-140" gift={slipperGift} surface="room" container={container} muted onComplete={() => { seatCompleted = true; }} />
          </I18nextProvider>
        );
      });
      const seatFrame = container.querySelector('[data-seat-targeted="true"]');
      assert.ok(seatFrame, 'Seat-targeted small gift must mark [data-seat-targeted="true"]');
      const leftPx = parseFloat(seatFrame.style.left);
      assert.ok(leftPx > 60 && leftPx < 190, `Seat gift left (${leftPx}) should anchor near targetPosition.x (110), not center`);
      assert.equal(seatCompleted, false);
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      container.parentNode?.removeChild(container);
      mount.parentNode?.removeChild(mount);
    }
  });

  test('SeatSlapGiftLayer targets single seat, Send-to-All seats, Repeat motion-only audio, resize adaptation, and vehicle/orb layering', async () => {
    assert.equal(isSeatSlapGift({ code: 'FAMO_FLYING_SLIPPER', id: 140 }), true);
    assert.equal(isSeatSlapGift({ gift_code: 'FAMO_OLD_SNEAKER', gift_id: 141 }), true);
    assert.equal(isSeatSlapGift({ id: 140 }), true);
    assert.equal(isSeatSlapGift({ id: 141 }), true);
    assert.equal(isSeatSlapGift({ code: 'ROSE', id: 1 }), false);

    // Source checks for sound_key/is_repeat propagation, no circular flight orb, and top vehicle z-index
    const liveRoomSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/LiveRoomPage.jsx'), 'utf8');
    const giftPanelSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/GiftPanel.jsx'), 'utf8');
    const interactionSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/RoomGiftInteractionLayer.jsx'), 'utf8');
    const vehicleCssSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/cosmetics/vehicle-entrance.css'), 'utf8');
    const roomSeatsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/RoomSeats.jsx'), 'utf8');

    assert.match(liveRoomSrc, /isSeatSlapGift/);
    assert.match(liveRoomSrc, /SeatSlapGiftLayer/);
    assert.match(liveRoomSrc, /sound_key:\s*gift\.sound_key \|\| null/);
    assert.match(liveRoomSrc, /is_repeat:\s*true/);
    assert.match(giftPanelSrc, /sound_key/);
    assert.equal(interactionSrc.includes('rounded-full flex items-center justify-center border border-white/25'), false);
    assert.match(vehicleCssSrc, /\.famo-vehicle-video-scrim[\s\S]*z-index:\s*10050/);
    assert.match(vehicleCssSrc, /\.famo-vehicle-video-layer[\s\S]*z-index:\s*10051/);
    assert.match(vehicleCssSrc, /\.famo-vehicle-stage--video[\s\S]*z-index:\s*10053/);
    assert.match(vehicleCssSrc, /rgba\(2,\s*6,\s*23,\s*0\.97\)/);
    assert.match(roomSeatsSrc, /bg-slate-900\/50 border-white\/25/);

    // Mock fetch (for Lottie JSON) & Audio (to verify single-play + Repeat mute + stop on complete)
    const prevFetch = globalThis.fetch;
    const prevAudio = globalThis.Audio;
    const prevDocWidth = Object.getOwnPropertyDescriptor(shim.doc.documentElement, 'clientWidth');
    const prevDocHeight = Object.getOwnPropertyDescriptor(shim.doc.documentElement, 'clientHeight');

    const audioEvents = [];
    class SlapMockAudio {
      constructor(src) {
        this.src = src;
        this.muted = false;
        this.volume = 1;
        this.paused = true;
        this.currentTime = 0;
        this.stopped = false;
        audioEvents.push({ type: 'new', src, instance: this });
      }
      play() {
        this.paused = false;
        audioEvents.push({ type: 'play', src: this.src, instance: this });
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
        audioEvents.push({ type: 'pause', src: this.src, instance: this });
      }
    }

    const fakeLottieJson = { v: '5.7.4', fr: 30, ip: 0, op: 60, w: 360, h: 400, layers: [] };
    globalThis.__FAMO_LOTTIE_INSTANCES__ = [];
    clearSeatSlapLottieCache();

    const makeSeatEl = (x, y) => ({
      getBoundingClientRect: () => ({ left: x - 44, top: y - 54, width: 88, height: 108, right: x + 44, bottom: y + 54 }),
      querySelector: () => ({
        getBoundingClientRect: () => ({ left: x - 24, top: y - 24, width: 48, height: 48, right: x + 24, bottom: y + 24 }),
      }),
    });

    let seatPosRight = makeSeatEl(290, 200);
    let seatPosLeft = makeSeatEl(90, 200);
    const micSeatRefs = { current: { u1: seatPosRight, u2: seatPosLeft } };

    // Verify computeSeatSlapLayout math (left-edge seat flips horizontally; right seat does not)
    const layout = computeSeatSlapLayout({
      recipientIds: ['u1', 'u2'],
      micSeatRefs,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    assert.equal(layout.length, 2);
    assert.equal(layout[0].uid, 'u1');
    assert.equal(layout[0].flipped, false);
    assert.equal(layout[1].uid, 'u2');
    assert.equal(layout[1].flipped, true, 'Left-edge seat on mobile must flip inward to stay inside viewport');

    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);
    let mounted = false;

    try {
      globalThis.Audio = SlapMockAudio;
      globalThis.fetch = async (url) => ({
        ok: true,
        json: async () => JSON.parse(JSON.stringify(fakeLottieJson)),
      });
      Object.defineProperty(shim.doc.documentElement, 'clientWidth', { configurable: true, value: 390 });
      Object.defineProperty(shim.doc.documentElement, 'clientHeight', { configurable: true, value: 844 });

      const completedIds = [];

      // 1. Single recipient burst with playAudio: true -> Lottie loads -> 1 Audio.play -> onComplete -> Audio.pause
      await act(async () => {
        root.render(
          <SeatSlapGiftLayer
            micSeatRefs={micSeatRefs}
            muted={false}
            onBurstComplete={(id) => completedIds.push(id)}
            bursts={[
              {
                id: 'b-single',
                senderId: 'me',
                giftId: 140,
                giftCode: 'FAMO_FLYING_SLIPPER',
                animationUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/animations/slipper.json',
                fallbackIconUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/icons/slipper.svg',
                soundUrl: 'https://demo.supabase.co/storage/v1/object/public/room-songs/gift-sounds/slipper.wav',
                durationMs: 2000,
                recipientIds: ['u1'],
                playAudio: true,
              },
            ]}
          />
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      mounted = true;

      const singleItems = shim.doc.body.querySelectorAll('[data-testid="seat-slap-gift-item"]');
      assert.equal(singleItems.length, 1);
      assert.equal(singleItems[0].getAttribute('data-recipient-id'), 'u1');
      assert.equal(shim.doc.body.querySelector('[data-testid="seat-slap-gift-layer"]').className.includes('pointer-events-none'), true);

      assert.equal(globalThis.__FAMO_LOTTIE_INSTANCES__.length, 1);
      await act(async () => {
        globalThis.__FAMO_LOTTIE_INSTANCES__[0].onDOMLoaded?.();
      });
      assert.equal(audioEvents.filter((e) => e.type === 'play').length, 1, 'Initial send plays WAV sound ONCE');

      await act(async () => {
        globalThis.__FAMO_LOTTIE_INSTANCES__[0].onComplete?.();
      });
      assert.ok(audioEvents.some((e) => e.type === 'pause'), 'Audio must stop cleanly on animation completion');
      assert.deepEqual(completedIds, ['b-single']);

      // 2. Send-to-All burst across 2 seated users -> 2 overlays simultaneously, ONLY 1 additional Audio.play total
      await act(async () => {
        root.render(
          <SeatSlapGiftLayer
            micSeatRefs={micSeatRefs}
            muted={false}
            onBurstComplete={(id) => completedIds.push(id)}
            bursts={[
              {
                id: 'b-all',
                senderId: 'me',
                giftId: 141,
                giftCode: 'FAMO_OLD_SNEAKER',
                animationUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/animations/sneaker.json',
                fallbackIconUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/icons/sneaker.svg',
                soundUrl: 'https://demo.supabase.co/storage/v1/object/public/room-songs/gift-sounds/sneaker.wav',
                durationMs: 2000,
                recipientIds: ['u1', 'u2'],
                playAudio: true,
              },
            ]}
          />
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      const allItems = shim.doc.body.querySelectorAll('[data-testid="seat-slap-gift-item"]');
      assert.equal(allItems.length, 2, 'Send to All must spawn slap overlay for both seated users');
      assert.equal(globalThis.__FAMO_LOTTIE_INSTANCES__.length, 2);

      await act(async () => {
        globalThis.__FAMO_LOTTIE_INSTANCES__.forEach((inst) => inst.onDOMLoaded?.());
      });
      assert.equal(audioEvents.filter((e) => e.type === 'play').length, 2, 'Send to All must NOT stack 2 audio instances');

      // Resize event adapts rendered left coordinate when seat moves
      const prevLeft = allItems[0].style.left;
      seatPosRight = makeSeatEl(230, 180);
      micSeatRefs.current.u1 = seatPosRight;
      await act(async () => {
        Object.defineProperty(shim.doc.documentElement, 'clientWidth', { configurable: true, value: 320 });
        globalThis.dispatchEvent({ type: 'resize' });
      });
      const updatedItems = shim.doc.body.querySelectorAll('[data-testid="seat-slap-gift-item"]');
      assert.notEqual(updatedItems[0].style.left, prevLeft, 'Resize must recalculate seat overlay position');

      // Complete both simultaneous targets -> triggers onBurstComplete('b-all')
      await act(async () => {
        [...globalThis.__FAMO_LOTTIE_INSTANCES__].forEach((inst) => inst.onComplete?.());
      });
      assert.equal(completedIds.includes('b-all'), true);

      // 3. Repeat burst (playAudio: false) -> renders slap motion cleanly with ZERO additional Audio.play calls
      const playsBeforeRepeat = audioEvents.filter((e) => e.type === 'play').length;
      await act(async () => {
        root.render(
          <SeatSlapGiftLayer
            micSeatRefs={micSeatRefs}
            muted={false}
            onBurstComplete={(id) => completedIds.push(id)}
            bursts={[
              {
                id: 'b-repeat',
                senderId: 'me',
                giftId: 140,
                giftCode: 'FAMO_FLYING_SLIPPER',
                animationUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/animations/slipper.json',
                fallbackIconUrl: 'https://demo.supabase.co/storage/v1/object/public/Gifts/icons/slipper.svg',
                soundUrl: 'https://demo.supabase.co/storage/v1/object/public/room-songs/gift-sounds/slipper.wav',
                durationMs: 2000,
                recipientIds: ['u1'],
                playAudio: false,
              },
            ]}
          />
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      assert.equal(shim.doc.body.querySelectorAll('[data-testid="seat-slap-gift-item"]').length, 1);
      await act(async () => {
        globalThis.__FAMO_LOTTIE_INSTANCES__.forEach((inst) => inst.onDOMLoaded?.());
      });
      assert.equal(audioEvents.filter((e) => e.type === 'play').length, playsBeforeRepeat, 'Repeat must replay motion WITHOUT replaying audio');

      // Empty bursts unmounts portal cleanly
      await act(async () => {
        root.render(<SeatSlapGiftLayer micSeatRefs={micSeatRefs} muted={false} bursts={[]} />);
      });
      assert.equal(shim.doc.body.querySelector('[data-testid="seat-slap-gift-layer"]'), null);
    } finally {
      clearSeatSlapLottieCache();
      delete globalThis.__FAMO_LOTTIE_INSTANCES__;
      globalThis.fetch = prevFetch;
      globalThis.Audio = prevAudio;
      if (prevDocWidth) Object.defineProperty(shim.doc.documentElement, 'clientWidth', prevDocWidth);
      if (prevDocHeight) Object.defineProperty(shim.doc.documentElement, 'clientHeight', prevDocHeight);
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      mount.parentNode?.removeChild(mount);
    }
  });
});

describe('Phase 10.28: Voice Rooms Final Touch — Footer, Global Marquee, Seat Lock, Voice DSP & Room Levels', () => {
  let shim;
  let enJson;
  let arJson;
  let i18nEn;
  let i18nAr;
  let RoomModals;

  const findReactProps = (node) => {
    if (!node) return null;
    const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
    return key ? node[key] : null;
  };

  before(async () => {
    if (!import.meta.env) {
      import.meta.env = {};
    }
    ({ default: RoomModals } = await import('../../src/components/room/RoomModals.jsx'));
    shim = installDomShim();
    enJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales/en.json'), 'utf8'));
    arJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales/ar.json'), 'utf8'));

    i18nEn = i18next.createInstance();
    await i18nEn.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
      interpolation: { escapeValue: false },
    });

    i18nAr = i18next.createInstance();
    await i18nAr.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: { ar: { translation: arJson }, en: { translation: enJson } },
      interpolation: { escapeValue: false },
    });
  });

  after(() => {
    shim?.restore();
  });

  test('21-locale i18n parity for Phase 10.28 Global Message, Seat Lock, Voice Filter & Level Tier keys', () => {
    const required = {
      's3.globalMessage.cost_cooldown_hint': [],
      's2.liveRoom.globalMsgErrCooldown': [],
      's2.roomChat.globalMessageCooldownSeconds': ['{{seconds}}'],
      's2.roomModals.seatLockedNotice': [],
      's2.roomCore.voiceFilterDesc_none': [],
      's2.roomCore.voiceFilterDesc_baby': [],
      's2.roomCore.voiceFilterDesc_chipmunk': [],
      's2.roomCore.voiceFilterDesc_deep': [],
      's2.roomCore.voiceFilterDesc_echo': [],
      's2.roomCore.voiceFilterDesc_radio': [],
      's2.roomCore.voiceFilterMonitor': [],
      's2.roomCore.voiceFilterReset': [],
      's2.roomCore.levelTier_bronze': [],
      's2.roomCore.levelTier_silver': [],
      's2.roomCore.levelTier_gold': [],
      's2.roomCore.levelTier_diamond': [],
      's2.roomCore.levelTier_royal': [],
    };

    const flatten = (obj, prefix = '') => {
      const out = new Set();
      for (const [k, v] of Object.entries(obj || {})) {
        const p = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const sub of flatten(v, p)) out.add(sub);
        } else {
          out.add(p);
        }
      }
      return out;
    };

    const enKeys = flatten(enJson);
    for (const lang of LOCALES) {
      const json = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales', `${lang}.json`), 'utf8'));
      const keys = flatten(json);
      assert.equal(keys.size, enKeys.size, `${lang}.json leaf key count must match en.json`);
      for (const [keyPath, placeholders] of Object.entries(required)) {
        const val = keyPath.split('.').reduce((acc, part) => acc?.[part], json);
        assert.equal(typeof val, 'string', `${lang}.json missing ${keyPath}`);
        assert.ok(val.trim().length > 0, `${lang}.json empty ${keyPath}`);
        for (const ph of placeholders) {
          assert.ok(val.includes(ph), `${lang}.json ${keyPath} missing ${ph}`);
        }
      }
      assert.match(json.s3.globalMessage.cost_cooldown_hint, /[9۹][0۰]/, `${lang}.json cost_cooldown_hint must mention 90`);
      assert.match(json.s2.liveRoom.globalMsgErrCooldown, /[9۹][0۰]/, `${lang}.json globalMsgErrCooldown must mention 90`);
    }
  });

  test('RoomChat enforces exact footer DOM order, text-base 16px mobile input font, zero footer voice-filter button, and localized legacy welcome message', async () => {
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    const baseChatProps = {
      chatScrollRef: { current: null },
      chatBottomRef: { current: null },
      visibleMessages: [],
      effectiveSeats: [{ seat_no: 1, user_id: null, locked: false }],
      user: { id: 'viewer-1' },
      isJoinedToRoom: true,
      text: 'Hello',
      setText: () => {},
      sendText: () => {},
      openGiftPanelForAll: () => {},
      setShowEmojiPanel: () => {},
      setIsGlobalMsgMode: () => {},
      setShowTemplates: () => {},
      setGlobalMsgText: () => {},
      requestMic: () => {},
      showFilterPanel: false,
      setShowFilterPanel: () => {},
      changeVoiceFilter: () => {},
      activeFilter: 'baby',
    };

    let mounted = false;
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <I18nextProvider i18n={i18nAr}>
              <RoomChat
                {...baseChatProps}
                room={{
                  id: 'room-welcome-legacy',
                  chat_disabled: false,
                  welcome_message: 'Welcome to the room! 🎤 Respect everyone and enjoy the conversation.',
                }}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      mounted = true;

      const micBtn = mount.querySelector('[data-testid="room-footer-mic-btn"]');
      assert.ok(micBtn, 'Expected room-footer-mic-btn');
      const footerRow = micBtn.parentNode;
      assert.ok(footerRow, 'Expected footer row container');
      assert.equal(footerRow.childNodes.length, 5, 'Footer row must contain exactly 5 ordered items');

      const [childMic, childCapsule, childGlobal, childEmoji, childGift] = footerRow.childNodes;
      assert.equal(childMic.getAttribute('data-testid'), 'room-footer-mic-btn');
      assert.ok(childCapsule.querySelector('[data-testid="room-footer-send-btn"]'), 'Input capsule must contain room-footer-send-btn');
      const inputEl = childCapsule.querySelector('input');
      assert.ok(inputEl, 'Input capsule must contain <input>');
      assert.match(inputEl.getAttribute('class') || '', /\btext-base\b/, 'Mobile input font must be text-base (16px) to avoid iOS zoom');
      assert.equal(childGlobal.getAttribute('data-testid'), 'room-footer-global-btn');
      assert.equal(childEmoji.getAttribute('data-testid'), 'room-emoji-anchor');
      assert.equal(childGift.getAttribute('data-testid'), 'room-gift-anchor');

      assert.equal(
        footerRow.textContent.includes(arJson.s2.roomCore.voiceFiltersHeading),
        false,
        'Footer must not contain any voice filters label/button'
      );
      const roomChatSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/RoomChat.jsx'), 'utf8');
      assert.doesNotMatch(roomChatSrc, /VoiceEffectsPanel/, 'RoomChat must not render VoiceEffectsPanel inside footer');
      assert.doesNotMatch(roomChatSrc, /SlidersHorizontal/, 'RoomChat footer must not include voice filter slider icon');

      // Legacy English default welcome string translates to Arabic when lng === 'ar'
      assert.equal(
        mount.textContent.includes(arJson.s2.roomChat.defaultWelcomeMessage),
        true,
        'Legacy English default welcome message must localize to Arabic'
      );
      assert.equal(
        mount.textContent.includes('Respect everyone and enjoy the conversation'),
        false,
        'Legacy English welcome text must not leak raw English in Arabic mode'
      );

      // Custom host welcome message renders verbatim
      const customWelcome = 'أهلاً وسهلاً بالجميع في سهرتنا الليلة 🎶';
      await act(async () => {
        root.render(
          <MemoryRouter>
            <I18nextProvider i18n={i18nAr}>
              <RoomChat
                {...baseChatProps}
                room={{
                  id: 'room-welcome-custom',
                  chat_disabled: false,
                  welcome_message: customWelcome,
                }}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      assert.equal(mount.textContent.includes(customWelcome), true, 'Custom host welcome message must render verbatim');
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      mount.parentNode?.removeChild(mount);
    }
  });

  test('GlobalMessageBanner enforces 44px strip, 18s-28s duration scaling, LTR/RTL track classes, 2x ✦ repeat, jump action & GlobalMessageComposer cooldown countdown', async () => {
    const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/room/global-message-banner.css'), 'utf8');
    assert.match(cssSrc, /height:\s*44px;/);
    assert.match(cssSrc, /\.famo-global-message__track--ltr/);
    assert.match(cssSrc, /\.famo-global-message__track--rtl/);

    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    const findByClassToken = (rootEl, token) => {
      const matches = [];
      const walk = (n) => {
        if (n.nodeType === 1) {
          const cls = n.getAttribute('class') || '';
          if (cls.split(/\s+/).includes(token)) matches.push(n);
        }
        for (const c of n.childNodes) walk(c);
      };
      walk(rootEl);
      return matches;
    };

    let jumpedMsg = null;
    let mounted = false;
    try {
      // Short message in LTR -> 18s clamp, --ltr, 2x ✦, clickable jump
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <GlobalMessageBanner
              activeGlobalMsg={{ id: 'gm-1', room_id: 'r-target', senderName: 'Ali', message: 'Hi!' }}
              onGlobalMsgClick={(msg) => { jumpedMsg = msg; }}
            />
          </I18nextProvider>
        );
      });
      mounted = true;

      const btn = findByClassToken(mount, 'famo-global-message')[0];
      assert.ok(btn, 'Expected .famo-global-message button');
      assert.equal(btn.style.height, '44px');
      assert.equal(btn.hasAttribute('disabled'), false);

      const ltrTrack = findByClassToken(mount, 'famo-global-message__track--ltr')[0];
      assert.ok(ltrTrack, 'Expected LTR track class in English');
      assert.equal(ltrTrack.style.animationDuration, '18s', 'Short messages clamp to 18s');
      assert.equal((ltrTrack.textContent.match(/✦/g) || []).length, 2, 'Expected 2x ✦ separators');
      assert.equal((ltrTrack.textContent.match(/Hi!/g) || []).length, 2, 'Expected 2x repeated message text');
      assert.equal(mount.textContent.includes(enJson.s2.roomCore.tapBanner), true);

      await act(async () => {
        findReactProps(btn).onClick({});
      });
      assert.equal(jumpedMsg?.room_id, 'r-target');

      // Mid-length message (50 chars -> round(14 + 50*0.14) = 21s)
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <GlobalMessageBanner
              activeGlobalMsg={{ id: 'gm-2', room_id: 'r-2', senderName: 'Nour', message: 'A'.repeat(50) }}
              onGlobalMsgClick={() => {}}
            />
          </I18nextProvider>
        );
      });
      assert.equal(findByClassToken(mount, 'famo-global-message__track--ltr')[0].style.animationDuration, '21s');

      // Very long message in RTL -> 28s clamp + --rtl class + non-clickable disables jump action
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nAr}>
            <GlobalMessageBanner
              activeGlobalMsg={{ id: 'gm-3', room_id: 'r-3', senderName: 'سارة', message: 'م'.repeat(140) }}
            />
          </I18nextProvider>
        );
      });
      const rtlBtn = findByClassToken(mount, 'famo-global-message')[0];
      const rtlTrack = findByClassToken(mount, 'famo-global-message__track--rtl')[0];
      assert.ok(rtlTrack, 'Expected RTL track class in Arabic');
      assert.equal(rtlTrack.style.animationDuration, '28s', 'Long messages clamp to 28s');
      assert.equal(rtlBtn.hasAttribute('disabled'), true);
      assert.equal(findByClassToken(mount, 'famo-global-message__action').length, 0);

      // GlobalMessageComposer renders globalMessageCooldownSeconds countdown cleanly in EN and AR
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <GlobalMessageComposer
              globalMsgText="Party in Room 5!"
              setGlobalMsgText={() => {}}
              sendingGlobalMsg={false}
              sendGlobalMessage={() => {}}
              showTemplates={false}
              setShowTemplates={() => {}}
              globalMsgCooldown
              globalMsgCooldownSeconds={47}
              setIsGlobalMsgMode={() => {}}
            />
          </I18nextProvider>
        );
      });
      assert.equal(mount.textContent.includes('Wait 47s before sending another global message'), true);
      const sendBtn = findByClassToken(mount, 'global-message-send')[0];
      assert.equal(sendBtn.hasAttribute('disabled'), true, 'Send button must be disabled during cooldown');

      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nAr}>
            <GlobalMessageComposer
              globalMsgText="أهلاً بالجميع!"
              setGlobalMsgText={() => {}}
              sendingGlobalMsg={false}
              sendGlobalMessage={() => {}}
              showTemplates={false}
              setShowTemplates={() => {}}
              globalMsgCooldown
              globalMsgCooldownSeconds={47}
              setIsGlobalMsgMode={() => {}}
            />
          </I18nextProvider>
        );
      });
      assert.equal(mount.textContent.includes('انتظر 47 ثانية قبل إرسال رسالة عامة أخرى'), true);
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      mount.parentNode?.removeChild(mount);
    }
  });

  test('RoomSeats & RoomModals render locked seat icon/label, hide Take Mic behind seat-menu-locked-notice, and open voice-filters-modal with 6 presets + Reset', async () => {
    const prevLocation = globalThis.location;
    globalThis.location = { origin: 'https://getfamo.com', pathname: '/', search: '' };
    const seatsMount = shim.doc.createElement('div');
    const modalsMount = shim.doc.createElement('div');
    shim.doc.body.appendChild(seatsMount);
    shim.doc.body.appendChild(modalsMount);
    const seatsRoot = createRoot(seatsMount);
    const modalsRoot = createRoot(modalsMount);

    let seatsMounted = false;
    let modalsMounted = false;
    const filterSelections = [];

    try {
      // 1. RoomSeats locked empty seat vs unlocked empty seat
      await act(async () => {
        seatsRoot.render(
          <I18nextProvider i18n={i18nEn}>
            <RoomSeats
              loading={false}
              effectiveSeats={[
                { seat_no: 1, user_id: null, locked: false },
                { seat_no: 2, user_id: null, locked: true },
              ]}
              user={{ id: 'viewer-1' }}
            />
          </I18nextProvider>
        );
      });
      seatsMounted = true;

      assert.equal(seatsMount.querySelector('[data-testid="room-seat-locked-avatar-1"]'), null);
      const lockedAvatar = seatsMount.querySelector('[data-testid="room-seat-locked-avatar-2"]');
      assert.ok(lockedAvatar, 'Locked empty seat must render room-seat-locked-avatar-2');
      assert.ok(lockedAvatar.querySelector('svg'), 'Locked seat avatar must contain Lucide Lock <svg>');
      assert.equal(seatsMount.textContent.includes(enJson.s2.roomCore.locked), true);
      assert.equal(seatsMount.textContent.includes(enJson.s2.roomCore.emptySeat), true);

      // 2. RoomModals locked empty seat hides Take Mic & Move Here behind seat-menu-locked-notice + Unlock Seat <svg>
      const baseModalsProps = {
        user: { id: 'mod-1' },
        canModerate: true,
        micMode: 'open',
        inviteOnlyMode: false,
        seatMenuOpen: true,
        seatMenuSeatNo: 2,
        seatMenuSeatLocked: true,
        effectiveSeats: [
          { seat_no: 1, user_id: 'someone-else', locked: false },
          { seat_no: 2, user_id: null, locked: true },
        ],
        closeSeatMenu: () => {},
        takeMicSeat: async () => {},
        moveMicSeat: async () => {},
        setSeatLocked: async () => {},
        room: { id: 'room-1', owner_user_id: 'owner-1' },
        activeFilter: 'baby',
        changeVoiceFilter: async (id) => { filterSelections.push(id); },
      };

      await act(async () => {
        modalsRoot.render(
          <MemoryRouter>
            <I18nextProvider i18n={i18nEn}>
              <RoomModals {...baseModalsProps} />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      modalsMounted = true;

      const lockedNotice = modalsMount.querySelector('[data-testid="seat-menu-locked-notice"]');
      assert.ok(lockedNotice, 'Locked empty seat menu must render seat-menu-locked-notice');
      assert.ok(lockedNotice.textContent.includes(enJson.s2.roomModals.seatLockedNotice));
      assert.equal(modalsMount.textContent.includes(enJson.s2.roomModals.takeMic), false, 'Take Mic must be hidden while seat is locked');
      assert.equal(modalsMount.textContent.includes(enJson.s2.roomModals.moveHere), false, 'Move Here must be hidden while seat is locked');

      const unlockBtn = modalsMount
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.s2.roomModals.unlockSeat));
      assert.ok(unlockBtn, 'Expected Unlock Seat button');
      assert.ok(unlockBtn.querySelector('svg'), 'Unlock Seat button must contain Lucide <svg> icon');

      // Unlocked empty seat shows Take Mic & Lock Seat <svg>
      await act(async () => {
        modalsRoot.render(
          <MemoryRouter>
            <I18nextProvider i18n={i18nEn}>
              <RoomModals
                {...baseModalsProps}
                seatMenuSeatLocked={false}
                effectiveSeats={[
                  { seat_no: 1, user_id: 'someone-else', locked: false },
                  { seat_no: 2, user_id: null, locked: false },
                ]}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });
      assert.equal(modalsMount.querySelector('[data-testid="seat-menu-locked-notice"]'), null);
      assert.equal(modalsMount.textContent.includes(enJson.s2.roomModals.takeMic), true);
      const lockBtn = modalsMount
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.s2.roomModals.lockSeat) && !b.textContent.includes(enJson.s2.roomModals.unlockSeat));
      assert.ok(lockBtn, 'Expected Lock Seat button');
      assert.ok(lockBtn.querySelector('svg'), 'Lock Seat button must contain Lucide <svg> icon');

      // 3. Clicking seat-menu-voice-filters-btn on own seat opens voice-filters-modal with all 6 presets + Reset button
      await act(async () => {
        modalsRoot.render(
          <MemoryRouter>
            <I18nextProvider i18n={i18nEn}>
              <RoomModals
                {...baseModalsProps}
                seatMenuSeatNo={1}
                seatMenuSeatLocked={false}
                effectiveSeats={[
                  { seat_no: 1, user_id: 'mod-1', locked: false },
                  { seat_no: 2, user_id: null, locked: false },
                ]}
              />
            </I18nextProvider>
          </MemoryRouter>
        );
      });

      const voiceFiltersBtn = modalsMount.querySelector('[data-testid="seat-menu-voice-filters-btn"]');
      assert.ok(voiceFiltersBtn, 'Own seat menu must render seat-menu-voice-filters-btn');
      assert.equal(modalsMount.querySelector('[data-testid="voice-filters-modal"]'), null);

      await act(async () => {
        findReactProps(voiceFiltersBtn).onClick({ stopPropagation() {}, preventDefault() {} });
      });

      const vfModal = modalsMount.querySelector('[data-testid="voice-filters-modal"]');
      assert.ok(vfModal, 'Clicking seat-menu-voice-filters-btn must open voice-filters-modal');
      for (const f of VOICE_FILTERS) {
        const label = enJson.s2.roomCore[`voiceFilter_${f.id}`];
        const desc = enJson.s2.roomCore[`voiceFilterDesc_${f.id}`];
        assert.equal(vfModal.textContent.includes(label), true, `voice-filters-modal missing preset ${label}`);
        assert.equal(vfModal.textContent.includes(desc), true, `voice-filters-modal missing desc ${desc}`);
      }

      const resetBtn = vfModal
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.s2.roomCore.voiceFilterReset));
      assert.ok(resetBtn, 'voice-filters-modal must show Reset button when filter != none');

      await act(async () => {
        findReactProps(resetBtn).onClick({ stopPropagation() {}, preventDefault() {} });
      });
      assert.deepEqual(filterSelections, ['none']);

      // VoiceEffectsPanel Monitor toggle check
      let monitorToggledTo = null;
      await act(async () => {
        modalsRoot.render(
          <I18nextProvider i18n={i18nEn}>
            <VoiceEffectsPanel
              activeFilter="echo"
              changeVoiceFilter={() => {}}
              monitorEnabled={false}
              onToggleMonitor={(next) => { monitorToggledTo = next; }}
            />
          </I18nextProvider>
        );
      });
      const monitorBtn = modalsMount
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.s2.roomCore.voiceFilterMonitor));
      assert.ok(monitorBtn, 'VoiceEffectsPanel must render Monitor toggle button');
      await act(async () => {
        findReactProps(monitorBtn).onClick({ stopPropagation() {}, preventDefault() {} });
      });
      assert.equal(monitorToggledTo, true);
    } finally {
      if (seatsMounted) {
        await act(async () => { seatsRoot.unmount(); });
      }
      if (modalsMounted) {
        await act(async () => { modalsRoot.unmount(); });
      }
      seatsMount.parentNode?.removeChild(seatsMount);
      modalsMount.parentNode?.removeChild(modalsMount);
      if (prevLocation === undefined) delete globalThis.location;
      else globalThis.location = prevLocation;
    }
  });

  test('RoomHeader renders inline GiftAudioControlPill (data-gift-audio-state) and level badge opens RoomCardModal with bronze..royal tier styling', async () => {
    const origRpc = supabase.rpc;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async () => ({ data: { host_muted: false }, error: null });
    supabase.channel = () => {
      const ch = {
        on() { return ch; },
        subscribe() { return ch; },
      };
      return ch;
    };
    supabase.removeChannel = async () => {};

    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    const tiers = [
      { level: 1, xp: 0, tier: 'bronze', label: enJson.s2.roomCore.levelTier_bronze },
      { level: 15, xp: getRoomXpThresholdForLevel(15), tier: 'silver', label: enJson.s2.roomCore.levelTier_silver },
      { level: 35, xp: getRoomXpThresholdForLevel(35), tier: 'gold', label: enJson.s2.roomCore.levelTier_gold },
      { level: 60, xp: getRoomXpThresholdForLevel(60), tier: 'diamond', label: enJson.s2.roomCore.levelTier_diamond },
      { level: 95, xp: getRoomXpThresholdForLevel(95), tier: 'royal', label: enJson.s2.roomCore.levelTier_royal },
    ];

    let mounted = false;
    try {
      for (const tc of tiers) {
        await act(async () => {
          root.render(
            <MemoryRouter>
              <I18nextProvider i18n={i18nEn}>
                <GiftAudioProvider surface="room" contextId={`room-hdr-${tc.level}`} isHost userId="host-1">
                  <RoomHeader
                    room={{ id: `room-hdr-${tc.level}`, title: 'Studio Lounge', room_level: tc.level, room_xp: tc.xp, is_locked: false }}
                    hostUser={{ id: 'host-1', name: 'Host' }}
                    showGiftAudioPill
                    onLeave={() => {}}
                  />
                </GiftAudioProvider>
              </I18nextProvider>
            </MemoryRouter>
          );
        });
        mounted = true;

        const audioPill = mount.querySelector('[data-gift-audio-state]');
        assert.ok(audioPill, 'RoomHeader top bar must render inline GiftAudioControlPill when showGiftAudioPill=true');
        assert.equal(audioPill.getAttribute('data-gift-audio-state'), 'active');
        const topBarRight = audioPill.parentNode;
        assert.ok(
          topBarRight.querySelectorAll('button').some((b) => b.getAttribute('aria-label') === enJson.s2.roomCore.leaveRoom),
          'GiftAudioControlPill must live inline inside the RoomHeader top bar next to Leave button'
        );

        const badge = mount.querySelector('[data-testid="room-header-level-badge"]');
        assert.ok(badge, 'Expected room-header-level-badge');
        assert.equal(badge.getAttribute('data-level-tier'), tc.tier);
        assert.ok(badge.textContent.includes(`Lv.${tc.level}`));

        await act(async () => {
          findReactProps(badge).onClick({ stopPropagation() {}, preventDefault() {} });
        });

        const cardProgress = mount.querySelector('[data-testid="room-card-level-progress"]');
        assert.ok(cardProgress, 'Clicking room-header-level-badge must open room-card-level-progress modal');
        assert.equal(cardProgress.getAttribute('data-level-tier'), tc.tier);
        assert.equal(cardProgress.textContent.includes(tc.label), true, `Expected tier badge ${tc.label}`);

        // Close modal before next tier render
        const closeBtn = mount
          .querySelectorAll('button')
          .find((b) => b.getAttribute('aria-label') === enJson.s2.roomCore.close);
        assert.ok(closeBtn, 'Expected RoomCardModal close button');
        await act(async () => {
          findReactProps(closeBtn).onClick({ stopPropagation() {}, preventDefault() {} });
        });
      }
    } finally {
      if (mounted) {
        await act(async () => { root.unmount(); });
      }
      mount.parentNode?.removeChild(mount);
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
    }
  });

  test('roomLevelUtils & SQL migration 20261123131500 match strict monotonic Lv.1..100 XP curve, 90s cooldown, seat_locked, 2 XP/msg, and safe backfill', () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261123131500_phase10_28_voice_rooms_final_touch.sql'),
      'utf8'
    );

    const sqlFormula = (lvl) => {
      const fixed = [0, 0, 5000, 15000, 30000, 50000, 75000, 105000, 145000, 195000, 250000];
      if (lvl <= 10) return fixed[lvl];
      if (lvl <= 20) { const n = lvl - 10; return 250000 + 80000 * n + 5000 * n * (n - 1); }
      if (lvl <= 30) { const n = lvl - 20; return 1500000 + 210000 * n + 10000 * n * (n - 1); }
      if (lvl <= 40) { const n = lvl - 30; return 4500000 + 415000 * n + 15000 * n * (n - 1); }
      if (lvl <= 50) { const n = lvl - 40; return 10000000 + 775000 * n + 25000 * n * (n - 1); }
      if (lvl <= 60) { const n = lvl - 50; return 20000000 + 1330000 * n + 30000 * n * (n - 1); }
      if (lvl <= 75) { const n = lvl - 60; return 36000000 + 1900000 * n + 50000 * n * (n - 1); }
      if (lvl <= 90) { const n = lvl - 75; return 75000000 + 3560000 * n + 60000 * n * (n - 1); }
      const n = lvl - 90;
      return 141000000 + 5360000 * n + 60000 * n * (n - 1);
    };

    assert.equal(ROOM_MAX_LEVEL, 100);
    assert.equal(ROOM_LEVEL_THRESHOLDS.length, 101);
    assert.equal(getRoomXpThresholdForLevel(1), 0);

    for (let lvl = 2; lvl <= 100; lvl += 1) {
      const cur = getRoomXpThresholdForLevel(lvl);
      const prev = getRoomXpThresholdForLevel(lvl - 1);
      assert.ok(cur > prev, `Lv.${lvl} (${cur}) must strictly exceed Lv.${lvl - 1} (${prev})`);
      assert.equal(cur, sqlFormula(lvl), `Lv.${lvl} must match PostgreSQL room_xp_threshold_for_level`);
      assert.equal(calculateRoomLevelFromXp(cur), lvl, `Threshold ${cur} must yield Lv.${lvl}`);
      assert.equal(calculateRoomLevelFromXp(cur - 1), lvl - 1, `Threshold ${cur - 1} must yield Lv.${lvl - 1}`);
    }

    assert.equal(getRoomXpThresholdForLevel(50), 20000000);
    assert.equal(getRoomXpThresholdForLevel(100), 200000000);
    assert.equal(calculateRoomLevelFromXp(250000000), 100);

    assert.equal(getRoomLevelTier(1).id, 'bronze');
    assert.equal(getRoomLevelTier(10).id, 'bronze');
    assert.equal(getRoomLevelTier(11).id, 'silver');
    assert.equal(getRoomLevelTier(29).id, 'silver');
    assert.equal(getRoomLevelTier(30).id, 'gold');
    assert.equal(getRoomLevelTier(49).id, 'gold');
    assert.equal(getRoomLevelTier(50).id, 'diamond');
    assert.equal(getRoomLevelTier(79).id, 'diamond');
    assert.equal(getRoomLevelTier(80).id, 'royal');
    assert.equal(getRoomLevelTier(100).id, 'royal');

    const progressClamp = getRoomLevelProgress({ room_level: 10, room_xp: 0 });
    assert.equal(progressClamp.level, 10);
    assert.equal(progressClamp.totalXp, 250000);

    // SQL static verification
    const sendFnIdx = sql.indexOf('CREATE OR REPLACE FUNCTION famo_private.send_context_global_message');
    assert.ok(sendFnIdx !== -1);
    const sendFnSlice = sql.slice(sendFnIdx, sql.indexOf('ALTER FUNCTION famo_private.send_context_global_message'));
    assert.match(sendFnSlice, /interval\s+'90 seconds'/i);
    assert.doesNotMatch(sendFnSlice, /interval\s+'5 minutes'/i);

    const takeFnIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.take_mic_seat_mod_or_owner');
    assert.ok(takeFnIdx !== -1);
    const takeFnSlice = sql.slice(takeFnIdx, sql.indexOf('ALTER FUNCTION public.take_mic_seat_mod_or_owner'));
    assert.match(takeFnSlice, /'error',\s*'seat_locked'/);
    assert.match(takeFnSlice, /'error',\s*'seat_occupied'/);

    assert.match(sql, /CREATE OR REPLACE FUNCTION famo_private\.trg_award_room_xp_from_message[\s\S]*award_live_room_xp\(NEW\.room_id,\s*2\)/);
    const updateIdx = sql.indexOf('UPDATE public.live_rooms');
    assert.ok(updateIdx !== -1);
    const updateSlice = sql.slice(updateIdx, sql.indexOf(';', updateIdx) + 1);
    assert.match(updateSlice, /SET\s+room_xp\s*=\s*public\.room_xp_threshold_for_level/i);
    assert.equal(/\broom_level\s*=/i.test(updateSlice), false, 'Backfill must never overwrite/reduce room_level');
    assert.match(sql, /famo_competitions\.require_staff_policy\(\)/);
  });

  test('voiceFilters Studio DSP uses famo-pitch-shifter AudioWorklet (no ScriptProcessor), pitch ratios 1.30/1.63/0.72, hall Convolver reverb, monitor toggle & safe fallbacks', async () => {
    const rawFiltersSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lib/voiceFilters.js'), 'utf8');
    assert.match(rawFiltersSrc, /PITCH_WORKLET_NAME\s*=\s*'famo-pitch-shifter'/);
    assert.match(rawFiltersSrc, /registerProcessor\(['"`]\$\{PITCH_WORKLET_NAME\}['"`],\s*FamoPitchShifterProcessor\)/);
    assert.doesNotMatch(rawFiltersSrc, /createScriptProcessor|ScriptProcessorNode/);
    assert.match(rawFiltersSrc, /createPitchWorkletNode\(ctx,\s*1\.30\)/);
    assert.match(rawFiltersSrc, /createPitchWorkletNode\(ctx,\s*1\.63\)/);
    assert.match(rawFiltersSrc, /createPitchWorkletNode\(ctx,\s*0\.72\)/);
    assert.match(rawFiltersSrc, /createConvolver\(\)/);

    const prevAudioCtx = globalThis.AudioContext;
    const prevWebkitAudioCtx = globalThis.webkitAudioContext;
    const prevWorkletNode = globalThis.AudioWorkletNode;
    const prevMediaStream = globalThis.MediaStream;
    const prevBlob = globalThis.Blob;
    const prevCreateObjUrl = globalThis.URL?.createObjectURL;
    const prevRevokeObjUrl = globalThis.URL?.revokeObjectURL;

    const workletNodesCreated = [];
    const convolversCreated = [];
    const gainNodesCreated = [];
    const addModuleCalls = [];
    let closedCtxCount = 0;

    class MockAudioNode {
      constructor(kind) {
        this.kind = kind;
        this.gain = { value: 1 };
        this.frequency = { value: 440 };
        this.Q = { value: 1 };
        this.delayTime = { value: 0 };
        this.threshold = { value: 0 };
        this.knee = { value: 0 };
        this.ratio = { value: 1 };
        this.attack = { value: 0 };
        this.release = { value: 0 };
        this.buffer = null;
        this.disconnected = false;
        this.connectedTargets = [];
        if (kind === 'destination') {
          this.stream = new globalThis.MediaStream([{ enabled: true, stop() {} }]);
        }
      }
      connect(target) {
        this.connectedTargets.push(target);
        return target;
      }
      disconnect() {
        this.disconnected = true;
      }
      start() {}
      stop() {}
    }

    try {
      globalThis.MediaStream = class MockMediaStream {
        constructor(tracks = []) {
          this._tracks = tracks.length ? tracks : [{ enabled: true, stop() {} }];
        }
        getTracks() { return this._tracks; }
        getAudioTracks() { return this._tracks; }
      };

      globalThis.Blob = class MockBlob {
        constructor(parts, opts) { this.parts = parts; this.opts = opts; }
      };
      if (globalThis.URL) {
        globalThis.URL.createObjectURL = () => 'blob:famo-pitch-worklet';
        globalThis.URL.revokeObjectURL = () => {};
      }

      globalThis.AudioWorkletNode = class MockAudioWorkletNode extends MockAudioNode {
        constructor(ctx, name, options) {
          super('worklet');
          this.name = name;
          this.options = options;
          this.disposedMessages = [];
          this.port = {
            postMessage: (msg) => { this.disposedMessages.push(msg); },
          };
          workletNodesCreated.push(this);
        }
      };

      globalThis.AudioContext = class StudioMockAudioContext {
        constructor() {
          this.state = 'running';
          this.sampleRate = 48000;
          this.destination = new MockAudioNode('ctx-destination');
          this.audioWorklet = {
            addModule: async (url) => {
              addModuleCalls.push(url);
            },
          };
        }
        createDynamicsCompressor() { return new MockAudioNode('compressor'); }
        createGain() {
          const g = new MockAudioNode('gain');
          gainNodesCreated.push(g);
          return g;
        }
        createBiquadFilter() { return new MockAudioNode('biquad'); }
        createDelay() { return new MockAudioNode('delay'); }
        createOscillator() { return new MockAudioNode('osc'); }
        createWaveShaper() { return new MockAudioNode('waveshaper'); }
        createConvolver() {
          const conv = new MockAudioNode('convolver');
          convolversCreated.push(conv);
          return conv;
        }
        createBuffer(channels, length, sampleRate) {
          const channelArrays = Array.from({ length: channels }, () => new Float32Array(length));
          return {
            numberOfChannels: channels,
            length,
            sampleRate,
            getChannelData: (ch) => channelArrays[ch],
          };
        }
        createMediaStreamSource() { return new MockAudioNode('source'); }
        createMediaStreamDestination() { return new MockAudioNode('destination'); }
        async resume() {}
        async close() {
          this.state = 'closed';
          closedCtxCount += 1;
        }
      };
      globalThis.webkitAudioContext = globalThis.AudioContext;

      const engine = createVoiceFilterEngine();
      const inputStream = new globalThis.MediaStream([{ enabled: true, stop() {} }]);

      // 1. Pitch ratios with AudioWorklet path
      await engine.applyVoiceFilter('baby', inputStream);
      await engine.applyVoiceFilter('chipmunk', inputStream);
      await engine.applyVoiceFilter('deep', inputStream);

      assert.equal(addModuleCalls.length, 1, 'Worklet module should register once per AudioContext');
      assert.deepEqual(
        workletNodesCreated.map((w) => [w.name, w.options.parameterData.pitchRatio]),
        [
          ['famo-pitch-shifter', 1.3],
          ['famo-pitch-shifter', 1.63],
          ['famo-pitch-shifter', 0.72],
        ]
      );

      // 2. Echo hall convolver + monitor toggle + cleanup
      await engine.applyVoiceFilter('echo', inputStream);
      assert.equal(convolversCreated.length, 1, 'Echo must build a ConvolverNode hall reverb');
      assert.ok(convolversCreated[0].buffer && convolversCreated[0].buffer.length > 48000, 'Hall impulse buffer must be populated');

      assert.equal(engine.getMonitorEnabled(), false);
      engine.setMonitorEnabled(true);
      assert.equal(engine.getMonitorEnabled(), true);
      const activeMonitorGain = gainNodesCreated.find((g) => Math.abs(g.gain.value - 0.85) < 0.001);
      assert.ok(activeMonitorGain, 'Monitor enable must raise monitorGain to 0.85');

      engine.setMonitorEnabled(false);
      assert.equal(activeMonitorGain.gain.value, 0);

      engine.setMonitorEnabled(true);
      engine.cleanupFilters({ closeAudioContext: true, stopTrackedStreams: true });
      await Promise.resolve();

      assert.equal(engine.getMonitorEnabled(), false, 'cleanupFilters must reset monitorEnabled');
      assert.equal(activeMonitorGain.gain.value, 0, 'cleanupFilters must mute monitorGain');
      assert.equal(activeMonitorGain.disconnected, true, 'cleanupFilters must disconnect monitorGain');
      assert.equal(convolversCreated[0].buffer, null, 'cleanupFilters must release convolver impulse buffer');
      assert.ok(workletNodesCreated.some((w) => w.disposedMessages.some((m) => m.type === 'dispose')));
      assert.ok(closedCtxCount >= 1);

      // 3. Fallback safety when AudioWorkletNode and createConvolver are unavailable
      globalThis.AudioWorkletNode = undefined;
      globalThis.AudioContext = class FallbackMockAudioContext {
        constructor() {
          this.state = 'running';
          this.sampleRate = 48000;
          this.destination = new MockAudioNode('ctx-destination');
        }
        createDynamicsCompressor() { return new MockAudioNode('compressor'); }
        createGain() { return new MockAudioNode('gain'); }
        createBiquadFilter() { return new MockAudioNode('biquad'); }
        createDelay() { return new MockAudioNode('delay'); }
        createOscillator() { return new MockAudioNode('osc'); }
        createWaveShaper() { return new MockAudioNode('waveshaper'); }
        createMediaStreamSource() { return new MockAudioNode('source'); }
        createMediaStreamDestination() { return new MockAudioNode('destination'); }
        async resume() {}
        async close() { this.state = 'closed'; }
      };
      globalThis.webkitAudioContext = globalThis.AudioContext;

      const fallbackEngine = createVoiceFilterEngine();
      for (const fid of ['baby', 'chipmunk', 'deep', 'echo', 'radio']) {
        const out = await fallbackEngine.applyVoiceFilter(fid, inputStream);
        assert.ok(out && typeof out.getTracks === 'function', `Fallback must safely return MediaStream for ${fid}`);
      }
      await fallbackEngine.dispose();
    } finally {
      globalThis.AudioContext = prevAudioCtx;
      globalThis.webkitAudioContext = prevWebkitAudioCtx;
      globalThis.AudioWorkletNode = prevWorkletNode;
      globalThis.MediaStream = prevMediaStream;
      globalThis.Blob = prevBlob;
      if (globalThis.URL) {
        globalThis.URL.createObjectURL = prevCreateObjUrl;
        globalThis.URL.revokeObjectURL = prevRevokeObjUrl;
      }
    }
  });

  test('SBS RGB+Alpha video layout helper, shader & compositor render 16:9 without scrim or screen blend and preserve legacy videos', async () => {
    assert.equal(resolveVideoAlphaLayout({}), 'none');
    assert.equal(resolveVideoAlphaLayout({ video_alpha_layout: 'sbs_rgb_alpha' }), 'sbs_rgb_alpha');
    assert.equal(resolveVideoAlphaLayout({ alpha_layout: 'SBS-RGB-ALPHA' }), 'sbs_rgb_alpha');
    assert.equal(
      resolveVideoAlphaLayout({ metadata: { presentation: { alpha_layout: 'sbs_rgb_alpha' } } }),
      'sbs_rgb_alpha'
    );

    const dims = computeSbsVisibleDimensions(1920, 540);
    assert.equal(dims.visibleWidth, 960);
    assert.equal(dims.visibleHeight, 540);
    assert.equal(Math.abs(dims.aspect - 16 / 9) < 0.0001, true);

    assert.equal(SBS_ALPHA_FRAGMENT_SHADER.includes('0.5 - halfPad'), true);
    assert.equal(SBS_ALPHA_FRAGMENT_SHADER.includes('0.5 + halfPad'), true);
    assert.equal(SBS_ALPHA_FRAGMENT_SHADER.includes('vec3(0.299, 0.587, 0.114)'), true);
    assert.equal(SBS_ALPHA_FRAGMENT_SHADER.includes('vec4(rgb * alpha, alpha)'), true);

    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const root = createRoot(mount);

    let deletedResources = 0;
    const prevGetContext = Object.getPrototypeOf(mount).getContext;
    const makeFakeWebGl = () => ({
      VERTEX_SHADER: 35633,
      FRAGMENT_SHADER: 35632,
      COMPILE_STATUS: 35713,
      LINK_STATUS: 35714,
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      TEXTURE_2D: 3553,
      TEXTURE0: 33984,
      TEXTURE_WRAP_S: 10242,
      TEXTURE_WRAP_T: 10243,
      TEXTURE_MIN_FILTER: 10241,
      TEXTURE_MAG_FILTER: 10240,
      CLAMP_TO_EDGE: 33071,
      LINEAR: 9729,
      COLOR_BUFFER_BIT: 16384,
      UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441,
      RGBA: 6408,
      UNSIGNED_BYTE: 5121,
      FLOAT: 5126,
      TRIANGLES: 4,
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      getShaderParameter: () => true,
      deleteShader: () => {},
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      deleteProgram: () => { deletedResources += 1; },
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      deleteBuffer: () => { deletedResources += 1; },
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createTexture: () => ({}),
      bindTexture: () => {},
      texParameteri: () => {},
      deleteTexture: () => { deletedResources += 1; },
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      useProgram: () => {},
      activeTexture: () => {},
      pixelStorei: () => {},
      texImage2D: () => {},
      uniform1i: () => {},
      uniform2f: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      drawArrays: () => {},
    });

    Object.getPrototypeOf(mount).getContext = function getContext(kind) {
      if (this.tagName === 'CANVAS' && (kind === 'webgl' || kind === 'experimental-webgl')) {
        return makeFakeWebGl();
      }
      return null;
    };

    let mounted = false;
    let unmounted = false;
    try {
      // 1. Alpha-matte vehicle entrance renders canvas with NO scrim and NO screen blend
      let completedVehicle = false;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18next },
            React.createElement(
              GiftAudioProvider,
              { surface: 'room', contextId: null },
              React.createElement(VehicleEntranceOverlay, {
                container: mount,
                muted: false,
                entrance: {
                  id: 'veh-alpha-1',
                  name: 'Phantom Gold GT',
                  video_url: '/__alpha-pilot/phantom-rgb-alpha.mp4',
                  alpha_layout: 'sbs_rgb_alpha',
                  style_meta: {
                    video_url: '/__alpha-pilot/phantom-rgb-alpha.mp4',
                    alpha_layout: 'sbs_rgb_alpha',
                  },
                },
                onComplete: () => { completedVehicle = true; },
              })
            )
          )
        );
      });
      mounted = true;

      assert.equal(mount.querySelectorAll('[data-testid="vehicle-video-scrim"]').length, 0);
      const vehicleAlphaEl = mount.querySelector('[data-testid="vehicle-alpha-video"]');
      assert.ok(vehicleAlphaEl, 'Alpha vehicle must render AlphaMatteVideo');
      const vehicleLayer = vehicleAlphaEl.parentNode;
      assert.ok(vehicleLayer && vehicleLayer.className.includes('famo-vehicle-video-layer'));
      assert.equal(vehicleLayer.style.mixBlendMode, 'normal');

      const vEl = vehicleAlphaEl.querySelector('video');
      assert.ok(vEl, 'Hidden <video> element must exist inside AlphaMatteVideo');
      vEl.readyState = 4;
      vEl.videoWidth = 1920;
      vEl.videoHeight = 540;
      vEl.duration = 4.97;
      vEl.currentTime = 1.0;
      vEl.play = async () => {};
      vEl.pause = () => {};
      await act(async () => {
        vEl.dispatchEvent({ type: 'loadeddata', bubbles: false });
      });
      const vCanvas = mount.querySelector('[data-testid="vehicle-alpha-video-canvas"]');
      assert.equal(vCanvas.width, 960);
      assert.equal(vCanvas.height, 540);

      await act(async () => {
        vEl.dispatchEvent({ type: 'ended', bubbles: false });
      });
      assert.equal(completedVehicle, true);

      // 2. Alpha-matte gift renders GiftPresentation with 16:9 frame and NO gift scrim
      let completedGift = false;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18next },
            React.createElement(
              GiftAudioProvider,
              { surface: 'room', contextId: null },
              React.createElement(GiftPresentation, {
                container: mount,
                surface: 'room',
                muted: false,
                gift: {
                  id: 'gift-alpha-1',
                  gift_name: 'Royal Golden Lion',
                  animation_asset_url: '/__alpha-pilot/lion-rgb-alpha.mp4',
                  animation_asset_type: 'video/mp4',
                  video_alpha_layout: 'sbs_rgb_alpha',
                  effect_level: 'large',
                  animation_type: 'fullscreen',
                },
                onComplete: () => { completedGift = true; },
              })
            )
          )
        );
      });

      assert.equal(mount.querySelectorAll('[data-testid="gift-video-scrim"]').length, 0);
      const giftAlphaEl = mount.querySelector('[data-testid="gift-alpha-video"]');
      assert.ok(giftAlphaEl, 'Alpha gift must render AlphaMatteVideo');
      const giftStageEl = mount.querySelector('[data-gift-presentation="room"]');
      assert.notEqual(giftStageEl.style.mixBlendMode, 'screen');

      const gEl = giftAlphaEl.querySelector('video');
      gEl.readyState = 4;
      gEl.videoWidth = 1920;
      gEl.videoHeight = 540;
      gEl.duration = 10.0;
      gEl.currentTime = 2.0;
      gEl.play = async () => {};
      gEl.pause = () => {};
      await act(async () => {
        gEl.dispatchEvent({ type: 'loadeddata', bubbles: false });
      });

      await act(async () => {
        root.unmount();
      });
      unmounted = true;
      assert.ok(deletedResources >= 3, 'Unmounting AlphaMatteVideo must clean up WebGL resources');
      assert.equal(completedGift, false);
    } finally {
      if (mounted && !unmounted) {
        await act(async () => { root.unmount(); });
      }
      Object.getPrototypeOf(mount).getContext = prevGetContext;
      mount.parentNode?.removeChild(mount);
    }
  });

  test('AlphaMatteVideo releases WebGL contexts across 20 mount/unmount cycles while preserving StrictMode in-place remounts', async () => {
    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const prevGetContext = Object.getPrototypeOf(mount).getContext;

    let loseContextCalls = 0;
    let deletedResources = 0;
    let unboundTargets = 0;
    const makeSpyWebGl = () => ({
      VERTEX_SHADER: 35633,
      FRAGMENT_SHADER: 35632,
      COMPILE_STATUS: 35713,
      LINK_STATUS: 35714,
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      TEXTURE_2D: 3553,
      TEXTURE0: 33984,
      TEXTURE_WRAP_S: 10242,
      TEXTURE_WRAP_T: 10243,
      TEXTURE_MIN_FILTER: 10241,
      TEXTURE_MAG_FILTER: 10240,
      CLAMP_TO_EDGE: 33071,
      LINEAR: 9729,
      COLOR_BUFFER_BIT: 16384,
      UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441,
      RGBA: 6408,
      UNSIGNED_BYTE: 5121,
      FLOAT: 5126,
      TRIANGLES: 4,
      isContextLost: () => false,
      getExtension: (name) =>
        name === 'WEBGL_lose_context'
          ? {
              loseContext: () => {
                loseContextCalls += 1;
              },
            }
          : null,
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      getShaderParameter: () => true,
      deleteShader: () => {},
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      deleteProgram: () => { deletedResources += 1; },
      createBuffer: () => ({}),
      bindBuffer: (_target, obj) => { if (obj === null) unboundTargets += 1; },
      bufferData: () => {},
      deleteBuffer: () => { deletedResources += 1; },
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createTexture: () => ({}),
      bindTexture: (_target, obj) => { if (obj === null) unboundTargets += 1; },
      texParameteri: () => {},
      deleteTexture: () => { deletedResources += 1; },
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      useProgram: () => {},
      activeTexture: () => {},
      pixelStorei: () => {},
      texImage2D: () => {},
      uniform1i: () => {},
      uniform2f: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      drawArrays: () => {},
    });

    Object.getPrototypeOf(mount).getContext = function getContext(kind) {
      if (this.tagName === 'CANVAS' && (kind === 'webgl' || kind === 'experimental-webgl')) {
        return makeSpyWebGl();
      }
      return null;
    };

    try {
      // 1. StrictMode double-effect mount on a still-connected canvas must NOT call loseContext()
      const strictRoot = createRoot(mount);
      await act(async () => {
        strictRoot.render(
          React.createElement(
            React.StrictMode,
            null,
            React.createElement(AlphaMatteVideo, {
              src: '/__alpha-pilot/phantom-rgb-alpha.mp4',
              testId: 'strict-alpha-video',
            })
          )
        );
      });
      await Promise.resolve();
      const strictCanvas = mount.querySelector('[data-testid="strict-alpha-video-canvas"]');
      assert.ok(strictCanvas);
      assert.equal(strictCanvas.isConnected, true);
      assert.equal(loseContextCalls, 0, 'StrictMode in-place remount must NOT loseContext while canvas is connected');

      await act(async () => {
        strictRoot.unmount();
      });
      strictCanvas.isConnected = false;
      await Promise.resolve();
      assert.equal(loseContextCalls, 1, 'Actual unmount after StrictMode must release WebGL context once detached');

      // 2. 20 consecutive mount/unmount cycles (rapid sequential gifts/vehicles on iOS Safari)
      loseContextCalls = 0;
      deletedResources = 0;
      unboundTargets = 0;
      for (let i = 0; i < 20; i += 1) {
        const cycleRoot = createRoot(mount);
        await act(async () => {
          cycleRoot.render(
            React.createElement(AlphaMatteVideo, {
              src: `/__alpha-pilot/cycle-${i}.mp4`,
              testId: 'cycle-alpha-video',
            })
          );
        });
        const canvasEl = mount.querySelector('[data-testid="cycle-alpha-video-canvas"]');
        assert.ok(canvasEl, `Cycle ${i}: canvas must exist`);
        assert.equal(canvasEl.isConnected, true, `Cycle ${i}: canvas must be connected before unmount`);

        await act(async () => {
          cycleRoot.unmount();
        });
        assert.equal(canvasEl.isConnected, false, `Cycle ${i}: canvas must be detached after unmount`);
        await Promise.resolve();

        assert.equal(canvasEl.width, 1, `Cycle ${i}: canvas.width shrunk to 1`);
        assert.equal(canvasEl.height, 1, `Cycle ${i}: canvas.height shrunk to 1`);
      }

      assert.equal(loseContextCalls, 20, 'loseContext() must be called once per detached cycle (20 times)');
      assert.equal(deletedResources, 60, 'All 20 cycles must delete texture, buffer, and program');
      assert.equal(unboundTargets, 40, 'All 20 cycles must unbind TEXTURE_2D and ARRAY_BUFFER');
    } finally {
      Object.getPrototypeOf(mount).getContext = prevGetContext;
      mount.parentNode?.removeChild(mount);
    }
  });

  test('AlphaMatteVideo falls back to Canvas 2D 960x540 ImageData draw when WebGL is unavailable and on mid-playback webglcontextlost', async () => {
    const mount = document.createElement('div');
    document.body.appendChild(mount);
    const prevGetContext = Object.getPrototypeOf(mount).getContext;

    const putImageCalls = [];
    const srcPixels = new Uint8ClampedArray(1920 * 540 * 4);
    // Pixel (0, 0): RGB=(200, 100, 50), Alpha luma=(255, 255, 255) -> alpha=255
    srcPixels[0] = 200;
    srcPixels[1] = 100;
    srcPixels[2] = 50;
    srcPixels[3] = 255;
    srcPixels[960 * 4] = 255;
    srcPixels[960 * 4 + 1] = 255;
    srcPixels[960 * 4 + 2] = 255;
    srcPixels[960 * 4 + 3] = 255;

    let webglAvailable = false;
    let fakeContextLost = false;
    const make2dContext = () => ({
      drawImage: () => {},
      getImageData: (_x, _y, w, h) => ({ width: w, height: h, data: srcPixels }),
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img, dx, dy) => {
        putImageCalls.push({ width: img.width, height: img.height, dx, dy, data: img.data });
      },
    });

    const makeWebGlContext = () => ({
      VERTEX_SHADER: 35633,
      FRAGMENT_SHADER: 35632,
      COMPILE_STATUS: 35713,
      LINK_STATUS: 35714,
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      TEXTURE_2D: 3553,
      TEXTURE0: 33984,
      TEXTURE_WRAP_S: 10242,
      TEXTURE_WRAP_T: 10243,
      TEXTURE_MIN_FILTER: 10241,
      TEXTURE_MAG_FILTER: 10240,
      CLAMP_TO_EDGE: 33071,
      LINEAR: 9729,
      COLOR_BUFFER_BIT: 16384,
      UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441,
      RGBA: 6408,
      UNSIGNED_BYTE: 5121,
      FLOAT: 5126,
      TRIANGLES: 4,
      isContextLost: () => fakeContextLost,
      getExtension: () => null,
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      getShaderParameter: () => true,
      deleteShader: () => {},
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      deleteProgram: () => {},
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      deleteBuffer: () => {},
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createTexture: () => ({}),
      bindTexture: () => {},
      texParameteri: () => {},
      deleteTexture: () => {},
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      useProgram: () => {},
      activeTexture: () => {},
      pixelStorei: () => {},
      texImage2D: () => {},
      uniform1i: () => {},
      uniform2f: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      drawArrays: () => {},
    });

    Object.getPrototypeOf(mount).getContext = function getContext(kind) {
      if (this.tagName === 'CANVAS') {
        if (kind === 'webgl' || kind === 'experimental-webgl') {
          return webglAvailable ? makeWebGlContext() : null;
        }
        if (kind === '2d') {
          return make2dContext();
        }
      }
      return null;
    };

    let root = null;
    try {
      // 1. Automatic Canvas 2D fallback when WebGL returns null
      const readyEvents = [];
      root = createRoot(mount);
      await act(async () => {
        root.render(
          React.createElement(AlphaMatteVideo, {
            src: '/__alpha-pilot/lion-rgb-alpha.mp4',
            testId: 'fallback-2d-alpha',
            onReady: (info) => readyEvents.push(info),
          })
        );
      });

      const vid = mount.querySelector('video');
      assert.ok(vid);
      vid.readyState = 4;
      vid.videoWidth = 1920;
      vid.videoHeight = 540;
      vid.duration = 5.0;
      vid.currentTime = 0.5;
      vid.play = async () => {};
      vid.pause = () => {};

      await act(async () => {
        vid.dispatchEvent({ type: 'loadeddata', bubbles: false });
      });

      assert.equal(readyEvents.length, 1);
      assert.equal(readyEvents[0].renderer, '2d');
      assert.equal(readyEvents[0].visibleWidth, 960);
      assert.equal(readyEvents[0].visibleHeight, 540);
      assert.ok(putImageCalls.length >= 1, 'Canvas 2D fallback must draw at least one ImageData frame');
      assert.equal(putImageCalls[0].width, 960);
      assert.equal(putImageCalls[0].height, 540);
      assert.equal(putImageCalls[0].data[0], 200);
      assert.equal(putImageCalls[0].data[1], 100);
      assert.equal(putImageCalls[0].data[2], 50);
      assert.equal(putImageCalls[0].data[3], 255);

      await act(async () => {
        root.unmount();
      });

      // 2. Mid-playback webglcontextlost event switches cleanly to 2D fallback and cleans up listener
      webglAvailable = true;
      putImageCalls.length = 0;
      const statsEvents = [];
      const lostReadyEvents = [];
      root = createRoot(mount);
      await act(async () => {
        root.render(
          React.createElement(AlphaMatteVideo, {
            src: '/__alpha-pilot/phantom-rgb-alpha.mp4',
            testId: 'context-lost-alpha',
            onReady: (info) => lostReadyEvents.push(info),
            onStats: (s) => statsEvents.push(s),
          })
        );
      });

      const vid2 = mount.querySelector('video');
      const canvas2 = mount.querySelector('[data-testid="context-lost-alpha-canvas"]');
      vid2.readyState = 4;
      vid2.videoWidth = 1920;
      vid2.videoHeight = 540;
      vid2.duration = 4.97;
      vid2.currentTime = 1.0;
      vid2.play = async () => {};
      vid2.pause = () => {};

      await act(async () => {
        vid2.dispatchEvent({ type: 'loadeddata', bubbles: false });
      });
      assert.equal(lostReadyEvents[0].renderer, 'webgl');

      let prevented = false;
      fakeContextLost = true;
      await act(async () => {
        canvas2.dispatchEvent({
          type: 'webglcontextlost',
          preventDefault: () => { prevented = true; },
        });
      });

      assert.equal(prevented, true, 'webglcontextlost must call event.preventDefault()');
      assert.equal(statsEvents.at(-1)?.renderer, '2d', 'Must switch mid-playback to 2d fallback');
      assert.ok(putImageCalls.length >= 1, '2D fallback after webglcontextlost must draw ImageData');
      assert.equal(putImageCalls[0].width, 960);
      assert.equal(putImageCalls[0].height, 540);

      await act(async () => {
        root.unmount();
      });
      root = null;

      let postUnmountPrevented = false;
      canvas2.dispatchEvent({
        type: 'webglcontextlost',
        preventDefault: () => { postUnmountPrevented = true; },
      });
      assert.equal(postUnmountPrevented, false, 'webglcontextlost listener must be removed on unmount');
    } finally {
      if (root) {
        await act(async () => { root.unmount(); });
      }
      Object.getPrototypeOf(mount).getContext = prevGetContext;
      mount.parentNode?.removeChild(mount);
    }
  });

  test('/dev/alpha-pilot route gating blocks production hostnames like getfamo.com and allows local dev hosts', () => {
    assert.equal(isLocalPilotAllowed('getfamo.com'), false);
    assert.equal(isLocalPilotAllowed('www.getfamo.com'), false);
    assert.equal(isLocalPilotAllowed('172.32.0.1'), false);
    assert.equal(isLocalPilotAllowed(''), false);

    for (const localHost of [
      'localhost',
      '127.0.0.1',
      '::1',
      '[::1]',
      '192.168.1.42',
      '10.0.0.15',
      '172.16.0.1',
      '172.31.255.254',
    ]) {
      assert.equal(isLocalPilotAllowed(localHost), true, `Expected ${localHost} to be allowed`);
    }

    const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'App.jsx'), 'utf8');
    assert.match(appSrc, /export function isLocalPilotRouteAllowed\(/);
    assert.match(appSrc, /path="\/dev\/alpha-pilot"[\s\S]*?isLocalPilotRouteAllowed\(\)\s*\?\s*\(\s*<AlphaPilotLabPage\s*\/>\s*\)\s*:\s*\(\s*<Navigate to="\/" replace \/>/);
  });

  test('Desktop SeatSlap targeting uses DOM/avatar anchors, RoomSeats keeps role badge off avatar face, and repeat_sound defaults to Slipper/Sneaker', () => {
    // 1. shouldPlayGiftRepeatSound defaults to Slipper/Sneaker only and honors explicit boolean overrides
    assert.equal(shouldPlayGiftRepeatSound({ id: 140, code: 'FAMO_FLYING_SLIPPER' }), true);
    assert.equal(shouldPlayGiftRepeatSound({ gift_id: 141 }), true);
    assert.equal(shouldPlayGiftRepeatSound({ id: 1, code: 'ROSE' }), false);
    assert.equal(
      shouldPlayGiftRepeatSound({
        id: 1,
        code: 'ROSE',
        metadata: { presentation: { repeat_sound: true } },
      }),
      true
    );
    assert.equal(
      shouldPlayGiftRepeatSound({
        id: 140,
        code: 'FAMO_FLYING_SLIPPER',
        metadata: { presentation: { repeat_sound: false } },
      }),
      false
    );

    // 2. Desktop computeSeatSlapLayout falls back to [data-seat-user-id] + [data-seat-avatar="true"] and stays compact
    const shim = installDomShim();
    try {
      const seatCard = shim.doc.createElement('div');
      seatCard.setAttribute('data-seat-user-id', 'u-desktop-host');
      seatCard.getBoundingClientRect = () => ({
        left: 20,
        top: 90,
        width: 112,
        height: 118,
        right: 132,
        bottom: 208,
      });

      const avatarBox = shim.doc.createElement('div');
      avatarBox.setAttribute('data-seat-avatar', 'true');
      avatarBox.getBoundingClientRect = () => ({
        left: 52,
        top: 120,
        width: 48,
        height: 48,
        right: 100,
        bottom: 168,
      });
      seatCard.appendChild(avatarBox);
      shim.doc.body.appendChild(seatCard);

      const desktopLayout = computeSeatSlapLayout({
        recipientIds: ['u-desktop-host'],
        micSeatRefs: { current: {} },
        viewportWidth: 1366,
        viewportHeight: 768,
      });
      assert.equal(desktopLayout.length, 1);
      assert.equal(desktopLayout[0].fallback, false, 'Must anchor to DOM seat instead of falling back to room center');
      assert.equal(desktopLayout[0].uid, 'u-desktop-host');
      assert.equal(desktopLayout[0].seatX, 76);
      assert.equal(desktopLayout[0].seatY, 144);
      assert.ok(desktopLayout[0].width <= 168, `Expected desktop boxW <= 168, got ${desktopLayout[0].width}`);
    } finally {
      shim.restore();
    }

    // 3. RoomSeats places seat-role-badge above avatar container, never overlaid inside data-seat-avatar="true"
    const seatsHtml = renderToStaticMarkup(
      <RoomSeats
        room={{ id: 'room-1', owner_user_id: 'host-1', mic_mode: 'open' }}
        effectiveSeats={[
          {
            room_id: 'room-1',
            seat_no: 1,
            user_id: 'host-1',
            is_muted: false,
            occupant: { display_name: 'Joe', avatar_url: '/a.png' },
          },
        ]}
        user={{ id: 'viewer-2' }}
        isOwner={false}
        canModerate={false}
        renderRoleBadge={() => <span>مضيف</span>}
      />
    );
    const badgeIdx = seatsHtml.indexOf('data-testid="seat-role-badge"');
    const avatarIdx = seatsHtml.indexOf('data-seat-avatar="true"');
    assert.ok(badgeIdx > -1 && avatarIdx > -1, 'Both role badge and seat avatar marker must render');
    assert.ok(badgeIdx < avatarIdx, 'Role badge must render in seat header BEFORE avatar container');
    const afterAvatar = seatsHtml.slice(avatarIdx);
    assert.doesNotMatch(afterAvatar, /data-testid="seat-role-badge"/);
  });

  test('LiveRoomPage auto-dismisses transient seat errors, clears on seat success, and exposes dismiss button', () => {
    const liveRoomSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'pages', 'LiveRoomPage.jsx'), 'utf8');
    assert.match(liveRoomSrc, /const errTimerRef = useRef\(null\);/);
    assert.match(liveRoomSrc, /const clearErr = useCallback\(/);
    assert.match(liveRoomSrc, /const showTransientErr = useCallback\(/);
    assert.match(liveRoomSrc, /const isSeatedNow = Boolean\(/);
    assert.match(liveRoomSrc, /const takeSeat = async[\s\S]{0,1600}showTransientErr\(/);
    assert.match(liveRoomSrc, /const takeSeat = async[\s\S]{0,1600}clearErr\(\);[\s\S]{0,120}await loadMicSeats\(\);/);
    assert.match(liveRoomSrc, /data-testid="room-error-banner"/);
    assert.match(liveRoomSrc, /data-testid="room-error-dismiss"/);
  });

  test('Mobile RGB+Alpha stress hardening: AlphaMatteVideo mute ref, Vehicle visibility cleanup, crowded queue dedup/TTL, and LiveRoom guards', async () => {
    // 1. roomStageCoordinator crowded stress burst + vehicle dedup + stale TTL pruning
    const t0 = 100000;
    let stage = createInitialStageState();
    stage = enqueueStageItem(
      stage,
      {
        id: 'v-active',
        kind: 'vehicle',
        priority: 3,
        payload: { user_id: 'u0', item_code: 'famo-phantom-gt-v1' },
      },
      t0
    ).state;

    // Duplicate queued vehicle for same user + car should coalesce
    const dupRes1 = enqueueStageItem(
      stage,
      {
        id: 'v-q-1',
        kind: 'vehicle',
        priority: 3,
        payload: { user_id: 'u1', item_code: 'famo-crimson-ferrari-v1' },
      },
      t0 + 100
    );
    const dupRes2 = enqueueStageItem(
      dupRes1.state,
      {
        id: 'v-q-2',
        kind: 'vehicle',
        priority: 3,
        payload: { user_id: 'u1', item_code: 'famo-crimson-ferrari-v1' },
      },
      t0 + 200
    );
    assert.equal(dupRes2.coalesced, true, 'Duplicate queued vehicle for same user & item_code must coalesce');
    assert.equal(dupRes2.state.queue.length, 1);

    // 25 distinct items stress burst must cap queue at MAX_STAGE_QUEUE
    stage = dupRes2.state;
    for (let i = 0; i < 25; i += 1) {
      stage = enqueueStageItem(
        stage,
        {
          id: `gift-stress-${i}`,
          kind: 'gift',
          priority: i % 5,
          senderId: `s-${i}`,
          giftId: 200 + i,
          receiverId: `r-${i}`,
          payload: { id: 200 + i, cost: (i % 5) * 2000 },
        },
        t0 + 300 + i * 10
      ).state;
    }
    assert.ok(
      stage.queue.length <= MAX_STAGE_QUEUE,
      `Queue length ${stage.queue.length} must not exceed ${MAX_STAGE_QUEUE}`
    );

    // Stale TTL pruning when advancing queue later
    const agedStage = advanceStageQueue(stage, 'v-active', t0 + STAGE_STALE_TTL_MS + 5000);
    assert.equal(agedStage.active, null, 'All stale queued items older than STAGE_STALE_TTL_MS must prune');
    assert.equal(agedStage.queue.length, 0);

    // 2. AlphaMatteVideo respects updated muted=true even if famo-audio-unlocked fires later
    const shim = installDomShim();
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const prevGetContext = Object.getPrototypeOf(mount).getContext;
    Object.getPrototypeOf(mount).getContext = function getContext(type) {
      if (type === '2d') {
        return {
          createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        };
      }
      return null;
    };
    const prevProto = Object.getPrototypeOf(mount);
    let rejectPlayWithNotAllowed = true;
    const origPlay = prevProto.play;
    prevProto.play = function play() {
      if (rejectPlayWithNotAllowed && !this.muted) {
        const err = new Error('NotAllowedError');
        err.name = 'NotAllowedError';
        return Promise.reject(err);
      }
      return Promise.resolve();
    };

    const root = createRoot(mount);
    try {
      await act(async () => {
        root.render(
          <AlphaMatteVideo src="https://cdn.example.com/v/phantom-rgb-alpha.mp4" muted={false} />
        );
      });
      // Switch viewer/host muted -> true BEFORE unlock gesture fires
      await act(async () => {
        root.render(
          <AlphaMatteVideo src="https://cdn.example.com/v/phantom-rgb-alpha.mp4" muted />
        );
      });
      await act(async () => {
        globalThis.dispatchEvent({ type: 'famo-audio-unlocked' });
      });
      const vid = mount.querySelector('video');
      assert.equal(Boolean(vid?.muted), true, 'famo-audio-unlocked must NOT unmute when muted=true');

      // 3. VehicleEntranceOverlay finishes and cleans up when document.hidden becomes true
      let vehicleCompleted = false;
      await act(async () => {
        root.render(
          <VehicleEntranceOverlay
            entrance={{
              id: 'veh-vis-test',
              user_id: 'u1',
              name: 'Phantom',
              style_meta: { video_url: 'https://cdn.example.com/v/phantom-rgb-alpha.mp4', alpha_layout: 'sbs_rgb_alpha' },
            }}
            onComplete={() => {
              vehicleCompleted = true;
            }}
          />
        );
      });
      Object.defineProperty(shim.doc, 'hidden', { configurable: true, get: () => true });
      await act(async () => {
        shim.doc.dispatchEvent({ type: 'visibilitychange', bubbles: false });
      });
      assert.equal(vehicleCompleted, true, 'VehicleEntranceOverlay must finish cleanly when tab goes hidden');
    } finally {
      Object.defineProperty(shim.doc, 'hidden', { configurable: true, get: () => false });
      await act(async () => {
        root.unmount();
      });
      Object.getPrototypeOf(mount).getContext = prevGetContext;
      prevProto.play = origPlay;
      mount.parentNode?.removeChild(mount);
      shim.restore();
    }

    // 4. LiveRoomPage static invariants: 26s hard watchdog, isMinimized stage reset, and !isMinimized vehicle guard
    const liveRoomSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'pages', 'LiveRoomPage.jsx'), 'utf8');
    assert.match(liveRoomSrc, /advanceStageQueue\(prev,\s*finishedId,\s*Date\.now\(\)\)/);
    assert.match(liveRoomSrc, /if\s*\(isMinimized\)\s*\{\s*setStageState\(createInitialStageState\(\)\)/);
    assert.match(liveRoomSrc, /handleStageItemComplete\(activeId\)[\s\S]{0,60}26000/);
    assert.match(liveRoomSrc, /\{!isMinimized && stageState\.active\?\.kind === 'vehicle' && \(/);
  });
});

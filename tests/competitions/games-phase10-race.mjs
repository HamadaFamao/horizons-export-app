import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-race-bundle.mjs');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function installMiniDom() {
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    SVGElement: globalThis.SVGElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    localStorage: globalThis.localStorage,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
    confirm: globalThis.confirm,
    alert: globalThis.alert,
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
      this._listeners = new Map();
    }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
    }
    appendChild(child) {
      if (child.nodeType === 11) {
        for (const item of [...child.childNodes]) this.appendChild(item);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, beforeNode) {
      if (!beforeNode) return this.appendChild(child);
      if (child.nodeType === 11) {
        for (const item of [...child.childNodes]) this.insertBefore(item, beforeNode);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(beforeNode);
      if (idx === -1) return this.appendChild(child);
      child.parentNode = this;
      this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    addEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      list.push(fn);
      this._listeners.set(type, list);
    }
    removeEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      this._listeners.set(type, list.filter((x) => x !== fn));
    }
    dispatchEvent(evt) {
      const ev = typeof evt === 'string' ? { type: evt, target: this } : { target: this, ...evt };
      ev.preventDefault = ev.preventDefault || (() => {});
      ev.stopPropagation = ev.stopPropagation || (() => {});
      for (const fn of [...(this._listeners.get(ev.type) || [])]) fn.call(this, ev);
      if (ev.bubbles !== false && this.parentNode) this.parentNode.dispatchEvent(ev);
      return true;
    }
  }

  function matchesSimpleSelector(el, sel) {
    const trimmed = String(sel || '').trim();
    if (trimmed.startsWith('#')) {
      return el.id === trimmed.slice(1);
    }
    const attrMatch = trimmed.match(/^([a-zA-Z0-9_-]+)?\[([a-zA-Z0-9_-]+)(?:=["']([^"']*)["'])?\]$/);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      if (val !== undefined) return el.getAttribute(attr) === val;
      return el.hasAttribute(attr);
    }
    return el.tagName === trimmed.toUpperCase();
  }

  class FakeElement extends FakeNode {
    constructor(tagName) {
      super(1, String(tagName || 'DIV').toUpperCase());
      this.attributes = {};
      this.style = new FakeStyle();
      this.id = '';
      this.className = '';
      this.value = '';
      this.disabled = false;
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
    }
    removeAttribute(k) { delete this.attributes[k]; }
    getAttribute(k) { return this.attributes[k] ?? null; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
    set textContent(v) {
      if (v === '' || v == null) {
        this.childNodes = [];
      } else {
        const tn = new FakeText(String(v));
        tn.ownerDocument = this.ownerDocument;
        this.childNodes = [tn];
      }
    }
    get textContent() {
      return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join('');
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: 'click', bubbles: true, target: this });
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (matchesSimpleSelector(c, sel)) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  class FakeText extends FakeNode {
    constructor(txt) {
      super(3, '#text');
      this.nodeValue = String(txt ?? '');
    }
  }

  class FakeFragment extends FakeNode {
    constructor() { super(11, '#document-fragment'); }
  }

  const storageMap = new Map();
  const storageMock = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(String(k), String(v)),
    removeItem: (k) => storageMap.delete(String(k)),
    clear: () => storageMap.clear(),
  };

  const doc = new FakeElement('DOCUMENT');
  doc.nodeType = 9;
  doc.documentElement = new FakeElement('HTML');
  doc.head = new FakeElement('HEAD');
  doc.body = new FakeElement('BODY');
  doc.appendChild(doc.documentElement);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.createElement = (tag) => {
    const el = new FakeElement(tag);
    el.ownerDocument = doc;
    return el;
  };
  doc.createElementNS = (_ns, tag) => doc.createElement(tag);
  doc.createTextNode = (t) => {
    const n = new FakeText(t);
    n.ownerDocument = doc;
    return n;
  };
  doc.createComment = (t) => {
    const n = new FakeNode(8, '#comment');
    n.nodeValue = String(t ?? '');
    n.ownerDocument = doc;
    return n;
  };
  doc.createDocumentFragment = () => {
    const n = new FakeFragment();
    n.ownerDocument = doc;
    return n;
  };
  doc.body.ownerDocument = doc;
  doc.head.ownerDocument = doc;
  doc.documentElement.ownerDocument = doc;
  doc.defaultView = globalThis;
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.querySelectorAll(sel)[0] || null;

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = globalThis;
  globalThis.document = doc;
  globalThis.Node = FakeNode;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.localStorage = storageMock;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.confirm = () => { throw new Error('window.confirm must never be used'); };
  globalThis.alert = () => { throw new Error('window.alert must never be used'); };

  return {
    restore() {
      Object.entries(prev).forEach(([k, v]) => {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      });
    },
  };
}

let bundle;

before(async () => {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const envShim = {
    name: 'phase10-race-env-shim',
    setup(b) {
      b.onResolve({ filter: /\/lib\/supabaseClient/ }, () => ({
        path: 'phase10-race-supa-shim',
        namespace: 'phase10-race-supa-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-race-supa-shim' }, () => ({
        contents: `
          export const supabase = {
            rpc: async () => ({ data: null, error: null }),
            from: () => ({
              select() { return this; },
              eq() { return this; },
              in() { return this; },
              is() { return this; },
              order() { return this; },
              limit() { return this; },
              single: async () => ({ data: null, error: null }),
              maybeSingle: async () => ({ data: null, error: null }),
              then: (cb) => cb({ data: [], error: null }),
            }),
            channel: () => ({
              on() { return this; },
              subscribe() { return this; },
              send() { return Promise.resolve('ok'); },
              unsubscribe() { return Promise.resolve('ok'); },
            }),
            getChannels: () => [],
            removeChannel: () => Promise.resolve('ok'),
          };
        `,
        loader: 'js',
      }));
    },
  };

  const entrySource = `
    export { default as React, act } from 'react';
    export { createRoot } from 'react-dom/client';
    export { I18nextProvider, initReactI18next } from 'react-i18next';
    export { default as i18next } from 'i18next';
    export { supabase } from './src/lib/supabaseClient.js';
    export { default as RaceBoardSvg, getRaceCellCenter, RACE_LADDERS, RACE_SNAKES } from './src/components/games/RaceBoardSvg.jsx';
    export { default as RaceGame } from './src/components/room/RaceGame.jsx';
  `;

  await build({
    stdin: {
      contents: entrySource,
      resolveDir: REPO_ROOT,
      loader: 'jsx',
    },
    outfile: BUNDLE_PATH,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    plugins: [envShim],
    alias: { '@': path.join(REPO_ROOT, 'src') },
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });

  bundle = await import(`file:///${BUNDLE_PATH.replace(/\\/g, '/')}?t=${Date.now()}`);
});

after(() => {
  try {
    fs.rmSync(BUNDLE_PATH, { force: true });
  } catch {
    // non-fatal cleanup
  }
});

describe('Phase 10.7 — Snakes & Ladders (RaceGame) SVG board, settings repair & exit cleanup', { concurrency: 1 }, () => {
  test('RaceBoardSvg & RaceGame contain zero canvas/shadowBlur/backdrop-blur/bounce/alert/confirm and LiveRoomPage + SQL wire exit cleanup', () => {
    const boardSrc = readRepoFile('src/components/games/RaceBoardSvg.jsx');
    const raceSrc = readRepoFile('src/components/room/RaceGame.jsx');
    const liveSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const migSql = readRepoFile('supabase/migrations/20261119185000_phase10_7_race_unified_snapshot_and_cleanup.sql');

    for (const bad of ['<canvas', 'shadowBlur', 'backdrop-blur', 'animate-bounce', 'animate-pulse', 'animate-ping', 'blur-2xl']) {
      assert.equal(boardSrc.includes(bad), false, `RaceBoardSvg must not contain ${bad}`);
      assert.equal(raceSrc.includes(bad), false, `RaceGame must not contain ${bad}`);
    }
    assert.doesNotMatch(raceSrc, /window\.confirm\s*\(/);
    assert.doesNotMatch(raceSrc, /\balert\s*\(/);
    assert.match(raceSrc, /get_room_race_snapshot/);
    assert.match(raceSrc, /filter: `session_id=eq\.\$\{sessionId\}`/);
    assert.match(raceSrc, /famo_room_race_muted/);

    assert.match(liveSrc, /spinStageExpanded = Boolean\(\(spinStageOpen && !spinMinimized\) \|\| showRaceGame\)/);
    assert.match(liveSrc, /resign_race_game/);
    assert.match(liveSrc, /<RaceGame[\s\S]*?staffPractice=\{false\}[\s\S]*?roomJoined=\{isJoinedToRoom\}/);

    assert.match(migSql, /DROP TRIGGER IF EXISTS staff_practice_session ON public\.room_race_sessions/);
    assert.match(migSql, /DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public\.room_race_players/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.get_room_race_snapshot/);
    assert.match(migSql, /DELETE FROM public\.room_race_players/);
  });

  test('RaceGame renders all setup options even under staffPractice, creates with Seat #1 auto-join on pure SVG board, explains 1-player Start, and cancels cleanly', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, initReactI18next, i18next, RaceGame, supabase } = bundle;

    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'ar',
      resources: { ar: { translation: arJson } },
    });

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    const rpcCalls = [];
    let activeSess = null;
    let activePlayers = [];
    const channelHandlers = [];
    let closedCount = 0;

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => {
      const ch = {
        on(_type, _filter, cb) {
          channelHandlers.push({ _type, _filter, cb });
          return this;
        },
        subscribe() { return this; },
        send() { return Promise.resolve('ok'); },
        unsubscribe() { return Promise.resolve('ok'); },
      };
      return ch;
    };
    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_room_race_snapshot') {
        return { data: { session: activeSess, players: activePlayers }, error: null };
      }
      if (fn === 'create_board_game_session') {
        activeSess = {
          id: 'race-sess-1',
          room_id: params.p_room_id,
          created_by: 'host-1',
          max_players: params.p_max_players,
          entry_cost: params.p_entry_cost,
          team_mode: params.p_team_mode,
          status: 'waiting',
          is_staff_practice: false,
        };
        return { data: activeSess, error: null };
      }
      if (fn === 'join_race_session') {
        activePlayers = [
          {
            id: 'rp-host-1',
            session_id: 'race-sess-1',
            user_id: 'host-1',
            seat_number: 1,
            position: 0,
            color: '#f43f5e',
            name: 'Yousef',
            avatar_url: 'https://cdn.example/yousef.png',
          },
        ];
        return { data: { success: true, seat_number: 1 }, error: null };
      }
      if (fn === 'cancel_race_session') {
        activeSess = null;
        activePlayers = [];
        return { data: { success: true }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = (table) => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      is() { return this; },
      order() { return this; },
      limit() { return this; },
      single: async () => ({ data: activeSess, error: null }),
      maybeSingle: async () => ({ data: activeSess, error: null }),
      then: (cb) => {
        if (table === 'room_race_players') return cb({ data: activePlayers, error: null });
        if (table === 'v_user_profile_public') {
          return cb({
            data: [{ id: 'host-1', name: 'Yousef', avatar_url: 'https://cdn.example/yousef.png' }],
            error: null,
          });
        }
        return cb({ data: [], error: null });
      },
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(RaceGame, {
              open: true,
              roomJoined: true,
              onClose: () => { closedCount += 1; },
              roomId: 'room-race-1',
              user: { id: 'host-1', name: 'Yousef' },
              canModerate: true,
              staffPractice: true,
              userCoins: 10000,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      // All 4 seat counts & all 6 paid entry costs must render and be editable
      const setupStage = host.querySelector('[data-testid="race-game-setup-stage"]');
      assert.ok(setupStage, 'Moderator setup stage must render when no active round');
      for (const cost of [100, 200, 500, 1000, 5000, 10000]) {
        assert.ok(
          host.querySelectorAll('button').find((b) => b.textContent.trim() === cost.toLocaleString()),
          `Entry cost ${cost} must be selectable`
        );
      }

      // Mute toggle works even before session creation & persists
      const muteBtn = host.querySelector('[data-testid="race-mute-btn"]');
      assert.ok(muteBtn);
      assert.equal(muteBtn.getAttribute('aria-pressed'), 'false');
      await act(async () => { muteBtn.click(); });
      assert.equal(muteBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(globalThis.localStorage.getItem('famo_room_race_muted'), '1');

      // Select 500 coins + toggle Team 2v2 ON, then create round
      const btn500 = host.querySelectorAll('button').find((b) => b.textContent.trim() === (500).toLocaleString());
      await act(async () => { btn500.click(); });
      assert.ok(host.textContent.includes((1800).toLocaleString()), 'Pot preview must update to 1,800');

      const teamBtn = host.querySelector('[data-testid="race-team-mode-btn"]');
      assert.ok(teamBtn && !teamBtn.disabled);
      await act(async () => { teamBtn.click(); });

      const createBtn = host.querySelector('[data-testid="race-create-btn"]');
      await act(async () => { createBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const createCall = rpcCalls.find((c) => c.fn === 'create_board_game_session');
      assert.equal(createCall?.params?.p_entry_cost, 500);
      assert.equal(createCall?.params?.p_team_mode, true);
      assert.ok(rpcCalls.some((c) => c.fn === 'join_race_session' && c.params?.p_user_id === 'host-1'));

      // Pure SVG board & circular token avatar render without canvas
      assert.equal(host.querySelector('canvas'), null, 'RaceGame must never mount <canvas>');
      const svg = host.querySelector('[data-testid="race-board-svg"]');
      assert.ok(svg, 'Must mount pure SVG Snakes & Ladders board');
      const avatarImg = host.querySelector('[data-testid="race-token-avatar-1"]');
      assert.ok(avatarImg && avatarImg.getAttribute('href') === 'https://cdn.example/yousef.png');

      // Clicking Start Race with 1 player surfaces alert instead of silent dead click
      const startBtn = host.querySelector('[data-testid="race-game-start-btn"]');
      await act(async () => { startBtn.click(); });
      const alertEl = host.querySelector('[role="alert"]');
      assert.ok(alertEl && alertEl.textContent.includes(arJson.s2.raceGame.needMinPlayers));

      // Clicking Close (X) when solo creator in 1-player waiting session auto-cancels & closes cleanly
      const closeBtn = host.querySelector('[data-testid="race-game-close-btn"]');
      await act(async () => { closeBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      assert.equal(closedCount, 1);
      assert.ok(rpcCalls.some((c) => c.fn === 'cancel_race_session' && c.params?.p_session_id === 'race-sess-1'));
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.getChannels = origGetChannels;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('Visitor sees unified Join button on RaceGame active round and Realtime cancellation clears board immediately', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, initReactI18next, i18next, RaceGame, supabase } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    let sessionChangeCb = null;
    const liveSess = {
      id: 'race-live-99',
      room_id: 'room-race-2',
      created_by: 'host-99',
      max_players: 4,
      entry_cost: 100,
      status: 'waiting',
      is_staff_practice: false,
    };

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on(type, filter, cb) {
        if (filter?.table === 'room_race_sessions') sessionChangeCb = cb;
        return this;
      },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.rpc = async (fn) => {
      if (fn === 'get_room_race_snapshot') {
        return {
          data: {
            session: liveSess,
            players: [
              { id: 'rp-99', session_id: 'race-live-99', user_id: 'host-99', seat_number: 1, position: 0, color: '#f43f5e', name: 'HostUser' },
            ],
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      is() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: liveSess, error: null }),
      then: (cb) => cb({ data: [], error: null }),
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(RaceGame, {
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-race-2',
              user: { id: 'staff-visitor', name: 'Lala' },
              canModerate: false,
              staffPractice: false,
              userCoins: 50000,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      assert.equal(host.querySelector('[data-testid="race-game-setup-stage"]'), null);
      const joinBtn = host.querySelector('[data-testid="race-join-btn"]');
      assert.ok(joinBtn && joinBtn.textContent.includes('100'), 'Visitor must see Join button for active paid round');
      assert.ok(host.querySelector('[data-testid="race-board-svg"]'));

      // Realtime cancellation clears board immediately back to idle visitor message
      await act(async () => {
        sessionChangeCb({ new: { ...liveSess, status: 'cancelled' } });
      });
      assert.equal(host.querySelector('[data-testid="race-board-svg"]'), null, 'Cancelled status via Realtime must clear Race board');
      assert.ok(host.textContent.includes(enJson.s2.raceGame.waitForHost));
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.getChannels = origGetChannels;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });
});

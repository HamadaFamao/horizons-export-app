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
    sessionStorage: globalThis.sessionStorage,
    matchMedia: globalThis.matchMedia,
    getComputedStyle: globalThis.getComputedStyle,
    ResizeObserver: globalThis.ResizeObserver,
    devicePixelRatio: globalThis.devicePixelRatio,
    AudioContext: globalThis.AudioContext,
    webkitAudioContext: globalThis.webkitAudioContext,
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

  class FakeClassList {
    constructor(el) {
      this._el = el;
    }
    _list() {
      return String(this._el.className || '').split(/\s+/).filter(Boolean);
    }
    _write(arr) {
      this._el.className = arr.join(' ');
    }
    contains(cls) {
      return this._list().includes(cls);
    }
    add(...items) {
      const set = new Set(this._list());
      for (const c of items) if (c) set.add(c);
      this._write([...set]);
    }
    remove(...items) {
      const rm = new Set(items);
      this._write(this._list().filter((c) => !rm.has(c)));
    }
    toggle(cls, force) {
      const has = this.contains(cls);
      const next = force !== undefined ? Boolean(force) : !has;
      if (next) this.add(cls);
      else this.remove(cls);
      return next;
    }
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
    contains(target) {
      if (!target) return false;
      if (target === this) return true;
      for (const c of this.childNodes) {
        if (c === target || c.contains(target)) return true;
      }
      return false;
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
      this.classList = new FakeClassList(this);
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.scrollLeft = 0;
      this.scrollWidth = 300;
      this.clientWidth = 300;
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'disabled') this.disabled = true;
    }
    removeAttribute(k) {
      delete this.attributes[k];
      if (k === 'disabled') this.disabled = false;
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
    set innerHTML(v) {
      this._innerHTML = String(v);
      this.childNodes = [];
    }
    get innerHTML() {
      return this._innerHTML || '';
    }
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
    scrollIntoView() {}
    scrollBy() {}
    focus() {}
    getBoundingClientRect() {
      return { top: 0, left: 0, right: 320, bottom: 320, width: 320, height: 320 };
    }
    getContext() {
      return {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        clearRect() {},
        setTransform() {},
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        clip() {},
        drawImage() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        closePath() {},
        fill() {},
        stroke() {},
        fillText() {},
        strokeText() {},
        createRadialGradient() { return { addColorStop() {} }; },
        createLinearGradient() { return { addColorStop() {} }; },
        measureText(t) { return { width: String(t || '').length * 7 }; },
      };
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: 'click', bubbles: true, target: this });
    }
    get options() {
      return this.querySelectorAll('option');
    }
    get selectedOptions() {
      return this.options.filter((o) => o.selected);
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
      this.data = this.nodeValue;
    }
  }

  class FakeFragment extends FakeNode {
    constructor() { super(11, '#document-fragment'); }
  }

  const makeStorage = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(String(k), String(v)),
      removeItem: (k) => m.delete(String(k)),
      clear: () => m.clear(),
    };
  };

  const doc = new FakeElement('DOCUMENT');
  doc.nodeType = 9;
  doc.visibilityState = 'visible';
  doc.hidden = false;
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
  doc.activeElement = doc.body;
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.querySelectorAll(sel)[0] || null;
  doc.getElementsByTagName = (tag) => doc.documentElement.querySelectorAll(tag);
  doc.getElementById = (id) => {
    let found = null;
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.id === id) {
          found = c;
          return;
        }
        walk(c);
        if (found) return;
      }
    };
    walk(doc.body);
    return found;
  };

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = globalThis;
  globalThis.document = doc;
  globalThis.Node = FakeNode;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  globalThis.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.devicePixelRatio = 1;
  globalThis.AudioContext = undefined;
  globalThis.webkitAudioContext = undefined;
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
      b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({
        path: 'phase10-race-supa-shim',
        namespace: 'phase10-race-supa-shim',
      }));
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-lottie-shim',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-race-supa-shim' }, () => ({
        contents: `
          export const supabase = {
            rpc: async () => ({ data: null, error: null }),
            functions: { invoke: async () => ({ data: {}, error: null }) },
            auth: {
              getSession: async () => ({ data: { session: null }, error: null }),
              getUser: async () => ({ data: { user: null }, error: null }),
            },
            storage: {
              from: () => ({
                createSignedUrl: async () => ({ data: { signedUrl: null }, error: null }),
              }),
            },
            from: () => ({
              select() { return this; },
              update() { return this; },
              eq() { return this; },
              neq() { return this; },
              not() { return this; },
              or() { return this; },
              in() { return this; },
              is() { return this; },
              contains() { return this; },
              order() { return this; },
              limit() { return this; },
              range() { return this; },
              single: async () => ({ data: null, error: null }),
              maybeSingle: async () => ({ data: null, error: null }),
              then: (cb) => cb({ data: [], count: 0, error: null }),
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-lottie-shim' }, () => ({
        contents: `
          import React from 'react';
          export default function LottieMock({ style }) {
            return React.createElement('div', { 'data-lottie-mock': 'true', style });
          }
          export function DotLottieReact({ style }) {
            return React.createElement('div', { 'data-dotlottie-mock': 'true', style });
          }
        `,
        loader: 'js',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-auth-shim' }, () => ({
        contents: `
          import React, { createContext, useContext } from 'react';
          const AuthContext = createContext({});
          export const useAuth = () => globalThis.__PHASE10_TEST_AUTH__ || useContext(AuthContext);
          export function AuthProvider({ children }) {
            return React.createElement(AuthContext.Provider, { value: globalThis.__PHASE10_TEST_AUTH__ || {} }, children);
          }
        `,
        loader: 'js',
      }));
    },
  };

  const entrySource = `
    export { default as React, act } from 'react';
    export { createRoot } from 'react-dom/client';
    export { renderToStaticMarkup } from 'react-dom/server';
    export { MemoryRouter, useLocation } from 'react-router-dom';
    export { I18nextProvider, initReactI18next } from 'react-i18next';
    export { default as i18next } from 'i18next';
    export { supabase } from './src/lib/supabaseClient.js';
    export { default as RaceGameIcon } from './src/components/games/RaceGameIcon.jsx';
    export {
      default as RaceBoardSvg,
      getRaceCellCenter,
      getLadderPathPoints,
      getSnakePathPoints,
      RACE_LADDERS,
      RACE_SNAKES,
    } from './src/components/games/RaceBoardSvg.jsx';
    export { default as RaceGame } from './src/components/room/RaceGame.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as ArcadeRaceView } from './src/components/games/ArcadeRaceView.jsx';
    export { default as GamesArcadePage } from './src/pages/GamesArcadePage.jsx';
    export { default as RoomsLobby } from './src/pages/RoomsLobby.jsx';
    export { default as NotificationBell } from './src/components/NotificationBell.jsx';
    export { default as HomeGamesShelf } from './src/components/home/HomeGamesShelf.jsx';
    export { loadHomeGamesShowcase } from './src/lib/homeApi.js';
    export * from './src/lib/gamesArcadeService.js';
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

    assert.match(liveSrc, /spinStageExpanded = Boolean\(\s*\(spinStageOpen && !spinMinimized\)\s*\|\|\s*\(raceStageOpen && !raceMinimized\)(?:\s*\|\|\s*\(ludoStageOpen && !ludoMinimized\))?(?:\s*\|\|\s*\(showSlotGame && !slotMinimized\))?(?:\s*\|\|\s*\(showCrackGame && !crackMinimized\))?\s*\)/);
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

describe('Phase 10.8 — Snakes & Ladders Visual Upgrade, Turn Timer, Rematch, Standalone Arcade & Multi-Game Shelf', { concurrency: 1 }, () => {
  test('RaceGameIcon renders pure vector SVG with zero blur-md / <filter> and appears in GamesLobby, RoomsLobby, and RaceGame', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      initReactI18next,
      i18next,
      RaceGameIcon,
      GamesLobby,
      RoomsLobby,
      RaceGame,
      supabase,
    } = bundle;

    const iconSrc = readRepoFile('src/components/games/RaceGameIcon.jsx');
    const lobbySrc = readRepoFile('src/components/room/GamesLobby.jsx');
    const roomsSrc = readRepoFile('src/pages/RoomsLobby.jsx');

    for (const bad of ['blur-md', '<filter', 'filter=', 'animate-bounce', 'animate-pulse', '<canvas', 'drop-shadow']) {
      assert.equal(iconSrc.includes(bad), false, `RaceGameIcon must not contain ${bad}`);
    }
    assert.equal(lobbySrc.includes('🐍🪜✨'), false, 'GamesLobby must replace legacy emoji with RaceGameIcon');
    assert.match(roomsSrc, /RaceGameIcon/);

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
    const origRemoveChannel = supabase.removeChannel;
    const origGetChannels = supabase.getChannels;
    const prevTestAuth = globalThis.__PHASE10_TEST_AUTH__;

    globalThis.__PHASE10_TEST_AUTH__ = {
      user: { id: 'viewer-1', name: 'Viewer' },
      session: { user: { id: 'viewer-1' } },
      loading: false,
      isHydrating: false,
    };

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.rpc = async (fn) => {
      if (fn === 'get_active_room_games_summary') {
        return {
          data: [{ room_id: 'room-race-lobby-1', active_games: ['race'], primary_game: 'race' }],
          error: null,
        };
      }
      if (fn === 'get_room_race_snapshot') {
        return { data: { session: null, players: [] }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = (table) => ({
      select() { return this; },
      eq() { return this; },
      neq() { return this; },
      not() { return this; },
      or() { return this; },
      in() { return this; },
      is() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
      then: (cb) => {
        if (table === 'live_rooms') {
          return cb({
            data: [
              {
                id: 'room-race-lobby-1',
                title: 'Snakes & Ladders Room',
                topic: 'Chill Board',
                visibility: 'public',
                is_active: true,
                owner_user_id: 'owner-r1',
                public_room_id: 909,
              },
            ],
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
      // 1. Direct RaceGameIcon live render
      await act(async () => {
        root.render(React.createElement(RaceGameIcon, { size: 48, live: true }));
      });
      const directIcon = host.querySelector('[data-testid="race-game-icon"]');
      assert.ok(directIcon, 'RaceGameIcon must render data-testid="race-game-icon"');
      assert.ok(directIcon.querySelector('svg'), 'RaceGameIcon must render pure <svg>');
      assert.equal(directIcon.querySelector('filter'), null, 'RaceGameIcon must contain zero <filter>');
      const liveRing = directIcon.querySelector('span');
      assert.ok(liveRing && liveRing.className.includes('ring-2') && !liveRing.className.includes('blur-md'));

      // 2. GamesLobby renders RaceGameIcon + live badge when activeRaceSession present
      let pickedGame = null;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(GamesLobby, {
              open: true,
              canModerate: true,
              activeRaceSession: { id: 'race-lobby-sess-1', status: 'waiting' },
              onClose: () => {},
              onSelectGame: (g) => { pickedGame = g; },
            })
          )
        );
      });
      const raceLobbyBtn = host.querySelectorAll('button').find((b) => b.textContent.includes(enJson.s2.gamesLobby.raceName));
      assert.ok(raceLobbyBtn, 'GamesLobby must render Race card');
      assert.ok(raceLobbyBtn.querySelector('[data-testid="race-game-icon"]'), 'GamesLobby Race card must mount RaceGameIcon');
      assert.ok(raceLobbyBtn.textContent.includes(enJson.s2.gamesLobby.live), 'GamesLobby Race card must display live badge');
      await act(async () => { raceLobbyBtn.click(); });
      assert.equal(pickedGame, 'race');

      // 3. RoomsLobby renders RaceGameIcon inside active-game badge next to room.topic
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(RoomsLobby)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      const activeBadge = host.querySelector('[data-testid="room-lobby-active-game-badge"]');
      assert.ok(activeBadge, 'RoomsLobby must render room-lobby-active-game-badge');
      assert.ok(activeBadge.querySelector('[data-testid="race-game-icon"]'), 'RoomsLobby badge must render RaceGameIcon for race');
      assert.ok(host.textContent.includes('📌 Chill Board'), 'RoomsLobby must keep room.topic untouched alongside badge');

      // 4. RaceGame header mounts RaceGameIcon
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(RaceGame, {
              open: true,
              inlineStage: true,
              roomJoined: true,
              roomId: 'room-icon-4',
              user: { id: 'viewer-1', name: 'Viewer' },
              canModerate: true,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      assert.ok(host.querySelector('[data-testid="race-game-icon"]'), 'RaceGame header must render RaceGameIcon');
    } finally {
      globalThis.__PHASE10_TEST_AUTH__ = prevTestAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      supabase.getChannels = origGetChannels;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('RaceBoardSvg renders player avatar tokens + name badges (race-token-name-*), getLadderPathPoints & getSnakePathPoints trace exact endpoints, and animatingCoords positions tokens along path', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      RaceBoardSvg,
      getRaceCellCenter,
      getLadderPathPoints,
      getSnakePathPoints,
    } = bundle;

    // 1. Exact endpoint + path curve assertions
    const ladderPts = getLadderPathPoints(4, 14, 10);
    const lFrom = getRaceCellCenter(4);
    const lTo = getRaceCellCenter(14);
    assert.equal(ladderPts.length, 11);
    assert.deepEqual(ladderPts[0], { x: Number(lFrom.x.toFixed(2)), y: Number(lFrom.y.toFixed(2)) });
    assert.deepEqual(ladderPts[ladderPts.length - 1], { x: Number(lTo.x.toFixed(2)), y: Number(lTo.y.toFixed(2)) });
    assert.deepEqual(ladderPts[5], {
      x: Number(((lFrom.x + lTo.x) / 2).toFixed(2)),
      y: Number(((lFrom.y + lTo.y) / 2).toFixed(2)),
    });

    const snakePts = getSnakePathPoints(87, 24, 14);
    const sFrom = getRaceCellCenter(87);
    const sTo = getRaceCellCenter(24);
    assert.equal(snakePts.length, 15);
    assert.deepEqual(snakePts[0], { x: Number(sFrom.x.toFixed(2)), y: Number(sFrom.y.toFixed(2)) });
    assert.deepEqual(snakePts[snakePts.length - 1], { x: Number(sTo.x.toFixed(2)), y: Number(sTo.y.toFixed(2)) });
    const midSnake = snakePts[7];
    const straightMidX = (sFrom.x + sTo.x) / 2;
    const straightMidY = (sFrom.y + sTo.y) / 2;
    assert.ok(
      Math.hypot(midSnake.x - straightMidX, midSnake.y - straightMidY) > 10,
      'getSnakePathPoints must curve visibly away from straight line'
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          React.createElement(RaceBoardSvg, {
            isPlaying: true,
            currentTurnUserId: 'u-1',
            turnRemainingSec: 9,
            turnDurationSec: 15,
            animatingCoords: { 'u-1': ladderPts[4] },
            players: [
              {
                id: 'rp-1',
                user_id: 'u-1',
                seat_number: 1,
                position: 4,
                color: '#f43f5e',
                name: 'VeryLongPlayerName',
                avatar_url: 'https://cdn.example/avatar-1.png',
              },
              {
                id: 'rp-2',
                user_id: 'u-2',
                seat_number: 2,
                position: 14,
                color: '#3b82f6',
                name: 'Sara Noor',
                avatar_url: null,
              },
            ],
          })
        );
      });

      const tok1 = host.querySelector('[data-testid="race-token-1"]');
      const tok2 = host.querySelector('[data-testid="race-token-2"]');
      assert.ok(tok1 && tok2, 'Player token groups must render');
      assert.equal(
        tok1.style.transform,
        `translate(${ladderPts[4].x.toFixed(1)}px, ${ladderPts[4].y.toFixed(1)}px)`,
        'animatingCoords must position token along path waypoint'
      );
      assert.equal(tok1.style.transition, 'transform 70ms linear');

      const avatar1 = host.querySelector('[data-testid="race-token-avatar-1"]');
      assert.ok(avatar1 && avatar1.getAttribute('href') === 'https://cdn.example/avatar-1.png');
      const clipAttr = avatar1.getAttribute('clip-path') || avatar1.getAttribute('clipPath');
      assert.ok(clipAttr && clipAttr.startsWith('url(#'), 'Avatar <image> must reference SVG clipPath');

      const badge1 = host.querySelector('[data-testid="race-token-name-1"]');
      const badge2 = host.querySelector('[data-testid="race-token-name-2"]');
      assert.ok(badge1 && badge1.textContent === 'VeryLon…', 'Name badge must truncate first word to <=8 chars');
      assert.ok(badge2 && badge2.textContent === 'Sara', 'Name badge must show first word cleanly');

      const timerCircles = tok1.querySelectorAll('circle').filter((c) => c.hasAttribute('stroke-dashoffset') || c.hasAttribute('strokeDashoffset'));
      assert.equal(timerCircles.length, 1, 'Current turn token must render countdown arc');
    } finally {
      await act(async () => { root.unmount(); });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('In-room RaceGame (inlineStage: true) uses sheer card, live setup board, minimize pill, compact Leaderboard toggle, 15s turn timer ring, ladder/snake animation & Same-Group Rematch', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      RaceGame,
      getLadderPathPoints,
      supabase,
    } = bundle;

    const raceSrc = readRepoFile('src/components/room/RaceGame.jsx');
    assert.doesNotMatch(raceSrc, /setTimeout\([^)]*6000/, 'Must NOT auto-wipe Race winner result after 6s');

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

    const rpcCalls = [];
    const broadcastsSent = [];
    const broadcastHandlers = new Map();
    let sessionChangeCb = null;

    const nowMs = Date.now();
    let snapshotResp = { session: null, players: [], rematch_session: null, server_time: new Date(nowMs).toISOString() };
    let dbPlayers = [];
    let dbSession = null;

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on(type, filter, cb) {
        if (type === 'broadcast' && filter?.event) broadcastHandlers.set(filter.event, cb);
        if (filter?.table === 'room_race_sessions') sessionChangeCb = cb;
        return this;
      },
      subscribe() { return this; },
      send(msg) {
        broadcastsSent.push(msg);
        return Promise.resolve('ok');
      },
      unsubscribe() { return Promise.resolve('ok'); },
    });

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_room_race_snapshot') {
        return { data: snapshotResp, error: null };
      }
      if (fn === 'get_games_arcade_leaderboard') {
        return {
          data: [
            { rank: 1, user_id: 'u-2', profile_id: 201, name: 'Nora', wins_count: 6, rounds_played: 9, coins_won: 4200, arcade_points: 910 },
          ],
          error: null,
        };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return {
          data: {
            settings: {
              banner_title_en: 'Champions',
              rank_rewards: [{ rank: 1, badge_name_en: 'Golden Crest', badge_days: 7, gift_name_en: 'Royal Bouquet', gift_qty: 2 }],
            },
            honor_podium: [{ rank: 1, user_id: 'u-2', name: 'Nora', wins_count: 6, coins_won: 4200 }],
          },
          error: null,
        };
      }
      if (fn === 'roll_race_dice') {
        dbPlayers = dbPlayers.map((p) => (p.user_id === 'u-1' ? { ...p, position: 14, last_roll: 2 } : p));
        dbSession = { ...dbSession, current_turn_user_id: 'u-2', turn_started_at: new Date().toISOString() };
        snapshotResp = { ...snapshotResp, session: dbSession, players: dbPlayers };
        return {
          data: { success: true, roll: 2, new_position: 4, final_position: 14, special_event: 'ladder' },
          error: null,
        };
      }
      if (fn === 'request_room_race_rematch') {
        const rematchSess = {
          id: 'race-rematch-2',
          room_id: 'room-108',
          created_by: 'u-1',
          max_players: 2,
          entry_cost: 100,
          team_mode: false,
          status: 'waiting',
          parent_session_id: params.p_session_id,
          is_staff_practice: false,
        };
        const rematchPlayers = [
          { id: 'rm-p1', session_id: 'race-rematch-2', user_id: 'u-2', seat_number: 1, position: 0, color: '#f43f5e', name: 'Nora' },
          { id: 'rm-p2', session_id: 'race-rematch-2', user_id: 'u-1', seat_number: 2, position: 0, color: '#3b82f6', name: 'Yousef' },
        ];
        dbSession = rematchSess;
        dbPlayers = rematchPlayers;
        snapshotResp = { session: rematchSess, players: rematchPlayers, rematch_session: null, server_time: new Date().toISOString() };
        return {
          data: { success: true, created_rematch: false, session: rematchSess, players: rematchPlayers },
          error: null,
        };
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
      single: async () => ({ data: dbSession, error: null }),
      maybeSingle: async () => ({
        data: table === 'live_room_participants' ? { user_id: dbSession?.current_turn_user_id, left_at: null, last_seen_at: new Date().toISOString() } : dbSession,
        error: null,
      }),
      then: (cb) => {
        if (table === 'room_race_players') return cb({ data: dbPlayers, error: null });
        if (table === 'v_user_profile_public') {
          return cb({
            data: [
              { id: 'u-1', name: 'Yousef', avatar_url: null },
              { id: 'u-2', name: 'Nora', avatar_url: null },
            ],
            error: null,
          });
        }
        return cb({ data: [], error: null });
      },
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let minimizedVal = false;

    const renderRace = async ({ minimized = false, initialSession = null, key = 'race-inline' } = {}) => {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(RaceGame, {
              key,
              open: true,
              inlineStage: true,
              minimized,
              onMinimizeChange: (next) => { minimizedVal = next; },
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-108',
              user: { id: 'u-1', name: 'Yousef' },
              canModerate: true,
              staffPractice: false,
              initialSession,
              userCoins: 5000,
            })
          )
        );
      });
    };

    try {
      // 1. Setup stage: sheer card, no fullscreen overlay, live compact board preview
      await renderRace({ minimized: false });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const stage = host.querySelector('[data-testid="race-game-stage"]');
      assert.ok(stage, 'Inline RaceGame stage must mount directly');
      assert.equal(stage.parentNode, host, 'Inline RaceGame must mount without dark fullscreen overlay wrapper');
      assert.equal(
        host.querySelectorAll('div').some((d) => String(d.className || '').includes('fixed inset-0')),
        false,
        'Inline RaceGame must NOT render fixed inset-0 overlay'
      );
      assert.ok(stage.className.includes('bg-slate-950/50'), 'Inline RaceGame must use sheer bg-slate-950/50');
      assert.ok(!stage.className.includes('backdrop-blur') && !stage.className.includes('overflow-hidden'));
      assert.ok(host.querySelector('[data-testid="race-game-setup-stage"]'));
      assert.ok(host.querySelector('[data-testid="race-board-svg"]'), 'Live SVG board preview must render on setup');

      // 2. Compact Leaderboard toggle + Honor Podium
      const lbBtn = host.querySelector('[data-testid="race-room-leaderboard-btn"]');
      assert.ok(lbBtn);
      await act(async () => { lbBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      const lbPanel = host.querySelector('[data-testid="arcade-leaderboard"]');
      assert.ok(lbPanel, 'Clicking race-room-leaderboard-btn must open compact Leaderboard');
      assert.equal(lbPanel.querySelectorAll('a').length, 0, 'Compact room leaderboard must omit Router <Link>');
      await act(async () => {
        lbPanel.querySelector('[data-testid="honor-rewards-trigger"]').click();
      });
      assert.ok(host.querySelector('[data-testid="arcade-honor-podium"]'));
      const backBoardBtn = lbPanel.querySelectorAll('button').find((b) => b.textContent.includes(enJson.phase10.race.backToBoard));
      assert.ok(backBoardBtn);
      await act(async () => { backBoardBtn.click(); });
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null);

      // 3. Minimize pill toggle
      await act(async () => { host.querySelector('[data-testid="race-game-minimize-btn"]').click(); });
      assert.equal(minimizedVal, true);
      await renderRace({ minimized: true });
      const minPill = host.querySelector('[data-testid="race-game-minimized-pill"]');
      assert.ok(minPill && minPill.querySelector('[data-testid="race-game-icon"]'), 'Minimized pill must render with RaceGameIcon');
      await act(async () => { minPill.click(); });
      assert.equal(minimizedVal, false);

      // 4. Playing state: 15s turn timer ring synced via server_time + step-by-step + ladder path animation
      const playingSess = {
        id: 'race-play-108',
        room_id: 'room-108',
        created_by: 'u-1',
        max_players: 2,
        entry_cost: 100,
        status: 'playing',
        current_turn_user_id: 'u-1',
        turn_started_at: new Date(nowMs - 4000).toISOString(),
        is_staff_practice: false,
      };
      dbSession = playingSess;
      dbPlayers = [
        { id: 'rp-1', session_id: 'race-play-108', user_id: 'u-1', seat_number: 1, position: 2, color: '#f43f5e', name: 'Yousef' },
        { id: 'rp-2', session_id: 'race-play-108', user_id: 'u-2', seat_number: 2, position: 54, color: '#3b82f6', name: 'Nora' },
      ];
      snapshotResp = {
        session: playingSess,
        players: dbPlayers,
        rematch_session: null,
        server_time: new Date(nowMs).toISOString(),
      };

      await renderRace({ minimized: false, key: 'race-playing', initialSession: playingSess });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      const timerRing = host.querySelector('[data-testid="race-turn-timer-ring"]');
      assert.ok(timerRing, 'Active playing turn must render race-turn-timer-ring');
      assert.match(timerRing.textContent, /(10|11|12)s/, 'Timer ring must sync elapsed time via server_time');

      // Click dice button to roll 2 -> cell 4 -> ladder to 14
      const diceBtn = host.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === enJson.s2.raceGame.title && !b.disabled);
      assert.ok(diceBtn, 'Current turn player must have enabled dice button');
      await act(async () => { diceBtn.click(); });

      // Wait until ladder waypoint traversal is active (~1550ms) and assert animatingCoords along ladder path
      await act(async () => { await new Promise((r) => setTimeout(r, 1550)); });
      const tok1Moving = host.querySelector('[data-testid="race-token-1"]');
      assert.ok(tok1Moving, 'Token 1 must remain mounted during ladder climb');
      const ladderPts = getLadderPathPoints(4, 14, 10);
      assert.equal(tok1Moving.style.transition, 'transform 70ms linear', 'Ladder climb must animate along path waypoints');
      assert.ok(
        broadcastsSent.some((m) => m?.event === 'player_move' && m?.payload?.pathFrom === 4 && m?.payload?.pathTo === 14 && m?.payload?.pathType === 'ladder'),
        'Must broadcast ladder pathFrom->pathTo move to spectators'
      );
      assert.ok(ladderPts.length === 11);

      // Finish ladder climb settle
      await act(async () => { await new Promise((r) => setTimeout(r, 1100)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'roll_race_dice' && c.params.p_session_id === 'race-play-108'));

      // Spectator snake broadcast animates token 2 along snake curve
      const playerMoveHandler = broadcastHandlers.get('player_move');
      assert.ok(playerMoveHandler);
      await act(async () => {
        playerMoveHandler({
          payload: { userId: 'u-2', position: 34, pathFrom: 54, pathTo: 34, pathType: 'snake', isDone: false, soundType: 'snake' },
        });
      });
      const tok2Moving = host.querySelector('[data-testid="race-token-2"]');
      assert.equal(tok2Moving.style.transition, 'transform 70ms linear', 'Spectator snake slide must use animatingCoords');
      await act(async () => { await new Promise((r) => setTimeout(r, 1200)); });

      // 5. Finished session -> persistent Result Card + rematch_created banner + Same-Group Rematch RPC
      const finishedSess = {
        ...playingSess,
        status: 'finished',
        winner_id: 'u-2',
        winner_coins: 180,
      };
      dbSession = finishedSess;
      snapshotResp = { ...snapshotResp, session: finishedSess };
      await act(async () => {
        sessionChangeCb({ new: finishedSess });
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      const rematchBtn = host.querySelector('[data-testid="race-rematch-btn"]');
      const closeResBtn = host.querySelector('[data-testid="race-close-result-btn"]');
      assert.ok(rematchBtn && closeResBtn, 'Finished race must render persistent result card with Rematch and Close Result');

      const rematchHandler = broadcastHandlers.get('rematch_created');
      assert.ok(rematchHandler);
      const pendingRematchPayload = {
        id: 'race-rematch-2',
        status: 'waiting',
        entry_cost: 100,
        max_players: 2,
        team_mode: false,
        player_count: 1,
        player_ids: ['u-2'],
      };
      snapshotResp = { ...snapshotResp, rematch_session: pendingRematchPayload };
      await act(async () => {
        rematchHandler({
          payload: {
            rematch_session: pendingRematchPayload,
          },
        });
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.ok(host.querySelector('[data-testid="race-rematch-banner"]'), 'rematch_created broadcast must show rematch banner');
      assert.ok(rematchBtn.textContent.includes('1/2'), 'Rematch button must reflect 1/2 joined');

      await act(async () => { rematchBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(
        rpcCalls.some((c) => c.fn === 'request_room_race_rematch' && c.params.p_session_id === 'race-play-108'),
        'Clicking race-rematch-btn must invoke request_room_race_rematch'
      );
      assert.equal(host.querySelector('[data-testid="race-rematch-btn"]'), null, 'Accepting rematch advances back to waiting board');
      assert.ok(host.textContent.includes('2/2'), 'Rematch waiting board must show both players joined (2/2)');

      // 6. Auto-roll on 15s turn expiry when snapshot server_time >= turn_started_at + 15s
      const expiredTurnSess = {
        id: 'race-auto-108',
        room_id: 'room-108',
        created_by: 'u-1',
        max_players: 2,
        entry_cost: 100,
        status: 'playing',
        current_turn_user_id: 'u-1',
        turn_started_at: new Date(nowMs - 16000).toISOString(),
        is_staff_practice: false,
      };
      dbSession = expiredTurnSess;
      dbPlayers = [
        { id: 'rp-a1', session_id: 'race-auto-108', user_id: 'u-1', seat_number: 1, position: 2, color: '#f43f5e', name: 'Yousef' },
        { id: 'rp-a2', session_id: 'race-auto-108', user_id: 'u-2', seat_number: 2, position: 5, color: '#3b82f6', name: 'Nora' },
      ];
      snapshotResp = {
        session: expiredTurnSess,
        players: dbPlayers,
        rematch_session: null,
        server_time: new Date(nowMs).toISOString(),
      };
      await renderRace({ minimized: false, key: 'race-auto-expire', initialSession: expiredTurnSess });
      await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
      assert.ok(
        rpcCalls.some((c) => c.fn === 'roll_race_dice' && c.params.p_session_id === 'race-auto-108'),
        '15s turn timeout must auto-trigger roll_race_dice'
      );
      await act(async () => { await new Promise((r) => setTimeout(r, 2700)); });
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

  test('Standalone GamesArcadePage: selector defaults to Spin, switches to ArcadeRaceView, tests Create (6 stakes + 2/4/6/8 + 2v2), Quick Match, Friends code join + invite, Rematch + Close Result, and NotificationBell deep-link', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      useLocation,
      I18nextProvider,
      initReactI18next,
      i18next,
      GamesArcadePage,
      NotificationBell,
      supabase,
    } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const rpcCalls = [];
    let quickMatchShouldMiss = true;
    let inviteAttempts = 0;

    const raceFriendsRound = {
      id: 'arcade-race-fr-1',
      mode: 'friends',
      status: 'waiting',
      invite_code: 'RACE77',
      entry_cost: 200,
      max_players: 4,
      team_mode: false,
      player_count: 1,
      platform_fee_percent: 10,
      creator_id: 'u-1',
      creator_name: 'Tester',
      players: [{ user_id: 'u-1', seat_number: 1, position: 0, color: '#f43f5e', name: 'Tester' }],
      rematch_session: null,
    };

    const raceFinishedRound = {
      id: 'arcade-race-fin-1',
      mode: 'public',
      status: 'finished',
      entry_cost: 500,
      max_players: 2,
      team_mode: false,
      player_count: 2,
      platform_fee_percent: 10,
      winner_id: 'u-2',
      winner_coins: 900,
      creator_id: 'u-1',
      creator_name: 'Tester',
      players: [
        { user_id: 'u-1', seat_number: 1, position: 64, color: '#f43f5e', name: 'Tester' },
        { user_id: 'u-2', seat_number: 2, position: 100, color: '#3b82f6', name: 'Nora' },
      ],
      rematch_session: null,
    };

    const racePlayingRound = {
      id: 'arcade-race-play-1',
      mode: 'public',
      status: 'playing',
      entry_cost: 200,
      max_players: 2,
      team_mode: false,
      player_count: 2,
      platform_fee_percent: 10,
      creator_id: 'u-1',
      creator_name: 'Tester',
      current_turn_user_id: 'u-1',
      turn_started_at: new Date().toISOString(),
      players: [
        { user_id: 'u-1', seat_number: 1, position: 10, color: '#f43f5e', name: 'Tester' },
        { user_id: 'u-2', seat_number: 2, position: 12, color: '#3b82f6', name: 'Nora' },
      ],
      rematch_session: null,
    };

    const raceRematchRound = {
      id: 'arcade-race-rm-2',
      mode: 'public',
      status: 'waiting',
      parent_session_id: 'arcade-race-fin-1',
      entry_cost: 500,
      max_players: 2,
      team_mode: false,
      player_count: 1,
      platform_fee_percent: 10,
      creator_id: 'u-1',
      creator_name: 'Tester',
      players: [{ user_id: 'u-1', seat_number: 1, position: 0, color: '#f43f5e', name: 'Tester' }],
      rematch_session: null,
    };

    const raceSpectatorPlayingRound = {
      id: 'arcade-race-spec-1',
      mode: 'public',
      status: 'playing',
      entry_cost: 200,
      max_players: 2,
      team_mode: false,
      player_count: 2,
      platform_fee_percent: 10,
      creator_id: 'u-2',
      creator_name: 'Nora',
      current_turn_user_id: 'u-2',
      turn_started_at: new Date().toISOString(),
      players: [
        { user_id: 'u-2', seat_number: 1, position: 15, color: '#f43f5e', name: 'Nora' },
        { user_id: 'u-3', seat_number: 2, position: 8, color: '#3b82f6', name: 'Sam' },
      ],
      rematch_session: null,
    };

    const raceMatchedWaiting = {
      id: 'arcade-race-matched-1',
      mode: 'public',
      status: 'waiting',
      entry_cost: 200,
      max_players: 4,
      team_mode: false,
      player_count: 2,
      platform_fee_percent: 10,
      creator_id: 'u-2',
      creator_name: 'Nora',
      players: [
        { user_id: 'u-2', seat_number: 1, position: 0, color: '#f43f5e', name: 'Nora' },
        { user_id: 'u-1', seat_number: 2, position: 0, color: '#3b82f6', name: 'Tester' },
      ],
    };

    let raceLobbyPool = [];
    let currentNotifs = [
      {
        id: 'n-race-code',
        type: 'friend_request',
        entity_type: 'arcade_race',
        entity_id: 'arcade-race-fr-1',
        message: 'Nora invited you to Snakes & Ladders #AB12CD',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'n-race-id',
        type: 'friend_request',
        entity_type: 'arcade_race',
        entity_id: 'race-77',
        message: 'Snakes & Ladders rematch is open',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'n-race-fallback',
        type: 'friend_request',
        entity_type: 'arcade_race',
        entity_id: null,
        message: 'Snakes & Ladders invite',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
    ];

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        return { data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null, server_time: new Date().toISOString() }, error: null };
      }
      if (fn === 'list_arcade_race_lobby') {
        const focused =
          raceLobbyPool.find((s) => s.id === params?.p_focus_session_id) ||
          (params?.p_focus_session_id === 'arcade-race-fin-1' ? raceFinishedRound : null) ||
          (params?.p_focus_session_id === 'arcade-race-play-1' ? racePlayingRound : null);
        return {
          data: {
            public_sessions: raceLobbyPool.filter((s) => s.mode === 'public'),
            friends_sessions: raceLobbyPool.filter((s) => s.mode === 'friends'),
            my_invites: [],
            focused_session: focused || null,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }
      if (fn === 'create_arcade_race_session') {
        const created = {
          id: 'arcade-race-created-1',
          mode: params.p_mode,
          max_players: params.p_max_players,
          entry_cost: params.p_entry_cost,
          team_mode: params.p_team_mode,
          status: 'waiting',
          player_count: 1,
          platform_fee_percent: 10,
          creator_id: 'u-1',
          creator_name: 'Tester',
          players: [{ user_id: 'u-1', seat_number: 1, position: 0, color: '#f43f5e', name: 'Tester' }],
        };
        raceLobbyPool = [created];
        return { data: { success: true, session: created }, error: null };
      }
      if (fn === 'quick_join_arcade_race') {
        if (quickMatchShouldMiss) {
          return { data: { success: false, matched: 'none', error: 'no_matching_public_round' }, error: null };
        }
        raceLobbyPool = [raceMatchedWaiting];
        return { data: { success: true, session: raceMatchedWaiting }, error: null };
      }
      if (fn === 'join_arcade_race_session') {
        raceLobbyPool = [raceFriendsRound];
        return { data: { success: true, session: raceFriendsRound }, error: null };
      }
      if (fn === 'list_invitable_arcade_friends') {
        return { data: [{ id: 'u-koka', profile_id: 2002, name: 'Koka', avatar_url: null }], error: null };
      }
      if (fn === 'invite_friend_to_arcade_race') {
        inviteAttempts += 1;
        if (inviteAttempts === 1) return { data: { success: false, error: 'temp_err' }, error: null };
        return { data: { success: true }, error: null };
      }
      if (fn === 'roll_arcade_race_dice') {
        return {
          data: { success: true, roll: 3, from_pos: 10, new_position: 13, final_position: 13, seq: 99 },
          error: null,
        };
      }
      if (fn === 'request_arcade_race_rematch') {
        raceLobbyPool = [raceRematchRound];
        return { data: { success: true, created_rematch: true, session: raceRematchRound }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return {
          data: [{ room_id: 'room-live-1', active_games: ['race'], primary_game: 'race' }],
          error: null,
        };
      }
      if (fn === 'get_games_arcade_leaderboard') return { data: [], error: null };
      if (fn === 'get_arcade_honor_and_rewards') return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
      if (fn === 'get_my_admin_system_messages') return { data: { unread: 0, messages: [] }, error: null };
      if (fn === 'get_notifications') return { data: currentNotifs, error: null };
      return { data: null, error: null };
    };
    supabase.from = (table) => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: { coins: 15000 }, error: null }),
      single: async () => ({ data: { coins: 15000 }, error: null }),
      then: (cb) =>
        cb({
          data:
            table === 'live_rooms'
              ? [{ id: 'room-live-1', title: 'Voice Room 1', topic: 'Racing', avatar_url: null, is_locked: false }]
              : [],
          count: 0,
          error: null,
        }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => {};

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const prevTestAuth = globalThis.__PHASE10_TEST_AUTH__;
    globalThis.__PHASE10_TEST_AUTH__ = {
      user: { id: 'u-1', name: 'Tester' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    try {
      // 1. Default /games renders side-by-side bespoke Spin & Race cover cards with ZERO exposed mode buttons
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-default', initialEntries: ['/games'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const gamesGrid = host.querySelector('[data-testid="arcade-games-grid"]');
      const spinCard = host.querySelector('[data-testid="arcade-game-card-spin"]');
      const raceCard = host.querySelector('[data-testid="arcade-game-card-race"]');
      assert.ok(gamesGrid && spinCard && raceCard, 'Hub must render side-by-side Spin and Race cover cards');
      assert.equal(host.querySelector('[data-testid="arcade-game-selector"]'), null, 'Top toggle bar must be removed');
      assert.equal(spinCard.querySelector('[data-testid="arcade-mode-hub"]'), null, 'Outer Spin cover card must NOT expose mode buttons');
      assert.equal(raceCard.querySelector('[data-testid="arcade-race-mode-hub"]'), null, 'Outer Race cover card must NOT expose mode buttons');
      assert.ok(host.querySelector('[data-testid="arcade-live-rooms-strip"]'), 'Live voice rooms strip must appear on hub');

      // Clicking Race cover card enters themed Snakes & Ladders hub with its 5 mode buttons
      await act(async () => { raceCard.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      const raceThemedStage = host.querySelector('[data-testid="arcade-game-themed-stage"]');
      assert.ok(raceThemedStage && raceThemedStage.getAttribute('data-game') === 'race', 'Race themed stage must render inside Race card');
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-race"]'), 'Race identity backdrop must render inside Race game');
      assert.ok(host.querySelector('[data-testid="arcade-back-to-games"]'), 'Back to All Games button must render inside Race hub');
      const raceModeHub = host.querySelector('[data-testid="arcade-race-mode-hub"]');
      assert.ok(raceModeHub, 'arcade-race-mode-hub must render inside Race themed stage');
      for (const tid of [
        'arcade-race-mode-public',
        'arcade-race-mode-friends',
        'arcade-race-open-create-btn',
        'arcade-race-open-quick-btn',
        'arcade-race-open-leaderboard-btn',
      ]) {
        assert.ok(raceModeHub.querySelector(`[data-testid="${tid}"]`), `Race themed stage must contain ${tid}`);
      }

      // 2. ?game=race opens themed Race hub directly, then Create (all 6 stakes, 2/4/6/8 players, 2v2 toggle) + Quick Match
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-qs', initialEntries: ['/games?game=race'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const raceStageFromUrl = host.querySelector('[data-testid="arcade-game-themed-stage"]');
      assert.ok(raceStageFromUrl && raceStageFromUrl.getAttribute('data-game') === 'race', '?game=race must open themed Race hub directly');
      assert.ok(host.querySelector('[data-testid="arcade-race-mode-hub"]'), '?game=race must render Race mode hub');
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-race"]'), '?game=race must show emerald Snakes & Ladders themed background');

      await act(async () => { host.querySelector('[data-testid="arcade-race-open-create-btn"]').click(); });
      const createView = host.querySelector('[data-testid="arcade-race-create-view"]');
      assert.ok(createView && createView.querySelector('[data-testid="race-board-svg"]'));

      for (const cost of [100, 200, 500, 1000, 5000, 10000]) {
        assert.ok(
          createView.querySelectorAll('button').find((b) => b.textContent.includes(cost.toLocaleString())),
          `ArcadeRace Create must render stake ${cost}`
        );
      }

      const teamToggle = host.querySelector('[data-testid="arcade-race-team-mode-btn"]');
      for (const count of [2, 6, 8]) {
        const countBtn = createView.querySelectorAll('button').find((b) => b.textContent.trim() === String(count));
        assert.ok(countBtn, `Player option ${count} must render`);
        await act(async () => { countBtn.click(); });
        assert.equal(teamToggle.disabled, true, `2v2 must be disabled when ${count} players selected`);
      }

      const btn4 = createView.querySelectorAll('button').find((b) => b.textContent.trim() === '4');
      await act(async () => { btn4.click(); });
      assert.equal(teamToggle.disabled, false, '2v2 must be enabled when 4 players selected');
      await act(async () => { teamToggle.click(); });

      const stake500 = createView.querySelectorAll('button').find((b) => b.textContent.includes((500).toLocaleString()));
      await act(async () => { stake500.click(); });
      assert.ok(createView.textContent.includes((1800).toLocaleString()), 'Create preview pot must reflect 500*4*0.9 = 1,800');

      await act(async () => { host.querySelector('[data-testid="arcade-race-create-submit"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const createRaceCall = rpcCalls.find((c) => c.fn === 'create_arcade_race_session');
      assert.deepEqual(createRaceCall?.params, {
        p_mode: 'public',
        p_max_players: 4,
        p_entry_cost: 500,
        p_team_mode: true,
        p_auto_join: true,
      });

      // Quick Match miss + hit
      await act(async () => { host.querySelector('[data-testid="arcade-race-back-to-modes"]').click(); });
      await act(async () => { host.querySelector('[data-testid="arcade-race-open-quick-btn"]').click(); });
      assert.ok(host.querySelector('[data-testid="arcade-race-quick-join-bar"]'));

      await act(async () => { host.querySelector('[data-testid="arcade-race-quick-join-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.equal(
        rpcCalls.filter((c) => c.fn === 'create_arcade_race_session').length,
        1,
        'Quick Match miss must NEVER create a session'
      );
      assert.ok(host.querySelector('[role="alert"]'), 'Quick Match miss must render inline alert');

      quickMatchShouldMiss = false;
      await act(async () => { host.querySelector('[data-testid="arcade-race-quick-join-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const qHitCall = rpcCalls.filter((c) => c.fn === 'quick_join_arcade_race').at(-1);
      assert.deepEqual(qHitCall?.params, { p_min_cost: 100, p_max_cost: 500 });
      assert.ok(host.querySelector('[data-testid="arcade-race-stage"]'), 'Quick Match hit must open active stage');

      // 3. Friends code join + invite modal
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-friends', initialEntries: ['/games?game=race&mode=friends&code=RACE77'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      const codeForm = host.querySelector('form');
      assert.ok(codeForm, 'Friends mode must render code join form');
      await act(async () => {
        codeForm.dispatchEvent({ type: 'submit', bubbles: true, target: codeForm });
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      assert.ok(
        rpcCalls.some((c) => c.fn === 'join_arcade_race_session' && c.params.p_session_id === null && c.params.p_invite_code === 'RACE77')
      );

      const inviteBtn = host.querySelectorAll('button').find((b) => b.textContent.includes(enJson.phase10.arcade.inviteFriendsBtn));
      assert.ok(inviteBtn, 'Friends round must expose Invite Friends button');
      await act(async () => { inviteBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
      const sendInvBtn = host.querySelectorAll('button').find((b) => b.textContent.trim() === enJson.phase10.arcade.sendInviteBtn);
      assert.ok(sendInvBtn, 'Friend invite list must render Koka');
      await act(async () => { sendInvBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      const retryInvBtn = host.querySelectorAll('button').find((b) => b.textContent.includes(enJson.phase10.arcade.inviteFailed));
      assert.ok(retryInvBtn, 'Failed Race friend invite must allow retry');
      await act(async () => { retryInvBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.ok(
        rpcCalls.some((c) => c.fn === 'invite_friend_to_arcade_race' && c.params.p_friend_id === 'u-koka'),
        'Invite retry must invoke invite_friend_to_arcade_race'
      );

      // 3b. Spectator lobby browsing BEFORE entering shows live Watch Round card only before entering
      raceLobbyPool = [raceSpectatorPlayingRound];
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-spectator', initialEntries: ['/games?game=race&mode=public'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.equal(host.querySelector('[data-testid="arcade-race-stage"]'), null, 'Spectator browsing Public lobby must NOT auto-enter live round');
      const specCard = host.querySelector('[data-testid="arcade-race-round-card"]');
      assert.ok(specCard, 'Spectator lobby must list live playing rounds before entering');
      const watchBtn = [...specCard.querySelectorAll('button')].find((b) =>
        b.textContent.includes(enJson.phase10.arcade.watchRoundBtn)
      );
      assert.ok(watchBtn, 'Live round card must offer Watch Round button to spectators');
      await act(async () => { watchBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      assert.ok(host.querySelector('[data-testid="arcade-race-stage"]'), 'Clicking Watch Round enters focused spectator stage');
      assert.equal(host.querySelector('[data-testid="arcade-race-round-card"]'), null, 'Entering round must hide round cards list');
      await act(async () => { host.querySelector('[data-testid="arcade-race-dismiss-stage-btn"]').click(); });
      assert.equal(host.querySelector('[data-testid="arcade-race-stage"]'), null, 'Spectator dismiss exits back to lobby list');

      // 4. Playing stage timer ring + dice-in-card roll + header Resign + focused board (no other games/cards)
      raceLobbyPool = [racePlayingRound];
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-playing', initialEntries: ['/games?game=race&race=arcade-race-play-1'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(host.querySelector('[data-testid="race-turn-timer-ring"]'), 'Playing ArcadeRace must show race-turn-timer-ring');
      const rollBtn = host.querySelector('[data-testid="arcade-race-roll-btn"]');
      assert.ok(rollBtn, 'Active turn must expose dice roll button inside player card');
      assert.equal(
        rollBtn.textContent.includes(enJson.s2.raceGame.yourTurnRoll),
        false,
        'Roll trigger must be the compact dice control rather than the old full-width bottom text button'
      );
      const stageHeader = host.querySelector('[data-testid="arcade-race-stage-header"]');
      assert.ok(
        stageHeader && stageHeader.querySelector('[data-testid="arcade-race-resign-btn"]'),
        'Resign Game button must live inside the active stage header'
      );
      assert.ok(
        stageHeader && stageHeader.querySelector('[data-testid="arcade-race-back-to-modes"]'),
        'Back to modes button must live inside stage header so no double header wastes vertical space'
      );
      const pageRoot = host.querySelector('[data-testid="arcade-page-root"]');
      assert.ok(
        pageRoot && pageRoot.className.includes('h-[100dvh]') && pageRoot.className.includes('overflow-hidden'),
        'Active Race match must lock viewport to 100dvh with overflow-hidden (no vertical page scroll on mobile)'
      );
      const oppsBar = host.querySelector('[data-testid="arcade-race-opponents-bar"]');
      const boardFrame = host.querySelector('[data-testid="arcade-race-board-frame"]');
      const playerDock = host.querySelector('[data-testid="arcade-race-player-dock"]');
      assert.ok(oppsBar && boardFrame && playerDock, 'Active playing cockpit must render opponents bar, board frame, and thumb-friendly player dice dock');
      assert.ok(playerDock.querySelector('[data-testid="arcade-race-roll-btn"]'), 'Active player roll die button must live in the bottom dock');
      assert.ok(readRepoFile('src/components/PwaInstallButton.jsx').includes("location.pathname.startsWith('/games')"), 'PWA install floating button must hide on /games');
      assert.equal(host.querySelector('[data-testid="arcade-games-grid"]'), null, 'Other game cards must stay hidden during round');
      assert.equal(host.querySelector('[data-testid="arcade-game-card-spin"]'), null);
      assert.equal(host.querySelector('[data-testid="arcade-live-rooms-strip"]'), null, 'Live voice rooms strip must stay hidden during active round');
      assert.equal(host.querySelector('[data-testid="arcade-race-round-card"]'), null, 'Joined • View / live round cards must stay hidden inside active round');
      assert.equal(host.querySelector('[data-testid="arcade-race-new-round-btn"]'), null, 'New Round button must stay hidden during active round');
      await act(async () => { rollBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'roll_arcade_race_dice' && c.params.p_session_id === 'arcade-race-play-1'));

      // 5. Finished stage Rematch + Close Result (no New Round inside result)
      raceLobbyPool = [raceFinishedRound];
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-fin-close', initialEntries: ['/games?game=race&race=arcade-race-fin-1'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(host.querySelector('[data-testid="arcade-race-result-box"]'));
      assert.ok(host.querySelector('[data-testid="arcade-race-rematch-btn"]'), 'Finished stage must render Rematch button');
      assert.equal(host.querySelector('[data-testid="arcade-race-new-round-btn"]'), null, 'New Round must not appear on finished Race stage');
      await act(async () => { host.querySelector('[data-testid="arcade-race-close-stage-btn"]').click(); });
      assert.equal(host.querySelector('[data-testid="arcade-race-result-box"]'), null, 'Close Result must dismiss finished stage');

      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-race-fin-rematch', initialEntries: ['/games?game=race&race=arcade-race-fin-1'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      await act(async () => { host.querySelector('[data-testid="arcade-race-rematch-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'request_arcade_race_rematch' && c.params.p_session_id === 'arcade-race-fin-1'));
      assert.equal(host.querySelector('[data-testid="arcade-race-result-box"]'), null, 'Rematch transitions back to waiting stage');

      // 6. NotificationBell arcade_race deep-link navigation
      let currentRoute = '/';
      function LocationProbe() {
        const loc = useLocation();
        currentRoute = `${loc.pathname}${loc.search}`;
        return null;
      }

      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'notif-race', initialEntries: ['/'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(React.Fragment, null, React.createElement(NotificationBell), React.createElement(LocationProbe))
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const bellBtn = host.querySelector(`button[aria-label="${enJson.s1.notifications.bell_aria}"]`);
      assert.ok(bellBtn, 'NotificationBell button must render');

      // Click code invite notification
      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const codeNotifRow = document.body.querySelectorAll('div').find((el) => el.textContent.includes('#AB12CD') && el.className.includes('cursor-pointer'));
      assert.ok(codeNotifRow, 'NotificationBell must render arcade_race code notification');
      await act(async () => { codeNotifRow.click(); });
      assert.equal(currentRoute, '/games?game=race&mode=friends&code=AB12CD');

      // Click entity_id notification
      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const idNotifRow = document.body.querySelectorAll('div').find((el) => el.textContent.includes('Snakes & Ladders rematch is open') && el.className.includes('cursor-pointer'));
      assert.ok(idNotifRow);
      await act(async () => { idNotifRow.click(); });
      assert.equal(currentRoute, '/games?game=race&race=race-77');

      // Click fallback notification
      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const fbNotifRow = document.body.querySelectorAll('div').find((el) => el.textContent.trim().startsWith('Snakes & Ladders invite') && el.className.includes('cursor-pointer'));
      assert.ok(fbNotifRow);
      await act(async () => { fbNotifRow.click(); });
      assert.equal(currentRoute, '/games?game=race&mode=friends');
    } finally {
      globalThis.__PHASE10_TEST_AUTH__ = prevTestAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('Multi-game HomeGamesShelf + homeApi.js: renders general Games Arcade header, direct game cards, open Race & Spin round links, Quick Match, Friends, and Honor Podium', async () => {
    const dom = installMiniDom();
    const {
      React,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      initReactI18next,
      i18next,
      HomeGamesShelf,
      loadHomeGamesShowcase,
      supabase,
    } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    supabase.rpc = async (fn) => {
      if (fn === 'list_arcade_spin_lobby') {
        return {
          data: {
            public_sessions: [
              { id: 'spin-open-55', status: 'waiting', entry_cost: 200, max_players: 4, player_count: 1, creator_name: 'Nadia' },
            ],
          },
          error: null,
        };
      }
      if (fn === 'list_arcade_race_lobby') {
        return {
          data: {
            public_sessions: [
              { id: 'race-open-88', status: 'waiting', entry_cost: 500, max_players: 4, player_count: 2, creator_name: 'Tariq' },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_games_arcade_leaderboard') {
        return {
          data: [{ rank: 1, user_id: 'u-top', name: 'Sami', coins_won: 4500 }],
          error: null,
        };
      }
      return { data: null, error: null };
    };

    try {
      const showcaseItems = await loadHomeGamesShowcase();
      for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
        assert.ok(showcaseItems.some((x) => x.kind === 'game_entry' && x.game === g), `loadHomeGamesShowcase must emit game_entry for ${g}`);
      }
      assert.ok(showcaseItems.some((x) => x.kind === 'round' && x.game === 'race' && x.id === 'race-open-88'));
      assert.ok(showcaseItems.some((x) => x.kind === 'round' && x.game === 'spin' && x.id === 'spin-open-55'));
      assert.ok(showcaseItems.some((x) => x.kind === 'quick_join'));
      assert.ok(showcaseItems.some((x) => x.kind === 'friends'));
      assert.ok(showcaseItems.some((x) => x.kind === 'leader' && x.name === 'Sami'));

      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(HomeGamesShelf, { items: showcaseItems, seed: 0 })
          )
        )
      );

      assert.match(html, /data-testid="home-games-shelf"/);
      assert.ok(html.includes(enJson.phase10.homeShelf.title.replace(/&/g, '&amp;')), 'Shelf must render general Games Arcade header title');
      assert.ok(html.includes(enJson.phase10.homeShelf.subtitle.replace(/&/g, '&amp;')), 'Shelf must render multi-game subtitle');
      for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
        assert.ok(html.includes(`data-testid="home-games-card-game-${g}"`), `Must render direct card home-games-card-game-${g}`);
        assert.ok(html.includes(`data-testid="home-games-cover-art-${g}"`), `Must render bespoke cover art for ${g}`);
      }
      assert.ok(html.includes('data-testid="home-games-cover-medallion"'), 'Game cards must render glowing hero medallion cover frames');
      assert.match(html, /data-testid="race-game-icon"/);
      assert.match(html, /\/games\?game=race&amp;race=race-open-88/);
      assert.match(html, /\/games\?spin=spin-open-55/);
      assert.match(html, /\/games\?quickMin=100&amp;quickMax=500/);
      assert.match(html, /\/games\?mode=friends/);
      assert.match(html, /data-testid="home-games-card-leader-spin"/);
      assert.match(html, /href="\/games\?game=spin"/);
      assert.match(html, /home-games-pill--game/);
      assert.match(html, /#1/);
      assert.ok(!html.includes('/games?tab=leaderboard'), 'Per-game #1 champion card must link directly to game instead of /games?tab=leaderboard');
      assert.match(html, /Sami/);
      assert.match(html, /4[,\s\u00a0.]?500/);
    } finally {
      supabase.rpc = origRpc;
      dom.restore();
    }
  });
});

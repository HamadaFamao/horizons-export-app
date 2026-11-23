import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-ludo-bundle.mjs');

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
      this.scrollWidth = 320;
      this.clientWidth = 320;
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
      return { top: 20, left: 20, right: 340, bottom: 340, width: 320, height: 320 };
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
    name: 'phase10-ludo-env-shim',
    setup(b) {
      b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({
        path: 'phase10-ludo-supa-shim',
        namespace: 'phase10-ludo-supa-shim',
      }));
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-ludo-lottie-shim',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-ludo-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-ludo-supa-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-ludo-lottie-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-ludo-auth-shim' }, () => ({
        contents: `
          import React, { createContext, useContext } from 'react';
          const AuthContext = createContext({});
          export const useAuth = () => globalThis.__PHASE10_LUDO_TEST_AUTH__ || useContext(AuthContext);
          export function AuthProvider({ children }) {
            return React.createElement(AuthContext.Provider, { value: globalThis.__PHASE10_LUDO_TEST_AUTH__ || {} }, children);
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
    export * as ludoUtils from './src/components/room/ludoUtils.js';
    export { default as LudoGameIcon } from './src/components/games/LudoGameIcon.jsx';
    export { default as LudoBoardSvg, LudoPieceGlyph, PIECE_SHAPE_NAMES, TOKEN_RICH_PALETTE } from './src/components/games/LudoBoardSvg.jsx';
    export { default as LudoDice3D } from './src/components/games/LudoDice3D.jsx';
    export { default as LudoEmojiStage, LudoEmojiPickerButton, LUDO_EMOJIS } from './src/components/games/LudoEmojiStage.jsx';
    export { default as LudoGame } from './src/components/room/LudoGame.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as ArcadeLudoView } from './src/components/games/ArcadeLudoView.jsx';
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

describe('Phase 10.17 — Ludo Classic & Flash (Room + Standalone Arcade)', { concurrency: 1 }, () => {
  test('a. Static zero-regression checks across all Ludo components, LiveRoomPage, lobbies, and SQL migration', () => {
    const filesToAudit = [
      'src/components/games/LudoBoardSvg.jsx',
      'src/components/games/LudoGameIcon.jsx',
      'src/components/games/LudoDice3D.jsx',
      'src/components/room/LudoGame.jsx',
      'src/components/games/ArcadeLudoView.jsx',
      'src/components/games/LudoEmojiStage.jsx',
    ];

    for (const relPath of filesToAudit) {
      const src = readRepoFile(relPath);
      for (const forbidden of ['<canvas', '<filter', 'shadowBlur', 'backdrop-blur', 'animate-bounce']) {
        assert.equal(src.includes(forbidden), false, `${relPath} must NOT contain ${forbidden}`);
      }
      assert.doesNotMatch(src, /\bwindow\.confirm\s*\(/, `${relPath} must NOT call window.confirm()`);
      assert.doesNotMatch(src, /\bconfirm\s*\(/, `${relPath} must NOT call confirm()`);
      assert.doesNotMatch(src, /\bwindow\.alert\s*\(/, `${relPath} must NOT call window.alert()`);
      assert.doesNotMatch(src, /\balert\s*\(/, `${relPath} must NOT call alert()`);
    }

    const ludoGameSrc = readRepoFile('src/components/room/LudoGame.jsx');
    assert.match(ludoGameSrc, /get_room_ludo_snapshot/);
    assert.match(ludoGameSrc, /filter: `session_id=eq\.\$\{sessionId\}`/);
    assert.match(ludoGameSrc, /filter: `room_id=eq\.\$\{roomId\}`/);
    assert.match(ludoGameSrc, /auto_advance_room_ludo_turn/);
    assert.match(ludoGameSrc, /request_room_ludo_rematch/);

    const liveSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    assert.match(liveSrc, /ludoStageOpen && !ludoMinimized/);
    assert.match(liveSrc, /get_room_ludo_snapshot/);
    assert.match(liveSrc, /LudoGameIcon/);

    const gamesLobbySrc = readRepoFile('src/components/room/GamesLobby.jsx');
    const roomsLobbySrc = readRepoFile('src/pages/RoomsLobby.jsx');
    assert.match(gamesLobbySrc, /LudoGameIcon/);
    assert.match(roomsLobbySrc, /LudoGameIcon/);

    const migSql = readRepoFile('supabase/migrations/20261121223000_phase10_17_ludo_classic_flash_room_and_arcade.sql');
    assert.match(migSql, /DROP TRIGGER IF EXISTS staff_practice_session ON public\.room_ludo_sessions/);
    assert.match(migSql, /DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public\.room_ludo_players/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.get_room_ludo_snapshot/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.request_room_ludo_rematch/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.auto_advance_room_ludo_turn/);
    assert.match(migSql, /CREATE TABLE IF NOT EXISTS public\.arcade_ludo_sessions/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.list_arcade_ludo_lobby/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.quick_join_arcade_ludo/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.request_arcade_ludo_rematch/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.invite_friend_to_arcade_ludo/);
  });

  test('b. ludoUtils rules: Classic exact entry, Flash locked-lane wrap & unlocked entry, step paths, board coords, move hints & 2v2 teammate-help handoff', () => {
    const {
      getLudoNextPos,
      getLudoMovablePieces,
      getLudoStepPath,
      getPieceBoardCoords,
      evaluateMoveHints,
      getControlledPlayer,
      LUDO_PERSONAL_TARGET,
      LUDO_TEAM_TARGET,
      LUDO_RETIRED_POS,
      START_POSITIONS,
      TRACK_CELLS,
    } = bundle.ludoUtils;

    assert.deepEqual(LUDO_PERSONAL_TARGET, { classic: 4, flash: 2 });
    assert.deepEqual(LUDO_TEAM_TARGET, { classic: 8, flash: 4 });
    assert.equal(LUDO_RETIRED_POS, -2);

    // Classic movement & exact home entry (50 -> 52..57, overshoot rejected)
    assert.equal(getLudoNextPos(-1, 5, { variant: 'classic' }), null);
    assert.equal(getLudoNextPos(-1, 6, { variant: 'classic' }), 0);
    assert.equal(getLudoNextPos(50, 1, { variant: 'classic' }), 52);
    assert.equal(getLudoNextPos(50, 3, { variant: 'classic' }), 54);
    assert.equal(getLudoNextPos(50, 6, { variant: 'classic' }), 57);
    assert.equal(getLudoNextPos(52, 5, { variant: 'classic' }), 57);
    assert.equal(getLudoNextPos(53, 5, { variant: 'classic' }), null, 'Overshoot past 57 must be rejected');
    assert.equal(getLudoNextPos(56, 2, { variant: 'classic' }), null, 'Overshoot from 56 by 2 must be rejected');
    assert.equal(getLudoNextPos(57, 1, { variant: 'classic' }), null);
    assert.equal(getLudoNextPos(-2, 6, { variant: 'classic' }), null);

    // Flash locked-lane wrap (hasCaptured = false) -> NEVER enters 52
    assert.equal(getLudoNextPos(50, 1, { variant: 'flash', hasCaptured: false }), 51);
    assert.equal(getLudoNextPos(50, 2, { variant: 'flash', hasCaptured: false }), 0);
    assert.equal(getLudoNextPos(50, 3, { variant: 'flash', hasCaptured: false }), 1);
    assert.equal(getLudoNextPos(51, 2, { variant: 'flash', hasCaptured: false }), 1);
    assert.equal(getLudoNextPos(49, 5, { variant: 'flash', hasCaptured: false }), 2);

    // Flash unlocked entry (hasCaptured = true)
    assert.equal(getLudoNextPos(50, 1, { variant: 'flash', hasCaptured: true }), 52);
    assert.equal(getLudoNextPos(50, 3, { variant: 'flash', hasCaptured: true }), 54);
    assert.equal(getLudoNextPos(50, 6, { variant: 'flash', hasCaptured: true }), 57);
    assert.equal(getLudoNextPos(51, 2, { variant: 'flash', hasCaptured: true }), 1, 'Piece sitting on 51 continues loop cleanly');
    assert.equal(getLudoNextPos(55, 3, { variant: 'flash', hasCaptured: true }), null, 'Overshoot in Flash unlocked lane must be rejected');

    // Movable pieces skips retired (-2) and finished (57)
    const flashPlayer = { user_id: 'u1', seat_number: 1, piece1: 57, piece2: 50, piece3: -2, piece4: -1, has_captured: false };
    assert.deepEqual(getLudoMovablePieces(flashPlayer, 3, { variant: 'flash', hasCaptured: false }), [2]);
    assert.deepEqual(getLudoMovablePieces(flashPlayer, 6, { variant: 'flash', hasCaptured: false }), [2, 4]);

    // Step-by-step continuity across wrap & entry
    assert.deepEqual(getLudoStepPath(-1, 0, 6, { variant: 'classic' }), [0]);
    assert.deepEqual(getLudoStepPath(50, 1, 3, { variant: 'flash', hasCaptured: false }), [51, 0, 1]);
    assert.deepEqual(getLudoStepPath(51, 1, 2, { variant: 'flash', hasCaptured: false }), [0, 1]);
    assert.deepEqual(getLudoStepPath(50, 54, 3, { variant: 'flash', hasCaptured: true }), [52, 53, 54]);
    assert.deepEqual(getLudoStepPath(48, 53, 4, { variant: 'classic' }), [49, 50, 52, 53]);
    assert.deepEqual(getLudoStepPath(52, 55, 3, { variant: 'classic' }), [53, 54, 55]);

    // Board coordinates: pos=51 must stay on outer track (not redirected to home lane!)
    const p1Pos51 = { user_id: 'u1', seat_number: 1, piece1: 51, piece2: -2, piece3: 57, piece4: -1 };
    const p2 = { user_id: 'u2', seat_number: 2, piece1: 0, piece2: -1, piece3: -1, piece4: -1 };
    const c51 = getPieceBoardCoords(p1Pos51, 0, [p1Pos51, p2], 'u1', 4);
    const expectedCell51 = TRACK_CELLS[(51 + START_POSITIONS[0]) % 52];
    assert.equal(c51.zone, 'outer-track');
    assert.equal(c51.row, expectedCell51[0]);
    assert.equal(c51.col, expectedCell51[1]);
    const cRet = getPieceBoardCoords(p1Pos51, 1, [p1Pos51, p2], 'u1', 4);
    assert.equal(cRet.isRetired, true);
    const cFin = getPieceBoardCoords(p1Pos51, 2, [p1Pos51, p2], 'u1', 4);
    assert.equal(cFin.isFinished, true);

    // evaluateMoveHints: wrapsLocked, canBump, landsSafe, entersHome, finishes, teammate safety, opponent stack protection
    const mover = { user_id: 'u1', seat_number: 1, team_key: 'A', piece1: 50, piece2: 2, piece3: 54, piece4: 10, has_captured: false };
    // Mover colorIdx = 0 (START 39). piece2 at 2 + roll 2 = 4 -> absTrack = (4 + 39) % 52 = 43 (not safe)
    // Opponent seat 2 (colorIdx = 1, START 26): absTrack 43 => opp local pos = (43 - 26 + 52) % 52 = 17
    const oppSingle = { user_id: 'u2', seat_number: 2, team_key: 'B', piece1: 17, piece2: -1, piece3: -1, piece4: -1 };
    const oppStacked = { user_id: 'u2', seat_number: 2, team_key: 'B', piece1: 17, piece2: 17, piece3: -1, piece4: -1 };
    const teammate = { user_id: 'u3', seat_number: 3, team_key: 'A', piece1: 30, piece2: -1, piece3: -1, piece4: -1 };
    // Teammate colorIdx = 2 (START 13): absTrack 43 => local pos = 30

    const flashWrapHint = evaluateMoveHints(mover, 1, 3, [mover, oppSingle], { game_variant: 'flash', max_players: 4, team_mode: false });
    assert.equal(flashWrapHint.nextPos, 1);
    assert.equal(flashWrapHint.wrapsLocked, true);
    assert.equal(flashWrapHint.entersHome, false);

    const bumpHint = evaluateMoveHints(mover, 2, 2, [mover, oppSingle], { game_variant: 'flash', max_players: 4, team_mode: true });
    assert.equal(bumpHint.canBump, true, 'Single opponent piece on unsafe square must flag canBump');
    assert.equal(bumpHint.landsSafe, false);

    const stackedHint = evaluateMoveHints(mover, 2, 2, [mover, oppStacked], { game_variant: 'flash', max_players: 4, team_mode: true });
    assert.equal(stackedHint.canBump, false, 'Opponent stack >= 2 must be protected (canBump=false)');

    const teammateHint = evaluateMoveHints(mover, 2, 2, [mover, teammate], { game_variant: 'flash', max_players: 4, team_mode: true });
    assert.equal(teammateHint.canBump, false, 'Teammates must never flag canBump in 2v2');

    // Safe square: mover piece4 at 10 + roll 3 = 13 -> absTrack = (13 + 39) % 52 = 0 (SAFE_SQUARES[0])
    const safeHint = evaluateMoveHints(mover, 4, 3, [mover, oppSingle], { game_variant: 'classic', max_players: 4, team_mode: false });
    assert.equal(safeHint.landsSafe, true);
    assert.equal(safeHint.canBump, false);

    // Unlocked finishes & entersHome
    const unlockedMover = { ...mover, has_captured: true };
    const enterHint = evaluateMoveHints(unlockedMover, 1, 3, [unlockedMover, oppSingle], { game_variant: 'flash', max_players: 4, team_mode: false });
    assert.equal(enterHint.nextPos, 54);
    assert.equal(enterHint.entersHome, true);
    assert.equal(enterHint.wrapsLocked, false);

    const finishHint = evaluateMoveHints(unlockedMover, 3, 3, [unlockedMover, oppSingle], { game_variant: 'flash', max_players: 4, team_mode: false });
    assert.equal(finishHint.nextPos, 57);
    assert.equal(finishHint.finishes, true);

    // getControlledPlayer 2v2 teammate-help handoff (BOTH Classic at 4 pieces & Flash at 2 pieces!)
    const teamPlayersClassic = [
      { user_id: 'a1', seat_number: 1, team_key: 'A', pieces_finished: 4 },
      { user_id: 'b1', seat_number: 2, team_key: 'B', pieces_finished: 1 },
      { user_id: 'a2', seat_number: 3, team_key: 'A', pieces_finished: 2 },
      { user_id: 'b2', seat_number: 4, team_key: 'B', pieces_finished: 0 },
    ];
    const ctrlClassic = getControlledPlayer(teamPlayersClassic[0], teamPlayersClassic, { game_variant: 'classic', team_mode: true, max_players: 4 });
    assert.equal(ctrlClassic.user_id, 'a2', 'Classic 2v2 must hand off control once turn player reaches 4 finished pieces');

    const teamPlayersClassicNotDone = [
      { user_id: 'a1', seat_number: 1, team_key: 'A', pieces_finished: 3 },
      teamPlayersClassic[1],
      teamPlayersClassic[2],
      teamPlayersClassic[3],
    ];
    assert.equal(
      getControlledPlayer(teamPlayersClassicNotDone[0], teamPlayersClassicNotDone, { game_variant: 'classic', team_mode: true, max_players: 4 }).user_id,
      'a1',
      'Classic 2v2 must NOT hand off before 4 finished pieces'
    );

    const teamPlayersFlash = [
      { user_id: 'a1', seat_number: 1, team_key: 'A', pieces_finished: 2 },
      { user_id: 'b1', seat_number: 2, team_key: 'B', pieces_finished: 0 },
      { user_id: 'a2', seat_number: 3, team_key: 'A', pieces_finished: 1 },
      { user_id: 'b2', seat_number: 4, team_key: 'B', pieces_finished: 0 },
    ];
    const ctrlFlash = getControlledPlayer(teamPlayersFlash[0], teamPlayersFlash, { game_variant: 'flash', team_mode: true, max_players: 4 });
    assert.equal(ctrlFlash.user_id, 'a2', 'Flash 2v2 must hand off control once turn player reaches 2 finished pieces');

    const ctrlSoloFlash = getControlledPlayer(teamPlayersFlash[0], teamPlayersFlash, { game_variant: 'flash', team_mode: false, max_players: 4 });
    assert.equal(ctrlSoloFlash.user_id, 'a1', 'Solo mode must never hand off control to another player');
  });

  test('c. LudoBoardSvg renders pure SVG board, Flash padlocks (locked vs unlocked), skips retired -2 pieces, and fires onPieceClick from both pieces & move previews', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, LudoBoardSvg } = bundle;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const clickedPieces = [];

    const playersLockedAndUnlocked = [
      {
        user_id: 'u1',
        seat_number: 1,
        team_key: 'A',
        name: 'Yousef',
        has_captured: false,
        pieces_finished: 0,
        piece1: 50,
        piece2: 12,
        piece3: -2, // retired piece — must be skipped!
        piece4: -1,
      },
      {
        user_id: 'u2',
        seat_number: 2,
        team_key: 'B',
        name: 'Nora',
        has_captured: true, // unlocked — padlock must be hidden!
        pieces_finished: 1,
        piece1: 57,
        piece2: 14,
        piece3: -1,
        piece4: -1,
      },
    ];

    try {
      await act(async () => {
        root.render(
          React.createElement(LudoBoardSvg, {
            players: playersLockedAndUnlocked,
            viewerUserId: 'u1',
            maxPlayers: 4,
            teamMode: false,
            gameVariant: 'flash',
            currentTurnUserId: 'u1',
            controlledUserId: 'u1',
            isPlaying: true,
            movablePieces: [1, 2],
            lastRoll: 3,
            bumpEffect: { x: 260, y: 180, color: '#ef4444', key: 'b1' },
            unlockEffect: { userId: 'u2', key: 'un1' },
            onPieceClick: (num) => clickedPieces.push(num),
          })
        );
      });

      const svg = host.querySelector('[data-testid="ludo-board-svg"]');
      assert.ok(svg, 'LudoBoardSvg must render data-testid="ludo-board-svg"');
      assert.equal(host.querySelector('canvas'), null, 'LudoBoardSvg must never render <canvas>');
      assert.equal(host.querySelector('filter'), null, 'LudoBoardSvg must never render <filter>');

      // Flash padlock: u1 is geometryIdx 0 (locked), u2 is geometryIdx 1 (unlocked)
      assert.ok(host.querySelector('[data-testid="ludo-lane-lock-0"]'), 'Locked Flash player must show padlock ludo-lane-lock-0');
      assert.equal(host.querySelector('[data-testid="ludo-lane-lock-1"]'), null, 'Unlocked Flash player (has_captured=true) must hide padlock');

      // Retired piece (-2) skipped & distinct sculpted vector piece silhouettes rendered (no avatar photo)
      const p1El = host.querySelector('[data-testid="ludo-piece-u1-1"]');
      const p2El = host.querySelector('[data-testid="ludo-piece-u2-2"]');
      assert.ok(p1El, 'Active piece 1 must render');
      assert.ok(p2El, 'Opponent active piece 2 must render');
      assert.equal(p1El.getAttribute('data-piece-shape'), 'crown', 'Player geometry 0 must use crown piece shape');
      assert.equal(p2El.getAttribute('data-piece-shape'), 'shield', 'Player geometry 1 must use shield piece shape');
      assert.equal(p1El.querySelector('image'), null, 'Piece token must NOT mask color behind avatar <image>');
      assert.equal(p2El.querySelector('image'), null, 'Opponent piece token must NOT mask color behind avatar <image>');
      assert.ok(host.querySelector('[data-testid="ludo-piece-u1-2"]'), 'Active piece 2 must render');
      assert.equal(host.querySelector('[data-testid="ludo-piece-u1-3"]'), null, 'Retired piece (-2) must NOT render');
      assert.deepEqual(bundle.PIECE_SHAPE_NAMES, ['crown', 'shield', 'sun', 'diamond']);

      // Effects rendered
      assert.ok(host.querySelector('[data-testid="ludo-bump-effect"]'), 'Bump explosion overlay must render');
      assert.ok(host.querySelector('[data-testid="ludo-lane-unlock-1"]'), 'Lane unlock celebration ring must render');

      // Clicking movable piece and destination preview both invoke onPieceClick
      const piece1El = host.querySelector('[data-testid="ludo-piece-u1-1"]');
      assert.equal(piece1El.getAttribute('data-movable'), 'true');
      await act(async () => { piece1El.click(); });
      assert.deepEqual(clickedPieces, [1]);

      const preview2El = host.querySelector('[data-testid="ludo-move-preview-2"]');
      assert.ok(preview2El, 'Destination preview marker must render for movable piece 2');
      await act(async () => { preview2El.click(); });
      assert.deepEqual(clickedPieces, [1, 2]);

      // LudoPieceGlyph card legend renders matching sculpted icon shapes
      await act(async () => {
        root.render(
          React.createElement(
            'div',
            { 'data-testid': 'glyph-suite' },
            React.createElement(bundle.LudoPieceGlyph, { colorIdx: 2 }),
            React.createElement(bundle.LudoPieceGlyph, { colorIdx: 3 })
          )
        );
      });
      const glyphSuite = host.querySelector('[data-testid="glyph-suite"]');
      assert.ok(glyphSuite.querySelector('[data-piece-shape="sun"]'), 'Color index 2 glyph must render sun silhouette');
      assert.ok(glyphSuite.querySelector('[data-piece-shape="diamond"]'), 'Color index 3 glyph must render diamond silhouette');
    } finally {
      await act(async () => { root.unmount(); });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('d. In-room LudoGame (inlineStage: true): Classic/Flash toggles, 2v2 in both, all stakes under staffPractice, Seat #1 auto-join, minimize pill, 15s timer, dice roll + move, 2v2 teammate-help, flying emoji & rematch', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, initReactI18next, i18next, LudoGame, supabase } = bundle;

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
    let sessionChangeCb = null;
    const nowMs = Date.now();

    let snapshotResp = { session: null, players: [], rematch_session: null, server_time: new Date(nowMs).toISOString() };
    let dbSession = null;
    let dbPlayers = [];

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on(type, filter, cb) {
        if (filter?.table === 'room_ludo_sessions') sessionChangeCb = cb;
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
      if (fn === 'get_room_ludo_snapshot') {
        return { data: snapshotResp, error: null };
      }
      if (fn === 'create_board_game_session') {
        dbSession = {
          id: 'ludo-sess-1',
          room_id: params.p_room_id,
          created_by: 'u1',
          max_players: params.p_max_players,
          entry_cost: params.p_entry_cost,
          team_mode: params.p_team_mode,
          game_variant: params.p_game_variant || 'classic',
          status: 'waiting',
        };
        dbPlayers = [
          {
            id: 'lp-1',
            session_id: 'ludo-sess-1',
            user_id: 'u1',
            seat_number: 1,
            team_key: 'A',
            color: '#ef4444',
            piece1: 0,
            piece2: -1,
            piece3: -1,
            piece4: -1,
            pieces_finished: 0,
            has_captured: false,
            captures_count: 0,
            name: 'Yousef',
          },
        ];
        snapshotResp = { session: dbSession, players: dbPlayers, rematch_session: null, server_time: new Date(nowMs).toISOString() };
        return { data: dbSession, error: null };
      }
      if (fn === 'get_ludo_roll') {
        dbSession = { ...dbSession, last_roll: 3, display_roll: 3, display_roll_user_id: 'u1' };
        snapshotResp = { ...snapshotResp, session: dbSession };
        return {
          data: {
            success: true,
            roll: 3,
            movable_pieces: [1, 2],
            controlled_user_id: 'u3',
            last_move: { seq: 11, action: 'roll', actor_user_id: 'u1', roll: 3 },
          },
          error: null,
        };
      }
      if (fn === 'move_ludo_piece') {
        dbPlayers = dbPlayers.map((p) => (p.user_id === 'u3' ? { ...p, piece1: 15 } : p));
        dbSession = {
          ...dbSession,
          last_roll: 0,
          current_turn_user_id: 'u2',
          last_move: {
            seq: 12,
            action: 'move',
            actor_user_id: 'u1',
            piece_owner_id: 'u3',
            piece_number: params.p_piece_number,
            roll: 3,
            from_pos: 12,
            new_pos: 15,
            bumped: false,
            lane_unlocked: false,
            piece_finished: false,
          },
        };
        snapshotResp = { ...snapshotResp, session: dbSession, players: dbPlayers };
        return {
          data: {
            success: true,
            roll: 3,
            from_pos: 12,
            new_pos: 15,
            piece_number: params.p_piece_number,
            piece_owner_id: 'u3',
            bumped: false,
            lane_unlocked: false,
            piece_finished: false,
            winner: false,
            last_move: dbSession.last_move,
          },
          error: null,
        };
      }
      if (fn === 'request_room_ludo_rematch') {
        const rmSess = {
          id: 'ludo-rematch-2',
          room_id: 'room-ludo-1',
          created_by: 'u1',
          max_players: 4,
          entry_cost: 500,
          team_mode: true,
          game_variant: 'flash',
          status: 'waiting',
          parent_session_id: params.p_session_id,
        };
        const rmPlayers = [
          { id: 'rm-1', session_id: 'ludo-rematch-2', user_id: 'u1', seat_number: 1, team_key: 'A', name: 'Yousef', piece1: 0, piece2: -1, piece3: -1, piece4: -1 },
        ];
        dbSession = rmSess;
        dbPlayers = rmPlayers;
        snapshotResp = { session: rmSess, players: rmPlayers, rematch_session: null, server_time: new Date().toISOString() };
        return { data: { success: true, created_rematch: true, session: rmSess, players: rmPlayers }, error: null };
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
      maybeSingle: async () => ({ data: dbSession, error: null }),
      then: (cb) => {
        if (table === 'room_ludo_players') return cb({ data: dbPlayers, error: null });
        if (table === 'v_user_profile_public') {
          return cb({
            data: dbPlayers.map((p) => ({ id: p.user_id, name: p.name, avatar_url: p.avatar_url || null })),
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

    const renderLudo = async ({ minimized = false, initialSession = null, key = 'ludo-setup', user = { id: 'u1', name: 'Yousef' } } = {}) => {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(LudoGame, {
              key,
              open: true,
              inlineStage: true,
              minimized,
              onMinimizeChange: (next) => { minimizedVal = next; },
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-ludo-1',
              user,
              canModerate: true,
              staffPractice: true,
              initialSession,
              userCoins: 20000,
            })
          )
        );
      });
    };

    try {
      // 1. Setup stage: Classic & Flash toggles, 2/3/4 players, 2v2 enabled for 4p in BOTH Classic & Flash, all 7 stakes visible under staffPractice
      await renderLudo();
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const setupStage = host.querySelector('[data-testid="ludo-setup-stage"]');
      assert.ok(setupStage, 'In-room Ludo setup stage must render');
      assert.ok(host.querySelector('[data-testid="ludo-board-svg"]'), 'Live SVG board preview must render in setup');

      const classicBtn = host.querySelector('[data-testid="ludo-variant-classic"]');
      const flashBtn = host.querySelector('[data-testid="ludo-variant-flash"]');
      const teamBtn = host.querySelector('[data-testid="ludo-team-mode-btn"]');
      assert.ok(classicBtn && flashBtn && teamBtn);

      // Classic 4p -> team toggle enabled; 2p/3p -> disabled
      assert.equal(teamBtn.disabled, false, 'Team 2v2 must be enabled for 4p in Classic');
      await act(async () => { host.querySelector('[data-testid="ludo-max-players-2"]').click(); });
      assert.equal(teamBtn.disabled, true, 'Team 2v2 must be disabled for 2p');
      await act(async () => { host.querySelector('[data-testid="ludo-max-players-3"]').click(); });
      assert.equal(teamBtn.disabled, true, 'Team 2v2 must be disabled for 3p');
      await act(async () => { host.querySelector('[data-testid="ludo-max-players-4"]').click(); });
      assert.equal(teamBtn.disabled, false, 'Team 2v2 must re-enable at 4p');

      // Switch to Flash -> 2v2 STILL enabled for 4p!
      await act(async () => { flashBtn.click(); });
      assert.equal(flashBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(teamBtn.disabled, false, 'Team 2v2 must be enabled for 4p in Flash mode too');
      await act(async () => { teamBtn.click(); });
      assert.equal(teamBtn.getAttribute('aria-pressed'), 'true');

      // All 7 entry stakes visible even with staffPractice=true
      for (const cost of [0, 100, 200, 500, 1000, 5000, 10000]) {
        assert.ok(host.querySelector(`[data-testid="ludo-entry-cost-${cost}"]`), `Stake ${cost} must be rendered under staffPractice`);
      }
      await act(async () => { host.querySelector('[data-testid="ludo-entry-cost-500"]').click(); });

      // Create Flash 2v2 session -> Seat #1 auto-join
      await act(async () => { host.querySelector('[data-testid="ludo-create-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const createCall = rpcCalls.find((c) => c.fn === 'create_board_game_session');
      assert.deepEqual(createCall?.params, {
        p_game: 'ludo',
        p_room_id: 'room-ludo-1',
        p_max_players: 4,
        p_entry_cost: 500,
        p_team_mode: true,
        p_game_variant: 'flash',
      });
      assert.ok(host.querySelector('[data-testid="ludo-player-card-u1"]'), 'Creator must be auto-joined into Seat #1');

      // 2. Minimize pill toggles cleanly
      await act(async () => { host.querySelector('[data-testid="ludo-minimize-btn"]').click(); });
      assert.equal(minimizedVal, true);
      await renderLudo({ minimized: true });
      const minPill = host.querySelector('[data-testid="ludo-minimized-pill"]');
      assert.ok(minPill && minPill.querySelector('[data-testid="ludo-game-icon"]'), 'Minimized pill must show LudoGameIcon');
      await act(async () => { minPill.click(); });
      assert.equal(minimizedVal, false);

      // 3. Playing Flash 2v2 with Teammate Help (u1 finished 2/2 -> controls teammate u3!), 15s timer ring, dice roll + move, flying emoji
      const playingSess = {
        id: 'ludo-play-2v2',
        room_id: 'room-ludo-1',
        created_by: 'u1',
        max_players: 4,
        entry_cost: 500,
        team_mode: true,
        game_variant: 'flash',
        status: 'playing',
        current_turn_user_id: 'u1',
        turn_started_at: new Date(nowMs - 3000).toISOString(),
        last_roll: 0,
      };
      dbSession = playingSess;
      dbPlayers = [
        { id: 'lp-1', session_id: 'ludo-play-2v2', user_id: 'u1', seat_number: 1, team_key: 'A', name: 'Yousef', piece1: 57, piece2: 57, piece3: -2, piece4: -2, pieces_finished: 2, has_captured: true, captures_count: 1 },
        { id: 'lp-2', session_id: 'ludo-play-2v2', user_id: 'u2', seat_number: 2, team_key: 'B', name: 'Nora', piece1: 10, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
        { id: 'lp-3', session_id: 'ludo-play-2v2', user_id: 'u3', seat_number: 3, team_key: 'A', name: 'Omar', piece1: 12, piece2: 24, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
        { id: 'lp-4', session_id: 'ludo-play-2v2', user_id: 'u4', seat_number: 4, team_key: 'B', name: 'Lina', piece1: 5, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
      ];
      snapshotResp = { session: playingSess, players: dbPlayers, rematch_session: null, server_time: new Date(nowMs).toISOString() };

      await renderLudo({ minimized: false, key: 'ludo-playing-2v2', initialSession: playingSess });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      const timerRing = host.querySelector('[data-testid="ludo-turn-timer-ring"]');
      assert.ok(timerRing, 'Playing turn must display 15s turn timer ring');
      assert.match(timerRing.textContent, /(11|12|13)s/);

      const helpBanner = host.querySelector('[data-testid="ludo-teammate-help-banner"]');
      assert.ok(helpBanner && helpBanner.textContent.includes('Omar'), '2v2 finished player must see teammate-help banner for Omar');

      // Verify dir="ltr" tabletop corner anchoring (2v2: u1 bottom-left, u2 bottom-right, u3 top-right, u4 top-left) & 3D cube dice
      const tabletopGrid = host.querySelector('[data-testid="ludo-tabletop-grid"]');
      assert.equal(tabletopGrid?.getAttribute('dir'), 'ltr', 'In-room tabletop grid must enforce dir="ltr"');
      const cornerBL = host.querySelector('[data-testid="ludo-corner-bottom-left"]');
      const cornerBR = host.querySelector('[data-testid="ludo-corner-bottom-right"]');
      const cornerTR = host.querySelector('[data-testid="ludo-corner-top-right"]');
      const cornerTL = host.querySelector('[data-testid="ludo-corner-top-left"]');
      assert.ok(cornerBL?.querySelector('[data-testid="ludo-player-card-u1"]'), 'Viewer u1 must sit under bottom-left house');
      assert.ok(cornerBR?.querySelector('[data-testid="ludo-player-card-u2"]') && cornerBR?.querySelector('[data-testid="ludo-dice-3d-cube"]'), '2v2 opponent u2 + 3D die must sit bottom-right');
      assert.ok(cornerTR?.querySelector('[data-testid="ludo-player-card-u3"]') && cornerTR?.querySelector('[data-testid="ludo-dice-3d-cube"]'), '2v2 teammate u3 + 3D die must sit top-right');
      assert.ok(cornerTL?.querySelector('[data-testid="ludo-player-card-u4"]') && cornerTL?.querySelector('[data-testid="ludo-dice-3d-cube"]'), '2v2 opponent u4 + 3D die must sit top-left');

      // Roll dice -> verifies true 6-face 3D cube -> highlights teammate u3 movable pieces -> click piece 1 -> calls move_ludo_piece
      const rollBtn = host.querySelector('[data-testid="ludo-roll-btn"]');
      assert.ok(rollBtn && !rollBtn.disabled, 'Active player must have enabled tactile 3D cube dice button');
      assert.ok(cornerBL?.contains(rollBtn), 'Viewer active roll button must sit in bottom-left corner next to viewer card');
      assert.ok(rollBtn.querySelector('[data-testid="ludo-dice-3d-cube"]'), 'Roll button must contain 3D cube ludo-dice-3d-cube');
      assert.equal(rollBtn.querySelectorAll('[data-dice-face]').length, 6, '3D dice cube must render all 6 cube faces');
      assert.equal(rollBtn.textContent.trim(), '', 'Tactile 3D cube dice button must contain zero plain numeric text');
      await act(async () => { rollBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'get_ludo_roll' && c.params.p_session_id === 'ludo-play-2v2'));

      const teammatePiece1 = host.querySelector('[data-testid="ludo-piece-u3-1"]');
      assert.ok(teammatePiece1 && teammatePiece1.getAttribute('data-movable') === 'true', 'Teammate piece 1 must be highlighted as movable');
      await act(async () => { teammatePiece1.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'move_ludo_piece' && c.params.p_piece_number === 1));

      // Trigger flying interactive emoji
      const pickerBtn = host.querySelector('[data-testid="ludo-emoji-picker-btn"]');
      assert.ok(pickerBtn, 'Emoji picker button must render while playing');
      await act(async () => { pickerBtn.click(); });
      const fistOpt = host.querySelector('[data-testid="ludo-emoji-option-fist"]');
      assert.ok(fistOpt, 'Emoji picker must display Ludo reaction options');
      await act(async () => { fistOpt.click(); });
      assert.ok(host.querySelector('[data-testid="ludo-flying-emoji"]'), 'Sending reaction must render flying emoji on LudoEmojiStage');
      assert.ok(broadcastsSent.some((m) => m?.event === 'ludo_emoji' && m?.payload?.emoji === 'fist'), 'Reaction must broadcast ludo_emoji event');

      // 4. Finished result box with Same-Group Rematch
      const finishedSess = {
        ...playingSess,
        status: 'finished',
        winner_team: 'A',
        winner_id: 'u1',
        winner_coins: 900,
      };
      dbSession = finishedSess;
      snapshotResp = { ...snapshotResp, session: finishedSess };
      await act(async () => { sessionChangeCb({ new: finishedSess }); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      const resultBox = host.querySelector('[data-testid="ludo-result-box"]');
      assert.ok(resultBox, 'Finished Ludo match must render ludo-result-box');
      assert.ok(resultBox.textContent.includes('Yousef') && resultBox.textContent.includes('Omar'), 'Team result must display both winning teammates');

      const rematchBtn = host.querySelector('[data-testid="ludo-rematch-btn"]');
      assert.ok(rematchBtn);
      await act(async () => { rematchBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'request_room_ludo_rematch' && c.params.p_session_id === 'ludo-play-2v2'));
      assert.equal(host.querySelector('[data-testid="ludo-result-box"]'), null, 'Rematch transitions back to waiting board');

      // 5. 1v1 perspective symmetry: BOTH Seat 1 (u1) AND Seat 2 (u2) see themselves bottom-left and opponent top-right
      const sess1v1 = {
        id: 'ludo-play-1v1',
        room_id: 'room-ludo-1',
        created_by: 'u1',
        status: 'playing',
        game_variant: 'classic',
        max_players: 2,
        entry_cost: 0,
        team_mode: false,
        current_turn_user_id: 'u2',
        last_roll: 5,
        turn_started_at: new Date(Date.now() - 2000).toISOString(),
      };
      const players1v1 = [
        { id: 'lp-1v1-1', session_id: 'ludo-play-1v1', user_id: 'u1', seat_number: 1, team_key: null, name: 'Yousef', piece1: 4, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
        { id: 'lp-1v1-2', session_id: 'ludo-play-1v1', user_id: 'u2', seat_number: 2, team_key: null, name: 'Nora', piece1: 12, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
      ];
      dbSession = sess1v1;
      dbPlayers = players1v1;
      snapshotResp = { session: sess1v1, players: players1v1, rematch_session: null, server_time: new Date().toISOString() };

      await renderLudo({ initialSession: sess1v1, key: 'ludo-1v1-u1', user: { id: 'u1', name: 'Yousef' } });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(host.querySelector('[data-testid="ludo-corner-bottom-left"]')?.querySelector('[data-testid="ludo-player-card-u1"]'), '1v1 Seat 1 viewer sees self bottom-left');
      assert.ok(host.querySelector('[data-testid="ludo-corner-top-right"]')?.querySelector('[data-testid="ludo-player-card-u2"]'), '1v1 Seat 1 viewer sees opponent top-right');
      assert.ok(host.querySelector('[data-testid="ludo-corner-top-right"]')?.querySelector('[data-testid="ludo-dice-3d-cube"]'), '1v1 Seat 1 viewer sees opponent 3D die top-right');
      assert.equal(host.querySelector('[data-testid="ludo-corner-top-left"]')?.querySelector('[data-testid="ludo-player-card-u1"]') || null, null, '1v1 top-left corner has no u1 card');
      assert.equal(host.querySelector('[data-testid="ludo-corner-top-left"]')?.querySelector('[data-testid="ludo-player-card-u2"]') || null, null, '1v1 top-left corner has no u2 card');
      assert.equal(host.querySelector('[data-testid="ludo-corner-top-left"]')?.querySelector('[data-testid="ludo-dice-3d-cube"]') || null, null, '1v1 top-left corner has no 3D die');
      assert.equal(host.querySelector('[data-testid="ludo-corner-bottom-right"]')?.querySelector('[data-testid="ludo-player-card-u1"]') || null, null, '1v1 bottom-right corner has no u1 card');
      assert.equal(host.querySelector('[data-testid="ludo-corner-bottom-right"]')?.querySelector('[data-testid="ludo-player-card-u2"]') || null, null, '1v1 bottom-right corner has no u2 card');
      assert.equal(host.querySelector('[data-testid="ludo-corner-bottom-right"]')?.querySelector('[data-testid="ludo-dice-3d-cube"]') || null, null, '1v1 bottom-right corner has no 3D die');

      await renderLudo({ initialSession: sess1v1, key: 'ludo-1v1-u2', user: { id: 'u2', name: 'Nora' } });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(host.querySelector('[data-testid="ludo-corner-bottom-left"]')?.querySelector('[data-testid="ludo-player-card-u2"]'), '1v1 Seat 2 viewer ALSO sees self bottom-left');
      assert.ok(host.querySelector('[data-testid="ludo-corner-bottom-left"]')?.querySelector('[data-testid="ludo-roll-btn"]')?.querySelector('[data-testid="ludo-dice-3d-cube"]'), '1v1 Seat 2 viewer sees active 3D roll cube beside bottom-left card');
      assert.ok(host.querySelector('[data-testid="ludo-corner-top-right"]')?.querySelector('[data-testid="ludo-player-card-u1"]'), '1v1 Seat 2 viewer sees Seat 1 opponent top-right');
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

  test('e. Standalone GamesArcadePage + ArcadeLudoView: 3-cover hub, themed Ludo hub, Create (Classic/Flash + 2v2 + 6 stakes), Quick Match, locked 100dvh cockpit, finished Rematch & Close', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      initReactI18next,
      i18next,
      GamesArcadePage,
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
    let ludoLobbyPool = [];

    const ludoPlayingRound = {
      id: 'arcade-ludo-play-1',
      mode: 'public',
      status: 'playing',
      game_variant: 'flash',
      entry_cost: 500,
      max_players: 4,
      team_mode: true,
      player_count: 4,
      platform_fee_percent: 10,
      created_by: 'u-1',
      creator_name: 'Tester',
      current_turn_user_id: 'u-1',
      turn_started_at: new Date().toISOString(),
      last_roll: 0,
      players: [
        { user_id: 'u-1', seat_number: 1, team_key: 'A', name: 'Tester', piece1: 50, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
        { user_id: 'u-2', seat_number: 2, team_key: 'B', name: 'Nora', piece1: 14, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 1, has_captured: true, captures_count: 1 },
        { user_id: 'u-3', seat_number: 3, team_key: 'A', name: 'Omar', piece1: 22, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
        { user_id: 'u-4', seat_number: 4, team_key: 'B', name: 'Lina', piece1: 6, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0, has_captured: false, captures_count: 0 },
      ],
    };

    const ludoFinishedRound = {
      ...ludoPlayingRound,
      id: 'arcade-ludo-fin-1',
      status: 'finished',
      winner_team: 'A',
      winner_id: 'u-1',
      winner_coins: 900,
    };

    const ludoRematchRound = {
      id: 'arcade-ludo-rm-2',
      mode: 'public',
      status: 'waiting',
      game_variant: 'flash',
      parent_session_id: 'arcade-ludo-fin-1',
      entry_cost: 500,
      max_players: 4,
      team_mode: true,
      player_count: 1,
      platform_fee_percent: 10,
      created_by: 'u-1',
      creator_name: 'Tester',
      players: [{ user_id: 'u-1', seat_number: 1, team_key: 'A', name: 'Tester', piece1: 0, piece2: -1, piece3: -1, piece4: -1 }],
    };

    const ludoQuickHitRound = {
      id: 'arcade-ludo-qm-1',
      mode: 'public',
      status: 'waiting',
      game_variant: 'flash',
      entry_cost: 200,
      max_players: 2,
      team_mode: false,
      player_count: 2,
      platform_fee_percent: 10,
      created_by: 'u-2',
      creator_name: 'Nora',
      players: [
        { user_id: 'u-2', seat_number: 1, name: 'Nora', piece1: 0, piece2: -1, piece3: -1, piece4: -1 },
        { user_id: 'u-1', seat_number: 2, name: 'Tester', piece1: 0, piece2: -1, piece3: -1, piece4: -1 },
      ],
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby' || fn === 'list_arcade_race_lobby') {
        return { data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null, server_time: new Date().toISOString() }, error: null };
      }
      if (fn === 'list_arcade_ludo_lobby') {
        const focused =
          ludoLobbyPool.find((s) => s.id === params?.p_focus_session_id) ||
          (params?.p_focus_session_id === 'arcade-ludo-play-1' ? ludoPlayingRound : null) ||
          (params?.p_focus_session_id === 'arcade-ludo-fin-1' ? ludoFinishedRound : null);
        return {
          data: {
            public_sessions: ludoLobbyPool.filter((s) => s.mode === 'public'),
            friends_sessions: ludoLobbyPool.filter((s) => s.mode === 'friends'),
            my_invites: [],
            focused_session: focused || null,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }
      if (fn === 'create_arcade_ludo_session') {
        const created = {
          id: 'arcade-ludo-created-1',
          mode: params.p_mode,
          max_players: params.p_max_players,
          entry_cost: params.p_entry_cost,
          team_mode: params.p_team_mode,
          game_variant: params.p_game_variant,
          status: 'waiting',
          player_count: 1,
          platform_fee_percent: 10,
          created_by: 'u-1',
          creator_name: 'Tester',
          players: [{ user_id: 'u-1', seat_number: 1, team_key: 'A', name: 'Tester', piece1: 0, piece2: -1, piece3: -1, piece4: -1 }],
        };
        ludoLobbyPool = [created];
        return { data: created, error: null };
      }
      if (fn === 'quick_join_arcade_ludo') {
        if (quickMatchShouldMiss) {
          return { data: { success: false, matched: 'none', error: 'no_matching_public_round' }, error: null };
        }
        ludoLobbyPool = [ludoQuickHitRound];
        return { data: { success: true, matched: 'joined', session_id: ludoQuickHitRound.id, session: ludoQuickHitRound }, error: null };
      }
      if (fn === 'roll_arcade_ludo_dice') {
        const updated = { ...ludoPlayingRound, last_roll: 3, display_roll: 3, display_roll_user_id: 'u-1' };
        ludoLobbyPool = [updated];
        return { data: { success: true, roll: 3, movable_pieces: [1], session: updated }, error: null };
      }
      if (fn === 'request_arcade_ludo_rematch') {
        ludoLobbyPool = [ludoRematchRound];
        return { data: { success: true, created_rematch: true, session: ludoRematchRound }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [{ room_id: 'room-1', active_games: ['ludo'], primary_game: 'ludo' }], error: null };
      }
      if (fn === 'get_games_arcade_leaderboard') return { data: [], error: null };
      if (fn === 'get_arcade_honor_and_rewards') return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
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
          data: table === 'live_rooms' ? [{ id: 'room-1', title: 'Ludo Room', topic: 'Ludo', avatar_url: null, is_locked: false }] : [],
          count: 0,
          error: null,
        }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => {};

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const prevTestAuth = globalThis.__PHASE10_LUDO_TEST_AUTH__;
    globalThis.__PHASE10_LUDO_TEST_AUTH__ = {
      user: { id: 'u-1', name: 'Tester' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    try {
      // 1. General /games hub renders 3 bespoke cover cards with ZERO exposed mode buttons
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'hub-3cards', initialEntries: ['/games'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const spinCard = host.querySelector('[data-testid="arcade-game-card-spin"]');
      const raceCard = host.querySelector('[data-testid="arcade-game-card-race"]');
      const ludoCard = host.querySelector('[data-testid="arcade-game-card-ludo"]');
      assert.ok(spinCard && raceCard && ludoCard, '/games hub must render all 3 cover cards (Spin, Race, Ludo)');
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null, 'Hub must not expose Spin mode buttons');
      assert.equal(host.querySelector('[data-testid="arcade-race-mode-hub"]'), null, 'Hub must not expose Race mode buttons');
      assert.equal(host.querySelector('[data-testid="arcade-ludo-mode-hub"]'), null, 'Hub must not expose Ludo mode buttons');

      // Clicking Ludo cover opens themed stage + backdrop + 5 mode buttons
      await act(async () => { ludoCard.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const themedStage = host.querySelector('[data-testid="arcade-game-themed-stage"]');
      assert.ok(themedStage && themedStage.getAttribute('data-game') === 'ludo', 'Ludo cover click must open Ludo themed stage');
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-ludo"]'), 'Ludo backdrop must render');
      const ludoModeHub = host.querySelector('[data-testid="arcade-ludo-mode-hub"]');
      assert.ok(ludoModeHub, 'Ludo 5-mode hub must render');
      for (const tid of [
        'arcade-ludo-mode-public',
        'arcade-ludo-mode-friends',
        'arcade-ludo-open-create-btn',
        'arcade-ludo-open-quick-btn',
        'arcade-ludo-open-leaderboard-btn',
      ]) {
        assert.ok(ludoModeHub.querySelector(`[data-testid="${tid}"]`), `Ludo mode hub must contain ${tid}`);
      }

      // 2. ?game=ludo -> Create view (Classic/Flash + 2v2 enabled for both at 4p + 6 stakes)
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'ludo-create', initialEntries: ['/games?game=ludo'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-open-create-btn"]').click(); });

      const createView = host.querySelector('[data-testid="arcade-ludo-create-view"]');
      assert.ok(createView && createView.querySelector('[data-testid="ludo-board-svg"]'));

      for (const cost of [100, 200, 500, 1000, 5000, 10000]) {
        assert.ok(
          createView.querySelectorAll('button').find((b) => b.textContent.includes(cost.toLocaleString())),
          `Arcade Ludo Create must render stake ${cost}`
        );
      }

      const teamBtn = host.querySelector('[data-testid="arcade-ludo-team-mode-btn"]');
      assert.equal(teamBtn.disabled, false, '2v2 enabled for Classic 4p');
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-variant-flash"]').click(); });
      assert.equal(teamBtn.disabled, false, '2v2 must stay enabled for Flash 4p');
      await act(async () => { teamBtn.click(); });

      const stake500 = createView.querySelectorAll('button').find((b) => b.textContent.includes((500).toLocaleString()));
      await act(async () => { stake500.click(); });

      await act(async () => { host.querySelector('[data-testid="arcade-ludo-create-submit"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const createLudoCall = rpcCalls.find((c) => c.fn === 'create_arcade_ludo_session');
      assert.deepEqual(createLudoCall?.params, {
        p_mode: 'public',
        p_max_players: 4,
        p_entry_cost: 500,
        p_team_mode: true,
        p_game_variant: 'flash',
        p_auto_join: true,
      });

      // 3. Quick Match never creates on miss; opens stage on hit
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-back-to-modes"]').click(); });
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-open-quick-btn"]').click(); });
      assert.ok(host.querySelector('[data-testid="arcade-ludo-quick-join-bar"]'));

      await act(async () => { host.querySelector('[data-testid="arcade-ludo-quick-variant-flash"]').click(); });
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-quick-join-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.equal(
        rpcCalls.filter((c) => c.fn === 'create_arcade_ludo_session').length,
        1,
        'Quick Match miss must NEVER create a session'
      );
      assert.ok(host.querySelector('[role="alert"]'), 'Quick Match miss must surface inline alert');

      quickMatchShouldMiss = false;
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-quick-join-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const qHit = rpcCalls.filter((c) => c.fn === 'quick_join_arcade_ludo').at(-1);
      assert.deepEqual(qHit?.params, { p_min_cost: 100, p_max_cost: 500, p_game_variant: 'flash' });
      assert.ok(host.querySelector('[data-testid="arcade-ludo-stage"]'), 'Quick Match hit must open active stage');

      // 4. Playing cockpit locks viewport to h-[100dvh] overflow-hidden and renders all 4 zones cleanly
      ludoLobbyPool = [ludoPlayingRound];
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'ludo-playing', initialEntries: ['/games?game=ludo&ludo=arcade-ludo-play-1'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      const pageRoot = host.querySelector('[data-testid="arcade-page-root"]');
      assert.ok(
        pageRoot && pageRoot.className.includes('h-[100dvh]') && pageRoot.className.includes('overflow-hidden'),
        'Playing Arcade Ludo must lock arcade-page-root to h-[100dvh] overflow-hidden'
      );
      const stageHeader = host.querySelector('[data-testid="arcade-ludo-stage-header"]');
      assert.ok(stageHeader && stageHeader.querySelector('[data-testid="arcade-ludo-back-to-modes"]'));
      assert.ok(stageHeader && stageHeader.querySelector('[data-testid="arcade-ludo-resign-btn"]'));

      const tabletop = host.querySelector('[data-testid="arcade-ludo-tabletop"]');
      assert.ok(tabletop && tabletop.getAttribute('dir') === 'ltr', 'Arcade tabletop must enforce dir="ltr"');

      const oppCorners = ['ludo-corner-top-left', 'ludo-corner-top-right', 'ludo-corner-bottom-right'];
      for (const cornerId of oppCorners) {
        const cornerEl = tabletop.querySelector(`[data-testid="${cornerId}"]`);
        assert.ok(cornerEl?.querySelector('[data-testid="arcade-ludo-opponent-card"]'), `Arcade ${cornerId} must render opponent corner card`);
        assert.ok(cornerEl?.querySelector('[data-testid="ludo-dice-3d-cube"]'), `Arcade ${cornerId} must render opponent 3D die`);
      }

      const boardFrame = host.querySelector('[data-testid="arcade-ludo-board-frame"]');
      assert.ok(boardFrame && boardFrame.querySelector('[data-testid="ludo-board-svg"]'));

      const bottomLeft = tabletop.querySelector('[data-testid="ludo-corner-bottom-left"]');
      const playerDock = bottomLeft?.querySelector('[data-testid="arcade-ludo-player-dock"]');
      const rollBtn = bottomLeft?.querySelector('[data-testid="arcade-ludo-roll-btn"]');
      assert.ok(playerDock && rollBtn && !rollBtn.disabled, 'Bottom-left corner must render player dock and enabled arcade-ludo-roll-btn');
      assert.ok(rollBtn.querySelector('[data-testid="ludo-dice-3d-cube"]'), 'Arcade roll button must render 3D cube');
      assert.equal(rollBtn.querySelectorAll('[data-dice-face]').length, 6, 'Arcade 3D cube must render 6 cube faces');
      assert.equal(rollBtn.textContent.trim(), '', 'Arcade 3D cube button must contain zero plain numeric text');
      assert.ok(host.querySelector('[data-testid="arcade-ludo-status-footer"]'), 'Arcade slim status footer must render');
      assert.equal(host.querySelector('[data-testid="arcade-games-grid"]'), null);
      assert.equal(host.querySelector('[data-testid="arcade-live-rooms-strip"]'), null);

      await act(async () => { rollBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'roll_arcade_ludo_dice' && c.params.p_session_id === 'arcade-ludo-play-1'));

      // 5. Finished stage supports Rematch & Close
      ludoLobbyPool = [ludoFinishedRound];
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'ludo-fin-close', initialEntries: ['/games?game=ludo&ludo=arcade-ludo-fin-1'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      assert.ok(host.querySelector('[data-testid="arcade-ludo-result-box"]'));
      assert.ok(host.querySelector('[data-testid="arcade-ludo-rematch-btn"]'));
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-close-stage-btn"]').click(); });
      assert.equal(host.querySelector('[data-testid="arcade-ludo-result-box"]'), null, 'Close button must dismiss finished Ludo stage');

      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'ludo-fin-rematch', initialEntries: ['/games?game=ludo&ludo=arcade-ludo-fin-1'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      await act(async () => { host.querySelector('[data-testid="arcade-ludo-rematch-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.ok(rpcCalls.some((c) => c.fn === 'request_arcade_ludo_rematch' && c.params.p_session_id === 'arcade-ludo-fin-1'));
      assert.equal(host.querySelector('[data-testid="arcade-ludo-result-box"]'), null, 'Rematch transitions back to waiting stage');
    } finally {
      globalThis.__PHASE10_LUDO_TEST_AUTH__ = prevTestAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('f. HomeGamesShelf renders Ludo cover card (/games?game=ludo) with LudoGameIcon + open Ludo round link, and NotificationBell routes arcade_ludo deep-links', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      renderToStaticMarkup,
      MemoryRouter,
      useLocation,
      I18nextProvider,
      initReactI18next,
      i18next,
      HomeGamesShelf,
      NotificationBell,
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
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;
    const prevTestAuth = globalThis.__PHASE10_LUDO_TEST_AUTH__;

    const ludoNotifs = [
      {
        id: 'n-ludo-code',
        type: 'friend_request',
        entity_type: 'arcade_ludo',
        entity_id: 'ludo-fr-1',
        message: 'Nora invited you to Ludo #LUDO99',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'n-ludo-id',
        type: 'friend_request',
        entity_type: 'arcade_ludo',
        entity_id: 'ludo-88',
        message: 'Ludo rematch is ready',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'n-ludo-fallback',
        type: 'friend_request',
        entity_type: 'arcade_ludo',
        entity_id: null,
        message: 'Ludo friends invite',
        actor_name: 'Nora',
        is_read: false,
        created_at: new Date().toISOString(),
      },
    ];

    supabase.rpc = async (fn) => {
      if (fn === 'list_arcade_spin_lobby') return { data: { public_sessions: [] }, error: null };
      if (fn === 'list_arcade_race_lobby') return { data: { public_sessions: [] }, error: null };
      if (fn === 'list_arcade_ludo_lobby') {
        return {
          data: {
            public_sessions: [
              { id: 'ludo-open-77', status: 'waiting', game_variant: 'flash', entry_cost: 500, max_players: 4, player_count: 2, creator_name: 'Tariq' },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_games_arcade_leaderboard') return { data: [], error: null };
      if (fn === 'get_my_admin_system_messages') return { data: { unread: 0, messages: [] }, error: null };
      if (fn === 'get_notifications') return { data: ludoNotifs, error: null };
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
      then: (cb) => cb({ data: [], count: 0, error: null }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => {};
    globalThis.__PHASE10_LUDO_TEST_AUTH__ = {
      user: { id: 'u-1', name: 'Tester' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      const showcaseItems = await loadHomeGamesShowcase();
      const ludoEntry = showcaseItems.find((x) => x.kind === 'game_entry' && x.game === 'ludo');
      assert.ok(ludoEntry && ludoEntry.open_count === 1, 'loadHomeGamesShowcase must populate open_count for ludo');
      assert.ok(showcaseItems.some((x) => x.kind === 'round' && x.game === 'ludo' && x.id === 'ludo-open-77'));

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

      assert.match(html, /data-testid="home-games-card-game-ludo"/);
      assert.match(html, /href="\/games\?game=ludo"/);
      assert.match(html, /data-testid="ludo-game-icon"/);
      assert.match(html, /\/games\?game=ludo&amp;ludo=ludo-open-77/);

      // NotificationBell arcade_ludo deep-link navigation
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
            { key: 'notif-ludo', initialEntries: ['/'] },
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
      assert.ok(bellBtn);

      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const codeRow = document.body.querySelectorAll('div').find((el) => el.textContent.includes('#LUDO99') && el.className.includes('cursor-pointer'));
      assert.ok(codeRow);
      await act(async () => { codeRow.click(); });
      assert.equal(currentRoute, '/games?game=ludo&mode=friends&code=LUDO99');

      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const idRow = document.body.querySelectorAll('div').find((el) => el.textContent.includes('Ludo rematch is ready') && el.className.includes('cursor-pointer'));
      assert.ok(idRow);
      await act(async () => { idRow.click(); });
      assert.equal(currentRoute, '/games?game=ludo&ludo=ludo-88');

      await act(async () => { bellBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const fbRow = document.body.querySelectorAll('div').find((el) => el.textContent.trim().startsWith('Ludo friends invite') && el.className.includes('cursor-pointer'));
      assert.ok(fbRow);
      await act(async () => { fbRow.click(); });
      assert.equal(currentRoute, '/games?game=ludo&mode=friends');
    } finally {
      globalThis.__PHASE10_LUDO_TEST_AUTH__ = prevTestAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('g. Phase 10.25 — 2/4 & early-start seat compaction (SQL + waiting diagonal opposite layout) & high-contrast dark tokens + target-reticle previews', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      ludoUtils,
      LudoBoardSvg,
      LudoGame,
      ArcadeLudoView,
      TOKEN_RICH_PALETTE,
      supabase,
    } = bundle;

    // 1. SQL Migration contract check
    const migSql = readRepoFile('supabase/migrations/20261123010000_phase10_25_ludo_seat_compaction_and_start_layout.sql');
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.start_board_game_session\(p_game text, p_session_id uuid\)/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION famo_private\.start_arcade_ludo_internal\(p_session_id uuid\)/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION famo_private\.leave_ludo_session\(p_session_id uuid, p_user_id uuid\)/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.leave_arcade_ludo_session\(p_session_id uuid\)/);
    assert.match(migSql, /v_effective_max := CASE WHEN/);
    assert.match(migSql, /max_players = v_effective_max/);
    assert.match(migSql, /row_number\(\) OVER \(ORDER BY/);
    assert.match(migSql, /REVOKE ALL ON FUNCTION public\.start_board_game_session\(text, uuid\) FROM PUBLIC, anon;/);
    assert.match(migSql, /GRANT EXECUTE ON FUNCTION public\.start_board_game_session\(text, uuid\) TO authenticated;/);
    assert.match(migSql, /REVOKE ALL ON FUNCTION public\.leave_arcade_ludo_session\(uuid\) FROM PUBLIC, anon;/);
    assert.match(migSql, /GRANT EXECUTE ON FUNCTION public\.leave_arcade_ludo_session\(uuid\) TO authenticated;/);
    assert.match(migSql, /famo_competitions\.require_staff_policy\(\)/);
    assert.match(migSql, /NOTIFY pgrst, 'reload schema';/);

    // 2. getEffectiveBoardMaxPlayers geometry helper checks
    const p1 = { user_id: 'u1', seat_number: 1 };
    const p2 = { user_id: 'u2', seat_number: 2 };
    const p3 = { user_id: 'u3', seat_number: 3 };
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'waiting', max_players: 4, team_mode: false }, [p1, p2]), 2);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'waiting', max_players: 3, team_mode: false }, [p1, p2]), 2);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'waiting', max_players: 4, team_mode: true }, [p1, p2]), 4);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'waiting', max_players: 4, team_mode: false }, [p1, p2, p3]), 4);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'waiting', max_players: 4, team_mode: false }, [p1]), 4);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'playing', max_players: 4, team_mode: false }, [p1, p2]), 4);
    assert.equal(ludoUtils.getEffectiveBoardMaxPlayers({ status: 'playing', max_players: 2, team_mode: false }, [p1, p2]), 2);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    const waitSess = {
      id: 'ludo-wait-2of4',
      room_id: 'room-2of4',
      created_by: 'u1',
      status: 'waiting',
      game_variant: 'classic',
      max_players: 4,
      entry_cost: 100,
      team_mode: false,
      mode: 'public',
      player_count: 2,
    };
    const waitPlayers = [
      { id: 'wp1', session_id: 'ludo-wait-2of4', user_id: 'u1', seat_number: 1, name: 'Doaa M', piece1: -1, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0 },
      { id: 'wp2', session_id: 'ludo-wait-2of4', user_id: 'u2', seat_number: 2, name: 'Hamada !!!', piece1: -1, piece2: -1, piece3: -1, piece4: -1, pieces_finished: 0 },
    ];

    supabase.channel = () => ({ on() { return this; }, subscribe() { return this; }, send() { return Promise.resolve(); } });
    supabase.getChannels = () => [];
    supabase.removeChannel = async () => {};

    try {
      supabase.rpc = async (fn) => {
        if (fn === 'get_room_ludo_snapshot') {
          return { data: { session: waitSess, players: waitPlayers, rematch_session: null, server_time: new Date().toISOString() }, error: null };
        }
        if (fn === 'list_arcade_ludo_lobby') {
          return {
            data: {
              public_sessions: [{ ...waitSess, players: waitPlayers }],
              friends_sessions: [],
              my_invites: [],
              focused_session: { ...waitSess, players: waitPlayers },
              server_time: new Date().toISOString(),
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
        limit() { return this; },
        order() { return this; },
        maybeSingle: async () => ({ data: waitSess, error: null }),
        then: (cb) => cb({ data: waitPlayers, error: null }),
      });

      // 3a. In-room LudoGame 2/4 waiting layout viewed by Seat 2 (u2) -> opponent u1 sits top-right (diagonally opposite!)
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(LudoGame, {
              key: 'room-wait-2of4-u2',
              open: true,
              inlineStage: true,
              roomJoined: true,
              roomId: 'room-2of4',
              user: { id: 'u2', name: 'Hamada !!!' },
              userCoins: 5000,
              canModerate: false,
              initialSession: waitSess,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      assert.ok(host.querySelector('[data-testid="ludo-corner-bottom-left"]')?.querySelector('[data-testid="ludo-player-card-u2"]'), '2/4 Seat 2 viewer sits bottom-left');
      assert.ok(host.querySelector('[data-testid="ludo-corner-top-right"]')?.querySelector('[data-testid="ludo-player-card-u1"]'), '2/4 waiting Seat 1 opponent sits diagonally opposite at top-right');
      assert.equal(host.querySelector('[data-testid="ludo-corner-top-left"]')?.querySelector('[data-testid="ludo-player-card-u1"]') || null, null, '2/4 waiting opponent must NOT sit at top-left');
      assert.equal(host.querySelector('[data-testid="ludo-corner-bottom-right"]')?.querySelector('[data-testid="ludo-player-card-u1"]') || null, null, '2/4 waiting opponent must NOT sit at bottom-right');

      const parseTranslate = (el) => {
        const tf = String(el?.style?.transform || '');
        const m = tf.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
        return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
      };
      const oppPos = parseTranslate(host.querySelector('[data-testid="ludo-piece-u1-1"]'));
      const myPos = parseTranslate(host.querySelector('[data-testid="ludo-piece-u2-1"]'));
      assert.ok(oppPos && oppPos.x > 300 && oppPos.y < 300, `2/4 opponent piece 1 must render in top-right home (got ${JSON.stringify(oppPos)})`);
      assert.ok(myPos && myPos.x < 300 && myPos.y > 300, `2/4 viewer piece 1 must render in bottom-left home (got ${JSON.stringify(myPos)})`);

      // 3b. ArcadeLudoView 2/4 waiting layout viewed by Seat 2 (u2) -> opponent u1 sits top-right
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(ArcadeLudoView, {
              key: 'arcade-wait-2of4-u2',
              user: { id: 'u2', name: 'Hamada !!!' },
              userCoins: 5000,
              activeView: 'public',
              modeTab: 'public',
              urlLudoId: 'ludo-wait-2of4',
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      assert.ok(host.querySelector('[data-testid="ludo-corner-bottom-left"]')?.querySelector('[data-testid="arcade-ludo-player-dock"]'), 'Arcade 2/4 viewer dock sits bottom-left');
      assert.ok(host.querySelector('[data-testid="ludo-corner-top-right"]')?.querySelector('[data-testid="arcade-ludo-opponent-card"]'), 'Arcade 2/4 waiting opponent card sits diagonally opposite at top-right');
      assert.equal(host.querySelector('[data-testid="ludo-corner-top-left"]')?.querySelector('[data-testid="arcade-ludo-opponent-card"]') || null, null, 'Arcade 2/4 top-left must remain empty');

      // 4. LudoBoardSvg high-contrast dark jewel palette & distinct hollow target-reticle previews
      assert.equal(TOKEN_RICH_PALETTE.length, 4);
      const pastelForbidden = new Set(['#fca5a5', '#93c5fd', '#fcd34d', '#86efac']);
      for (const pal of TOKEN_RICH_PALETTE) {
        assert.equal(pastelForbidden.has(pal.highlight), false, 'TOKEN_RICH_PALETTE highlight must never use pastel tint');
      }

      const activeBoardPlayers = [
        { user_id: 'u1', seat_number: 1, piece1: 4, piece2: 7, piece3: -1, piece4: -1, has_captured: false },
        // seat 2 starts at abs 13 -> u1 piece2=7 is abs (7+39)%52 = 46; roll=3 => target abs 49.
        // For u2 (corner 1, START 26): abs 49 is local (49-26+52)%52 = 23.
        { user_id: 'u2', seat_number: 2, piece1: 23, piece2: -1, piece3: -1, piece4: -1, has_captured: false },
        { user_id: 'u3', seat_number: 3, piece1: 12, piece2: -1, piece3: -1, piece4: -1, has_captured: false },
        { user_id: 'u4', seat_number: 4, piece1: 18, piece2: -1, piece3: -1, piece4: -1, has_captured: false },
      ];
      await act(async () => {
        root.render(
          React.createElement(LudoBoardSvg, {
            players: activeBoardPlayers,
            viewerUserId: 'u1',
            maxPlayers: 4,
            isPlaying: true,
            currentTurnUserId: 'u1',
            controlledUserId: 'u1',
            movablePieces: [1, 2],
            lastRoll: 3,
            onPieceClick: () => {},
          })
        );
      });

      const svg = host.querySelector('[data-testid="ludo-board-svg"]');
      assert.ok(svg);
      assert.equal(host.querySelector('canvas'), null);
      assert.equal(host.querySelector('filter'), null);

      const pieceGrads = host.querySelectorAll('radialGradient').filter((g) => String(g.id || '').includes('-piece-'));
      assert.equal(pieceGrads.length, 4);
      pieceGrads.forEach((grad, idx) => {
        const stops = grad.querySelectorAll('stop').map((s) => (s.getAttribute('stopColor') || s.getAttribute('stop-color') || '').toLowerCase());
        assert.equal(stops.length, 3);
        assert.equal(stops[0], TOKEN_RICH_PALETTE[idx].highlight.toLowerCase());
        assert.equal(stops[1], TOKEN_RICH_PALETTE[idx].mid.toLowerCase());
        assert.equal(stops[2], TOKEN_RICH_PALETTE[idx].deep.toLowerCase());
        for (const c of stops) {
          assert.equal(pastelForbidden.has(c), false, `Piece gradient stop ${c} must not be pastel`);
        }
      });

      const prev1 = host.querySelector('[data-testid="ludo-move-preview-1"]');
      const prev2 = host.querySelector('[data-testid="ludo-move-preview-2"]');
      assert.ok(prev1 && prev2, 'Both normal & bump move previews must render');
      assert.equal(prev1.getAttribute('data-preview-kind'), 'target-reticle');
      assert.equal(prev2.getAttribute('data-preview-kind'), 'target-reticle');
      assert.ok(prev1.querySelectorAll('path').some((p) => p.getAttribute('stroke') === '#38bdf8'), 'Normal target reticle must render sky-cyan corner brackets');
      assert.ok(prev2.querySelectorAll('path').some((p) => p.getAttribute('stroke') === '#e11d48'), 'Bump target reticle must render crimson capture corner brackets');
      assert.equal(prev1.querySelectorAll('circle').some((c) => c.getAttribute('r') === '6.2'), false, 'Old white-dot marker circle must be removed');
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

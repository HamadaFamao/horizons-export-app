import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-games-bundle.mjs');

const REQUIRED_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function flattenLeaves(obj, prefix = '', out = new Map()) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) out.set(prefix, obj);
    return out;
  }
  for (const [key, val] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      flattenLeaves(val, next, out);
    } else {
      out.set(next, val);
    }
  }
  return out;
}

function extractPlaceholders(value) {
  if (typeof value !== 'string') return [];
  const matches = value.match(/\{\{[^}]+\}\}/g) || [];
  return [...new Set(matches)].sort();
}

function makeCanvas2dContext() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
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
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    measureText(t) {
      return { width: String(t || '').length * 7 };
    },
  };
}

function installMiniDom() {
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    SVGElement: globalThis.SVGElement,
    matchMedia: globalThis.matchMedia,
    getComputedStyle: globalThis.getComputedStyle,
    ResizeObserver: globalThis.ResizeObserver,
    devicePixelRatio: globalThis.devicePixelRatio,
    AudioContext: globalThis.AudioContext,
    webkitAudioContext: globalThis.webkitAudioContext,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
    confirm: globalThis.confirm,
    alert: globalThis.alert,
  };

  class FakeStyle {
    setProperty(k, v) {
      this[k] = v;
    }
    removeProperty(k) {
      delete this[k];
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
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] || null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
    }
    appendChild(child) {
      if (child.nodeType === 11) {
        const items = [...child.childNodes];
        for (const item of items) this.appendChild(item);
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
        const items = [...child.childNodes];
        for (const item of items) this.insertBefore(item, beforeNode);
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
      this._listeners.set(
        type,
        list.filter((item) => item !== fn)
      );
    }
    dispatchEvent(evt) {
      const ev = typeof evt === 'string' ? { type: evt, target: this } : { target: this, ...evt };
      ev.preventDefault = ev.preventDefault || (() => {});
      ev.stopPropagation = ev.stopPropagation || (() => {});
      const list = [...(this._listeners.get(ev.type) || [])];
      for (const fn of list) fn.call(this, ev);
      if (ev.bubbles !== false && this.parentNode) {
        this.parentNode.dispatchEvent(ev);
      }
      return true;
    }
  }

  function matchesSimpleSelector(el, sel) {
    const trimmed = String(sel || '').trim();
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
      this.checked = false;
      this.disabled = false;
      this.width = 300;
      this.height = 150;
      this.scrollLeft = 0;
      this.scrollWidth = 300;
      this.clientWidth = 300;
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
    }
    removeAttribute(k) {
      delete this.attributes[k];
    }
    getAttribute(k) {
      return this.attributes[k] ?? null;
    }
    hasAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attributes, k);
    }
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
    getContext() {
      return makeCanvas2dContext();
    }
    scrollIntoView() {
      this.scrolledIntoView = true;
    }
    scrollBy() {}
    focus() {}
    click() {
      this.dispatchEvent({ type: 'click', bubbles: true, target: this });
    }
    getBoundingClientRect() {
      return { top: 0, left: 0, right: 320, bottom: 320, width: 320, height: 320 };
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
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  class FakeText extends FakeNode {
    constructor(txt) {
      super(3, '#text');
      this.nodeValue = String(txt ?? '');
      this.data = this.nodeValue;
    }
  }

  class FakeFragment extends FakeNode {
    constructor() {
      super(11, '#document-fragment');
    }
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

  const dialogCalls = { confirm: [], alert: [] };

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
  globalThis.confirm = (msg) => {
    dialogCalls.confirm.push(msg);
    return true;
  };
  globalThis.alert = (msg) => {
    dialogCalls.alert.push(msg);
  };

  return {
    dialogCalls,
    restore() {
      Object.assign(globalThis, prev);
    },
  };
}

let bundle = null;

before(async () => {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const lottieShimPlugin = {
    name: 'phase10-shims',
    setup(b) {
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-shims',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-shims' }, () => ({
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
    export { renderToStaticMarkup } from 'react-dom/server';
    export { createRoot } from 'react-dom/client';
    export { MemoryRouter } from 'react-router-dom';
    export { I18nextProvider, initReactI18next } from 'react-i18next';
    export { default as i18next } from 'i18next';

    export { supabase } from './src/lib/supabaseClient.js';
    export { default as SpinWheelIcon } from './src/components/games/SpinWheelIcon.jsx';
    export { default as SpinWheelCanvas } from './src/components/games/SpinWheelCanvas.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as SpinGame } from './src/components/room/SpinGame.jsx';
    export { default as HomeGamesShelf } from './src/components/home/HomeGamesShelf.jsx';
    export { default as ManagedHomeShowcase } from './src/components/home/ManagedHomeShowcase.jsx';
    export { default as GamesArcadePage } from './src/pages/GamesArcadePage.jsx';
    export { default as AdminGamesPage } from './src/pages/admin/AdminGamesPage.jsx';
    export {
      GAME_BADGE_META,
      fetchActiveRoomGamesSummary,
      getRoomActiveGameMeta,
    } from './src/lib/roomGameIndicators.js';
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
    plugins: [lottieShimPlugin],
    alias: { '@': path.join(REPO_ROOT, 'src') },
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });

  bundle = await import(`file://${BUNDLE_PATH.replace(/\\/g, '/')}`);
});

after(() => {
  if (fs.existsSync(BUNDLE_PATH)) {
    try {
      fs.unlinkSync(BUNDLE_PATH);
    } catch {
      // Ignore cleanup errors
    }
  }
});

describe('Phase 10 Part 1 — Spin Wheel Overhaul & Standalone Games Arcade (/games)', () => {
  test('All 21 locale files have identical leaf counts, matching placeholders, and complete phase10.* + admin nav keys', () => {
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const enLeaves = flattenLeaves(enJson);
    const arLeaves = flattenLeaves(arJson);

    assert.equal(enLeaves.get('s4.admin.layout.nav.games'), 'Games Arcade & Rewards');
    assert.equal(arLeaves.get('s4.admin.layout.nav.games'), 'صالة الألعاب والمكافآت');
    assert.ok(enLeaves.get('phase10.homeShelf.title'));
    assert.ok(arLeaves.get('phase10.arcade.title'));

    for (const lang of REQUIRED_LOCALES) {
      const json = JSON.parse(readRepoFile(`src/locales/${lang}.json`));
      const leaves = flattenLeaves(json);
      assert.equal(leaves.size, enLeaves.size, `Leaf count mismatch for ${lang}`);
      for (const [k, enVal] of enLeaves.entries()) {
        assert.ok(leaves.has(k), `Missing key ${k} in ${lang}`);
        const val = leaves.get(k);
        assert.equal(typeof val, typeof enVal);
        if (typeof enVal === 'string') {
          assert.ok(val.trim().length > 0, `Empty string for ${k} in ${lang}`);
          assert.deepEqual(extractPlaceholders(val), extractPlaceholders(enVal), `Placeholder mismatch for ${k} in ${lang}`);
        }
      }
    }
  });

  test('SpinWheelIcon & GamesLobby render jeweled vector SVG (not 🎡✨ emoji) and fire onOpenArcade without Router', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, i18next, initReactI18next, SpinWheelIcon, GamesLobby } = bundle;
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'ar',
      resources: { ar: { translation: arJson } },
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let openedArcade = false;
    let selectedGame = null;

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(GamesLobby, {
              open: true,
              onClose: () => {},
              onSelectGame: (g) => {
                selectedGame = g;
              },
              onOpenArcade: () => {
                openedArcade = true;
              },
              activeGames: { spin: { id: 'spin-1' } },
              canModerate: true,
            })
          )
        );
      });

      const svgs = host.querySelectorAll('svg');
      assert.ok(svgs.length >= 1);
      assert.doesNotMatch(readRepoFile('src/components/room/GamesLobby.jsx'), /🎡✨/);
      assert.ok(host.querySelector('[data-testid="spin-wheel-icon"]'));

      const buttons = host.querySelectorAll('button');
      const arcadeBtn = buttons.find((b) => b.textContent.includes('صالة الألعاب'));
      assert.ok(arcadeBtn, 'Games Arcade shortcut button must render inside GamesLobby');
      await act(async () => {
        arcadeBtn.click();
      });
      assert.equal(openedArcade, true);

      const spinCard = buttons.find((b) => b.textContent.includes(arJson.s2.gamesLobby.spinName));
      assert.ok(spinCard);
      await act(async () => {
        spinCard.click();
      });
      assert.equal(selectedGame, 'spin');

      // Direct SpinWheelIcon render
      await act(async () => {
        root.render(React.createElement(SpinWheelIcon, { size: 42, live: true }));
      });
      assert.ok(host.querySelector('[data-testid="spin-wheel-icon"]'));
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('SpinGame opens via single get_room_spin_snapshot RPC, shows live wheel setup, minimizes cleanly, and closes/cancels without window.confirm', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, i18next, initReactI18next, SpinGame, supabase } = bundle;
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'ar',
      resources: { ar: { translation: arJson } },
    });

    const rpcCalls = [];
    const origRpc = supabase.rpc;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    let sessionState = null;
    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_room_spin_snapshot') {
        return { data: sessionState ? { session: sessionState, players: [] } : { session: null, players: [] }, error: null };
      }
      if (fn === 'create_spin_session') {
        sessionState = {
          id: 'room-spin-10',
          room_id: params.p_room_id,
          max_players: params.p_max_players,
          entry_cost: params.p_entry_cost,
          status: 'waiting',
          created_by: 'mod-1',
        };
        return { data: sessionState, error: null };
      }
      if (fn === 'cancel_spin_session') {
        sessionState = null;
        return { data: { success: true }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.channel = () => ({
      on() {
        return this;
      },
      subscribe() {
        return this;
      },
      unsubscribe() {
        return Promise.resolve('ok');
      },
    });
    supabase.removeChannel = () => {};

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let closed = false;
    let minimizedVal = false;

    const renderSpin = async (minimizedFlag) => {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              onClose: () => {
                closed = true;
              },
              roomId: 'room-1',
              user: { id: 'mod-1', name: 'Host' },
              canModerate: true,
              userCoins: 5000,
              inlineStage: true,
              minimized: minimizedFlag,
              onMinimizeChange: (next) => {
                minimizedVal = next;
              },
            })
          )
        );
      });
    };

    try {
      await renderSpin(false);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      assert.equal(
        rpcCalls.filter((c) => c.fn === 'get_room_spin_snapshot').length,
        1,
        'Must use fast single-RPC snapshot without looping when default props are omitted'
      );
      const inlineStage = host.querySelector('[data-testid="spin-game-stage"]');
      assert.ok(inlineStage && inlineStage.className.includes('fixed'), 'Must render compact inline stage');
      assert.ok(host.querySelector('canvas'), 'Live setup wheel canvas must appear directly on initial setup stage');

      const minBtn = host.querySelector('[data-testid="spin-game-minimize-btn"]');
      assert.ok(minBtn && minBtn.className.includes('w-9 h-9'));
      await act(async () => {
        minBtn.click();
      });
      assert.equal(minimizedVal, true);

      await renderSpin(true);
      const pill = host.querySelector('[data-testid="spin-game-minimized-pill"]');
      assert.ok(pill, 'Minimized pill must render');
      await act(async () => {
        pill.click();
      });
      assert.equal(minimizedVal, false);

      await renderSpin(false);
      const closeBtn = host.querySelector('[data-testid="spin-game-close-btn"]');
      assert.ok(closeBtn && closeBtn.className.includes('w-9 h-9'));
      await act(async () => {
        closeBtn.click();
      });
      assert.equal(closed, true);

      // Create session then test inline 2-step cancel without window.confirm
      const createBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(arJson.s2.spinGame.createSpinGame));
      assert.ok(createBtn);
      await act(async () => {
        createBtn.click();
      });

      const cancelTrigger = host.querySelector('[data-testid="spin-game-cancel-btn"]');
      assert.ok(cancelTrigger && cancelTrigger.textContent.includes(arJson.s2.spinGame.cancelGame));
      await act(async () => {
        cancelTrigger.click();
      });
      const confirmCancelBtn = host.querySelector('[data-testid="spin-game-confirm-cancel-btn"]');
      assert.ok(
        confirmCancelBtn && confirmCancelBtn.textContent.includes(arJson.s2.liveRoom.confirm),
        'Inline 2-step cancel confirmation button must appear'
      );
      await act(async () => {
        confirmCancelBtn.click();
      });
      assert.ok(rpcCalls.some((c) => c.fn === 'cancel_spin_session'));
      assert.equal(dom.dialogCalls.confirm.length, 0);
      assert.equal(dom.dialogCalls.alert.length, 0);

      // Regression check: stateful LiveRoomPage-like wrapper with inline filter/map/onSessionChange and active session
      const snapshotCountBeforeWrapper = rpcCalls.filter((c) => c.fn === 'get_room_spin_snapshot').length;
      sessionState = {
        id: 'room-spin-live',
        room_id: 'room-2',
        max_players: 4,
        entry_cost: 200,
        status: 'waiting',
        created_by: 'mod-1',
      };
      const baseParticipants = [{ user_id: 'mod-1', name: 'Host', is_demo_visitor: false }];
      let sessionChangeNotifications = 0;

      function LiveRoomSpinWrapper() {
        const [activeSpinSession, setActiveSpinSession] = React.useState(sessionState);
        return React.createElement(SpinGame, {
          open: true,
          onClose: () => {},
          roomId: 'room-2',
          user: { id: 'mod-1', name: 'Host' },
          canModerate: true,
          activeParticipants: baseParticipants.filter((p) => !p.is_demo_visitor),
          participantsMap: {},
          userCoins: 5000,
          initialSession: activeSpinSession,
          inlineStage: true,
          onSessionChange: (nextSess) => {
            sessionChangeNotifications += 1;
            setActiveSpinSession(nextSess || null);
          },
        });
      }

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(LiveRoomSpinWrapper)
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 80));
      });

      const snapshotCallsInWrapper =
        rpcCalls.filter((c) => c.fn === 'get_room_spin_snapshot').length - snapshotCountBeforeWrapper;
      assert.equal(
        snapshotCallsInWrapper,
        1,
        'SpinGame must call get_room_spin_snapshot exactly once on open inside LiveRoomPage-like wrapper'
      );
      assert.equal(sessionChangeNotifications, 1, 'onSessionChange must not re-fire redundantly when session is unchanged');
    } finally {
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('RoomsLobby & LiveRoomPage wire active game indicator next to room.topic cleanly without altering room.topic', () => {
    const roomsSrc = readRepoFile('src/pages/RoomsLobby.jsx');
    const liveSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const { getRoomActiveGameMeta } = bundle;

    assert.match(roomsSrc, /fetchActiveRoomGamesSummary/);
    assert.match(roomsSrc, /data-testid="room-lobby-active-game-badge"/);
    assert.match(roomsSrc, /📌\s*\{room\.topic\}[\s\S]*?data-testid="room-lobby-active-game-badge"/);
    assert.doesNotMatch(roomsSrc, /update\(\{\s*topic:/);

    const meta = getRoomActiveGameMeta({ active_games: ['spin'] });
    assert.equal(meta?.key, 'spin');

    assert.match(liveSrc, /spinMinimized/);
    assert.match(liveSrc, /SpinWheelIcon/);
    assert.match(liveSrc, /inlineStage/);
  });

  test('GamesArcadePage renders Coin-Only Public & Friends Modes, Quick Random Join (100-500), Honor Podium + Rewards & Global Leaderboard', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      GamesArcadePage,
      supabase,
    } = bundle;

    const arcadeSrc = readRepoFile('src/pages/GamesArcadePage.jsx');
    assert.doesNotMatch(arcadeSrc, /daily_free|free_spin|freeBonus/i, 'Must NOT include daily free spin wheel');
    assert.match(arcadeSrc, /const ENTRY_OPTIONS = \[100, 200, 500, 1000, 5000, 10000\]/);
    assert.match(arcadeSrc, /<DisplayLocation locationKey="games\.arcade\.banner"/);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const rpcCalls = [];
    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        return {
          data: {
            public_sessions: [
              {
                id: 'pub-1',
                mode: 'public',
                status: 'waiting',
                entry_cost: 200,
                max_players: 4,
                player_count: 1,
                platform_fee_percent: 10,
                creator_name: 'Nora',
                players: [{ user_id: 'u-2', seat_number: 1, name: 'Nora' }],
              },
            ],
            friends_sessions: [],
            my_invites: [],
            focused_session: null,
          },
          error: null,
        };
      }
      if (fn === 'get_games_arcade_leaderboard') {
        return {
          data: [
            {
              rank: 1,
              user_id: 'u-2',
              profile_id: 1001,
              name: 'Nora',
              wins_count: 5,
              rounds_played: 8,
              coins_won: 3600,
              arcade_points: 860,
            },
          ],
          error: null,
        };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return {
          data: {
            settings: {
              banner_title_en: 'Weekly Spin Champions',
              rank_rewards: [
                {
                  rank: 1,
                  badge_item_code: 'famo-golden-crest-v1',
                  badge_name_en: 'Golden Crest',
                  badge_days: 7,
                  gift_id: 106,
                  gift_name_en: 'Royal Bouquet',
                  gift_qty: 3,
                },
              ],
            },
            honor_podium: [
              {
                rank: 1,
                user_id: 'u-2',
                profile_id: 1001,
                name: 'Nora',
                wins_count: 5,
                coins_won: 3600,
                arcade_points: 860,
              },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      if (fn === 'quick_join_arcade_spin') {
        return { data: { success: true, joined_existing: true, session_id: 'pub-1' }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: { coins: 2500 }, error: null }),
      single: async () => ({ data: { coins: 2500 }, error: null }),
      then: (cb) => cb({ data: [], error: null }),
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
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games?quickMin=100&quickMax=500'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      assert.ok(host.textContent.includes('Famo Games Arcade'));
      assert.ok(host.textContent.includes('Golden Crest'));
      assert.ok(host.textContent.includes('Royal Bouquet'));
      assert.ok(host.querySelector('[data-testid="arcade-honor-podium"]'));
      assert.ok(host.querySelector('[data-testid="arcade-leaderboard"]'));
      assert.ok(host.querySelector('[data-testid="arcade-quick-join-btn"]'));

      await act(async () => {
        host.querySelector('[data-testid="arcade-quick-join-btn"]').click();
      });
      const quickCall = rpcCalls.find((c) => c.fn === 'quick_join_arcade_spin');
      assert.ok(quickCall, 'Clicking Quick Random Join must call quick_join_arcade_spin RPC');
      assert.deepEqual(quickCall.params, { p_min_cost: 100, p_max_cost: 500 });

      const friendsTab = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes('Friends Mode'));
      assert.ok(friendsTab);
      await act(async () => {
        friendsTab.click();
      });
      assert.ok(host.textContent.includes('Join by Invite Code'));
    } finally {
      globalThis.__PHASE10_TEST_AUTH__ = prevTestAuth;
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('HomeGamesShelf renders open rounds, quick match 100-500, friends link, and leaderboard names/coins correctly', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      HomeGamesShelf,
      ManagedHomeShowcase,
    } = bundle;
    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(HomeGamesShelf, {
            seed: 0,
            items: [
              { kind: 'round', id: 's-99', entry_cost: 500, max_players: 4, player_count: 2, creator_name: 'Nadia' },
              { kind: 'quick_join', min_cost: 100, max_cost: 500 },
              { kind: 'friends' },
              { kind: 'leader', rank: 1, user_id: 'u-1', name: 'Sami', coins_won: 4500 },
            ],
          })
        )
      )
    );

    assert.match(html, /data-testid="home-games-shelf"/);
    assert.match(html, /\/games\?spin=s-99/);
    assert.match(html, /\/games\?quickMin=100&amp;quickMax=500/);
    assert.match(html, /\/games\?mode=friends/);
    assert.match(html, /Sami/);
    assert.match(html, /4[,\s\u00a0.]?500/);

    const showcaseSrc = readRepoFile('src/components/home/ManagedHomeShowcase.jsx');
    assert.match(showcaseSrc, /item\.key === 'games'.*'\/games'/s);
    assert.ok(ManagedHomeShowcase);
    dom.restore();
  });

  test('AdminGamesPage saves honor settings and distributes rewards cleanly, and App/AdminLayout/NotificationBell wire routes', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      AdminGamesPage,
      supabase,
    } = bundle;

    const appSrc = readRepoFile('src/App.jsx');
    const adminLayoutSrc = readRepoFile('src/pages/admin/AdminLayout.jsx');
    const notifSrc = readRepoFile('src/components/NotificationBell.jsx');

    assert.match(appSrc, /path="\/games"/);
    assert.match(appSrc, /path="games"/);
    assert.match(appSrc, /path="competitions" element=\{<AdminCompetitions/);
    assert.match(adminLayoutSrc, /id:\s*'games'[\s\S]*?permission:\s*'can_manage_rewards'/);
    assert.match(notifSrc, /entity_type\s*===\s*'arcade_spin'[\s\S]*?\/games\?spin=/);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const rpcCalls = [];
    const origRpc = supabase.rpc;
    const origFrom = supabase.from;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_arcade_honor_and_rewards') {
        return {
          data: {
            settings: {
              banner_title_ar: 'شرف الألعاب',
              banner_title_en: 'Games Honor',
              rank_rewards: [
                { rank: 1, badge_item_code: 'famo-golden-crest-v1', badge_days: 7, gift_id: 106, gift_qty: 3 },
              ],
            },
            honor_podium: [
              { rank: 1, user_id: 'u-1', profile_id: 500, name: 'Winner One', wins_count: 4, coins_won: 2000, arcade_points: 600 },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_games_arcade_leaderboard') {
        return { data: [], error: null };
      }
      if (fn === 'admin_save_arcade_reward_settings') {
        return { data: { success: true }, error: null };
      }
      if (fn === 'admin_distribute_arcade_weekly_rewards') {
        return { data: { success: true, winners: [{ rank: 1 }] }, error: null };
      }
      return { data: null, error: null };
    };

    const makeTableBuilder = (tableName) => {
      const b = {
        select() { return b; },
        eq() { return b; },
        order() { return b; },
        limit() { return b; },
        then(cb) {
          if (tableName === 'store_catalog_items') {
            return cb({ data: [{ item_code: 'famo-golden-crest-v1', name_en: 'Golden Crest', name_ar: 'تاج' }], error: null });
          }
          if (tableName === 'gift_catalog') {
            return cb({ data: [{ id: 106, code: 'FAMO_ROYAL_BOUQUET', name_en: 'Royal Bouquet', cost: 500 }], error: null });
          }
          return cb({ data: [], error: null });
        },
      };
      return b;
    };
    supabase.from = makeTableBuilder;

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
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(AdminGamesPage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });

      assert.ok(host.querySelector('[data-testid="admin-games-page"]'));
      await act(async () => {
        host.querySelector('[data-testid="admin-save-arcade-rewards"]').click();
      });
      assert.ok(rpcCalls.some((c) => c.fn === 'admin_save_arcade_reward_settings'));

      await act(async () => {
        host.querySelector('[data-testid="admin-distribute-arcade-rewards"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="admin-confirm-distribute-rewards"]').click();
      });
      assert.ok(rpcCalls.some((c) => c.fn === 'admin_distribute_arcade_weekly_rewards'));
      assert.equal(dom.dialogCalls.confirm.length, 0);
    } finally {
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      await act(async () => {
        root.unmount();
      });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });
});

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
    export { default as SpinWheelCanvas, useSpinAudio } from './src/components/games/SpinWheelCanvas.jsx';
    export { default as ArcadeLeaderboardPanel } from './src/components/games/ArcadeLeaderboardPanel.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as SpinGame } from './src/components/room/SpinGame.jsx';
    export { default as RoomSeats } from './src/components/room/RoomSeats.jsx';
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

    const requiredPhase101Keys = [
      'phase10.arcade.tabPublic',
      'phase10.arcade.tabFriends',
      'phase10.arcade.tabCreate',
      'phase10.arcade.tabQuick',
      'phase10.arcade.tabLeaderboard',
      'phase10.arcade.backToModes',
      'phase10.arcade.rewardsIconHint',
      'phase10.arcade.chooseModePrompt',
      'phase10.arcade.roundTypeLabel',
      'phase10.spin.backToWheel',
    ];
    for (const k of requiredPhase101Keys) {
      assert.ok(enLeaves.get(k), `Missing EN key ${k}`);
      assert.ok(arLeaves.get(k), `Missing AR key ${k}`);
    }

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
      const iconSrc = readRepoFile('src/components/games/SpinWheelIcon.jsx');
      const canvasSrc = readRepoFile('src/components/games/SpinWheelCanvas.jsx');
      assert.doesNotMatch(iconSrc, /blur-md/, 'SpinWheelIcon must not render GPU-heavy blur-md glow');
      assert.doesNotMatch(canvasSrc, /shadowBlur/, 'SpinWheelCanvas must not use shadowBlur on mobile GPUs');
      assert.match(canvasSrc, /const EMPTY_PLAYERS = \[\]/, 'SpinWheelCanvas must hoist default EMPTY_PLAYERS');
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

      // Direct SpinWheelIcon render with crisp ring-2 (no blur-md)
      await act(async () => {
        root.render(React.createElement(SpinWheelIcon, { size: 42, live: true }));
      });
      const liveIcon = host.querySelector('[data-testid="spin-wheel-icon"]');
      assert.ok(liveIcon);
      const ringSpan = liveIcon.querySelector('span');
      assert.ok(ringSpan && ringSpan.className.includes('ring-2') && !ringSpan.className.includes('blur-md'));
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('SpinGame opens via single get_room_spin_snapshot RPC, uses sheer non-blur styling, embeds room Leaderboard + Honor Podium, minimizes cleanly, and closes/cancels without window.confirm', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, i18next, initReactI18next, SpinGame, supabase } = bundle;
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'ar',
      resources: { ar: { translation: arJson } },
    });

    const spinSrc = readRepoFile('src/components/room/SpinGame.jsx');
    assert.match(spinSrc, /bg-slate-950\/60 border border-amber-400\/45/, 'SpinGame inline stage must use RaceGame-aligned bg-slate-950/60 shell');
    assert.doesNotMatch(spinSrc, /bg-slate-950\/45/, 'SpinGame inline stage must NOT use translucent bg-slate-950/45 SaveLayer blend pass');
    assert.doesNotMatch(spinSrc, /100vh/, 'SpinGame inline stage must NOT use 100vh lvh sizing');
    assert.match(spinSrc, /renderer=\{inlineStage \? 'svg' : 'canvas'\}/, 'SpinGame inline stage must use SVG renderer');
    assert.doesNotMatch(spinSrc, /backdrop-blur/, 'SpinGame must not use GPU-stalling backdrop-blur');
    assert.doesNotMatch(spinSrc, /blur-3xl/, 'SpinGame must not render blur-3xl orb');

    const rpcCalls = [];
    const channelSubscribeTopics = [];
    const origRpc = supabase.rpc;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;
    const origGetChannels = supabase.getChannels;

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
              banner_title_ar: 'أبطال عجلة الحظ',
              banner_title_en: 'Weekly Spin Champions',
              rank_rewards: [
                {
                  rank: 1,
                  badge_item_code: 'famo-golden-crest-v1',
                  badge_name_ar: 'التاج الذهبي',
                  badge_name_en: 'Golden Crest',
                  badge_days: 7,
                  gift_id: 106,
                  gift_name_ar: 'باقة ملكية',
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
      return { data: null, error: null };
    };
    supabase.getChannels = () => [];
    supabase.channel = (topic) => ({
      subTopic: topic,
      topic: `realtime:${topic}`,
      on() {
        return this;
      },
      subscribe() {
        channelSubscribeTopics.push(topic);
        return this;
      },
      unsubscribe() {
        return Promise.resolve('ok');
      },
    });
    supabase.removeChannel = () => Promise.resolve('ok');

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
        await new Promise((r) => setTimeout(r, 25));
      });

      assert.equal(
        rpcCalls.filter((c) => c.fn === 'get_room_spin_snapshot').length,
        1,
        'Must use fast single-RPC snapshot without looping when default props are omitted'
      );
      assert.equal(
        channelSubscribeTopics.filter((t) => t === 'spin_room-1').length,
        1,
        'Must subscribe to spin room channel once without looping'
      );
      const inlineStage = host.querySelector('[data-testid="spin-game-stage"]');
      assert.ok(
        inlineStage && inlineStage.className.includes('fixed') && inlineStage.className.includes('z-[75]') && !inlineStage.className.includes('inset-0'),
        'Must anchor compact inline stage directly at fixed z-[75] without fullscreen inset-0'
      );
      assert.ok(
        inlineStage &&
          inlineStage.className.includes('bottom-[4.75rem]') &&
          inlineStage.className.includes('rounded-3xl') &&
          inlineStage.className.includes('bg-slate-950/60') &&
          !inlineStage.className.includes('bg-slate-950/45'),
        'Must render RaceGame-aligned bottom-[4.75rem] rounded-3xl bg-slate-950/60 inline stage'
      );
      assert.equal(inlineStage.className.includes('overflow-hidden'), false, 'Inline stage fixed root must NOT use overflow-hidden');
      assert.ok(!inlineStage.className.includes('backdrop-blur'), 'Inline stage must not apply backdrop-blur');
      assert.ok(host.querySelector('[data-testid="spin-wheel-svg"]'), 'Live setup wheel pure SVG must appear directly on initial setup stage');
      assert.equal(host.querySelector('canvas'), null, 'In-room inlineSpinGame must not mount a canvas element');

      // All 6 Entry Cost options render cleanly
      const allCosts = [100, 200, 500, 1000, 5000, 10000];
      for (const cost of allCosts) {
        const btn = host.querySelectorAll('button').find((b) => b.textContent.trim() === cost.toLocaleString());
        assert.ok(btn, `Entry cost option ${cost} must render in SpinGame setup`);
      }

      // Open in-room Leaderboard + Honor Podium inside SpinGame (without Router)
      const roomLbBtn = host.querySelector('[data-testid="spin-room-leaderboard-btn"]');
      assert.ok(roomLbBtn, 'Header leaderboard trigger must render inside SpinGame');
      await act(async () => {
        roomLbBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
      const roomLb = host.querySelector('[data-testid="arcade-leaderboard"]');
      assert.ok(roomLb, 'Clicking spin-room-leaderboard-btn must open arcade-leaderboard inside room panel');
      assert.equal(roomLb.querySelectorAll('a').length, 0, 'Compact room leaderboard must not render Router <Link> elements');
      assert.equal(host.querySelector('[data-testid="arcade-honor-podium"]'), null, 'Honor podium must remain collapsed until icon clicked');

      const honorTrigger = roomLb.querySelector('[data-testid="honor-rewards-trigger"]');
      assert.ok(honorTrigger, 'Honor rewards trigger icon must render on room leaderboard banner');
      await act(async () => {
        honorTrigger.click();
      });
      const roomHonor = host.querySelector('[data-testid="arcade-honor-podium"]');
      assert.ok(roomHonor, 'Clicking honor-rewards-trigger must open arcade-honor-podium inside room panel');
      assert.ok(roomHonor.textContent.includes('التاج الذهبي'));
      assert.ok(roomHonor.textContent.includes('باقة ملكية'));

      const backToWheelBtn = roomLb
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(arJson.phase10.spin.backToWheel));
      assert.ok(backToWheelBtn);
      await act(async () => {
        backToWheelBtn.click();
      });
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null);
      assert.ok(host.querySelector('[data-testid="spin-game-setup-stage"]'));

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

      // Select 500 entry cost, create session, then test inline 2-step cancel without window.confirm
      const cost500Btn = host.querySelectorAll('button').find((b) => b.textContent.trim() === (500).toLocaleString());
      assert.ok(cost500Btn);
      await act(async () => {
        cost500Btn.click();
      });

      const createBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(arJson.s2.spinGame.createSpinGame));
      assert.ok(createBtn);
      await act(async () => {
        createBtn.click();
      });
      const createCall = rpcCalls.find((c) => c.fn === 'create_spin_session');
      assert.equal(createCall?.params?.p_entry_cost, 500);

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
      assert.equal(
        channelSubscribeTopics.filter((t) => t === 'spin_room-2').length,
        1,
        'SpinGame must subscribe to spin_room-2 once without looping'
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      supabase.getChannels = origGetChannels;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('SpinGame staffPractice={true} renders all 6 Entry Cost options with interactive pot, preserves p_entry_cost=0, and cleans stale channels before subscribing', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, i18next, initReactI18next, SpinGame, supabase } = bundle;
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'ar',
      resources: { ar: { translation: arJson } },
    });

    const events = [];
    const rpcCalls = [];
    const origRpc = supabase.rpc;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;
    const origGetChannels = supabase.getChannels;

    const staleChannel = {
      subTopic: 'staff_practice_spin_room-p',
      topic: 'realtime:staff_practice_spin_room-p',
    };
    let staleActive = true;

    supabase.getChannels = () => (staleActive ? [staleChannel] : []);
    supabase.removeChannel = async (ch) => {
      events.push(`remove:${ch?.subTopic || ch?.topic}`);
      if (ch === staleChannel) staleActive = false;
      return 'ok';
    };
    supabase.channel = (topic) => ({
      subTopic: topic,
      topic: `realtime:${topic}`,
      on() {
        return this;
      },
      subscribe() {
        events.push(`subscribe:${topic}`);
        return this;
      },
      unsubscribe() {
        return Promise.resolve('ok');
      },
    });
    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_room_spin_snapshot') {
        return { data: { session: null, players: [] }, error: null };
      }
      if (fn === 'create_spin_session') {
        return {
          data: {
            id: 'practice-spin-1',
            room_id: params.p_room_id,
            max_players: params.p_max_players,
            entry_cost: params.p_entry_cost,
            status: 'waiting',
            is_staff_practice: true,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              onClose: () => {},
              roomId: 'room-p',
              user: { id: 'staff-1', name: 'Staff' },
              canModerate: true,
              staffPractice: true,
              userCoins: 1000,
              inlineStage: true,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });

      const removeIdx = events.indexOf('remove:staff_practice_spin_room-p');
      const subIdx = events.indexOf('subscribe:staff_practice_spin_room-p');
      assert.ok(removeIdx !== -1 && subIdx !== -1 && removeIdx < subIdx, 'Must remove stale channel before subscribing');

      const allCosts = [100, 200, 500, 1000, 5000, 10000];
      for (const cost of allCosts) {
        const btn = host.querySelectorAll('button').find((b) => b.textContent.trim() === cost.toLocaleString());
        assert.ok(btn, `Staff practice mode must still display entry cost ${cost}`);
      }

      const btn5000 = host.querySelectorAll('button').find((b) => b.textContent.trim() === (5000).toLocaleString());
      await act(async () => {
        btn5000.click();
      });
      assert.ok(host.textContent.includes((18000).toLocaleString()), 'Selecting 5,000 must update setup preview pot to 18,000');

      const createBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(arJson.s2.spinGame.createSpinGame));
      await act(async () => {
        createBtn.click();
      });
      const createCall = rpcCalls.find((c) => c.fn === 'create_spin_session');
      assert.equal(createCall?.params?.p_entry_cost, 0, 'Staff practice create_spin_session must enforce p_entry_cost: 0');
    } finally {
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      supabase.getChannels = origGetChannels;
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

  test('GamesArcadePage uses compact top bar, 5-mode hub hiding siblings on focus, all 6 Entry Cost options even with staffPractice, and dedicated Leaderboard + Honor Podium icon', async () => {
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
      ArcadeLeaderboardPanel,
      supabase,
    } = bundle;
    assert.equal(typeof ArcadeLeaderboardPanel, 'function');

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
      if (fn === 'staff_game_practice_mode') {
        return { data: true, error: null };
      }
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
      // 1. Default /games hub view (with staffPractice active)
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const header = host.querySelector('header');
      assert.ok(header && header.textContent.includes('Famo Games Arcade'));
      assert.ok(header.querySelector('[data-testid="arcade-header-leaderboard-btn"]'));

      // Level-1 General Hub shows bespoke Game Cover Cards with ZERO exposed mode buttons
      const spinCard = host.querySelector('[data-testid="arcade-game-card-spin"]');
      const raceCard = host.querySelector('[data-testid="arcade-game-card-race"]');
      assert.ok(spinCard && raceCard, 'General /games hub must render Spin and Race cover cards');
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null, 'Mode buttons must NOT appear on outer hub cards');
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null, 'Leaderboard must NOT render on hub');
      assert.equal(host.querySelector('[data-testid="arcade-honor-podium"]'), null, 'Honor podium must NOT render on hub');

      // Enter Spin themed game hub -> reveals 5 mode buttons + identity background & back-to-games
      await act(async () => {
        spinCard.click();
      });
      const spinThemedStage = host.querySelector('[data-testid="arcade-game-themed-stage"]');
      assert.ok(spinThemedStage && spinThemedStage.getAttribute('data-game') === 'spin', 'Spin themed stage must render after opening Spin card');
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-spin"]'), 'Spin identity backdrop must render inside game');
      assert.ok(host.querySelector('[data-testid="arcade-back-to-games"]'), 'Back to All Games button must render inside game hub');

      const modeHub = host.querySelector('[data-testid="arcade-mode-hub"]');
      assert.ok(modeHub, 'arcade-mode-hub must render inside Spin game hub');
      const modeIds = [
        'arcade-mode-public',
        'arcade-mode-friends',
        'arcade-open-create-btn',
        'arcade-open-quick-btn',
        'arcade-open-leaderboard-btn',
      ];
      for (const tid of modeIds) {
        assert.ok(modeHub.querySelector(`[data-testid="${tid}"]`), `Hub must contain ${tid}`);
      }

      // 2. Public mode hides hub, shows back bar, keeps leaderboard hidden
      await act(async () => {
        host.querySelector('[data-testid="arcade-mode-public"]').click();
      });
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-back-to-modes"]'));
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null, 'Leaderboard must NOT render under public tab');

      // 3. Back -> Friends mode hides hub, shows Join by Invite Code, keeps leaderboard hidden
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      assert.ok(host.querySelector('[data-testid="arcade-mode-hub"]'));
      await act(async () => {
        host.querySelector('[data-testid="arcade-mode-friends"]').click();
      });
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-back-to-modes"]'));
      assert.ok(host.textContent.includes('Join by Invite Code'));
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null, 'Leaderboard must NOT render under friends tab');

      // 4. Back -> Create view renders all 6 Entry Cost options (100..10,000) even when staffPractice is active
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="arcade-open-create-btn"]').click();
      });
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-back-to-modes"]'));
      const createView = host.querySelector('[data-testid="arcade-create-view"]');
      assert.ok(createView);
      const entryCosts = [100, 200, 500, 1000, 5000, 10000];
      for (const cost of entryCosts) {
        const btn = createView.querySelectorAll('button').find((b) => b.textContent.includes(cost.toLocaleString()));
        assert.ok(btn, `Create view must display Entry Cost ${cost} even when staffPractice is active`);
      }
      const btn10k = createView.querySelectorAll('button').find((b) => b.textContent.includes((10000).toLocaleString()));
      await act(async () => {
        btn10k.click();
      });
      assert.ok(createView.textContent.includes((36000).toLocaleString()), 'Preview pot must update interactively to 36,000');

      // 5. Back -> Quick Random Join executes RPC & transitions to public
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="arcade-open-quick-btn"]').click();
      });
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-quick-join-btn"]'));
      await act(async () => {
        host.querySelector('[data-testid="arcade-quick-join-btn"]').click();
      });
      const quickCall = rpcCalls.find((c) => c.fn === 'quick_join_arcade_spin');
      assert.ok(quickCall, 'Clicking Quick Random Join must call quick_join_arcade_spin RPC');
      assert.deepEqual(quickCall.params, { p_min_cost: 100, p_max_cost: 500 });
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null);

      // 6. Back -> Leaderboard view + Honor Rewards trigger icon reveals Golden Crest & Royal Bouquet
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="arcade-open-leaderboard-btn"]').click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-back-to-modes"]'));
      const lbPanel = host.querySelector('[data-testid="arcade-leaderboard"]');
      assert.ok(lbPanel, 'Leaderboard tab must render arcade-leaderboard');
      assert.ok(lbPanel.querySelectorAll('a').length >= 1, 'Standalone /games leaderboard links player profiles');
      assert.equal(host.querySelector('[data-testid="arcade-honor-podium"]'), null, 'Honor podium stays hidden until icon clicked');

      await act(async () => {
        lbPanel.querySelector('[data-testid="honor-rewards-trigger"]').click();
      });
      const honorPodium = host.querySelector('[data-testid="arcade-honor-podium"]');
      assert.ok(honorPodium, 'Clicking honor-rewards-trigger must reveal arcade-honor-podium');
      assert.ok(honorPodium.textContent.includes('Golden Crest'));
      assert.ok(honorPodium.textContent.includes('Royal Bouquet'));

      // 7. Deep-link /games?quickMin=100&quickMax=500 opens directly in quick view
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'quick-deeplink', initialEntries: ['/games?quickMin=100&quickMax=500'] },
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
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
      assert.ok(host.querySelector('[data-testid="arcade-back-to-modes"]'));
      assert.ok(host.querySelector('[data-testid="arcade-quick-join-btn"]'));
      assert.equal(host.querySelector('[data-testid="arcade-leaderboard"]'), null);

      // 8. Clicking arcade-back-to-modes returns to Spin game hub, and arcade-back-to-games returns to general hub
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      assert.ok(host.querySelector('[data-testid="arcade-mode-hub"]'), 'Back to modes returns to Spin game hub');
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-games"]').click();
      });
      assert.ok(host.querySelector('[data-testid="arcade-games-grid"]'), 'Back to games returns to general cover cards hub');
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null);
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
    assert.match(notifSrc, /entity_type\s*===\s*'arcade_spin'[\s\S]*?\/games\?mode=friends&code=[\s\S]*?\/games\?spin=/);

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

  test('Phase 10.2 regression — In-room SpinGame create auto-joins Seat #1 with non-zero target pot, z-[75], and pauses RoomChat welcome anim', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SpinGame,
      supabase,
    } = bundle;

    const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
    const roomChatSrc = readRepoFile('src/components/room/RoomChat.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    assert.match(spinGameSrc, /snapshotReqSeqRef/);
    assert.match(spinGameSrc, /creatingRef/);
    assert.match(spinGameSrc, /animatedSpinSessionIdRef/);
    assert.match(spinGameSrc, /z-\[75\]/);
    assert.match(roomChatSrc, /pauseWelcomeAnim\s*=\s*false/);
    assert.match(liveRoomSrc, /pauseWelcomeAnim=\{spinStageExpanded\}/);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const rpcCalls = [];
    let createdSession = null;
    let joinedPlayers = [];
    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'staff_game_practice_mode') {
        return { data: false, error: null };
      }
      if (fn === 'get_room_spin_snapshot') {
        return {
          data: {
            session: createdSession,
            players: joinedPlayers,
            winner: null,
            recent_winners: [],
            staff_practice: false,
          },
          error: null,
        };
      }
      if (fn === 'create_spin_session') {
        createdSession = {
          id: 'room-sess-1',
          room_id: 'room-10',
          creator_id: 'mod-1',
          entry_cost: params.p_entry_cost,
          max_players: params.p_max_players,
          platform_fee_percent: 10,
          net_prize: Math.floor(params.p_entry_cost * params.p_max_players * 0.9),
          status: 'waiting',
          is_staff_practice: false,
        };
        return { data: createdSession, error: null };
      }
      if (fn === 'join_spin_session') {
        joinedPlayers = [
          {
            id: 'rp-1',
            session_id: 'room-sess-1',
            user_id: 'mod-1',
            seat_number: 1,
            name: 'Host',
            avatar_url: null,
          },
        ];
        return { data: { success: true, seat_number: 1 }, error: null };
      }
      if (fn === 'get_spin_leaderboard_summary' || fn === 'get_games_arcade_leaderboard') {
        return { data: [], error: null };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = (table) => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({
        data: table === 'room_spin_sessions' ? createdSession : { coins: 5000 },
        error: null,
      }),
      single: async () => ({ data: { coins: 5000 }, error: null }),
      then: (cb) =>
        cb({
          data: table === 'room_spin_players' ? joinedPlayers : [],
          error: null,
        }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe(cb) {
        if (typeof cb === 'function') cb('SUBSCRIBED');
        return this;
      },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => {};

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              onClose: () => {},
              roomId: 'room-10',
              user: { id: 'mod-1', name: 'Host' },
              canModerate: true,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });

      const stage = host.querySelector('[data-testid="spin-game-stage"]');
      assert.ok(stage && stage.className.includes('z-[75]'), 'Inline SpinGame stage must use z-[75]');
      assert.ok(
        stage &&
          stage.className.includes('bottom-[4.75rem]') &&
          stage.className.includes('rounded-3xl') &&
          stage.className.includes('bg-slate-950/60') &&
          !stage.className.includes('bg-slate-950/45') &&
          !stage.className.includes('backdrop-blur') &&
          !stage.className.includes('overflow-hidden')
      );

      const setupStage = host.querySelector('[data-testid="spin-game-setup-stage"]');
      assert.ok(setupStage);
      const createBtn = setupStage
        .querySelectorAll('button')
        .find((b) => b.className.includes('w-full') || b.className.includes('from-amber'));
      assert.ok(createBtn, 'Create round button must render in setup stage');

      await act(async () => {
        createBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(rpcCalls.some((c) => c.fn === 'create_spin_session'), 'Must invoke create_spin_session');
      assert.ok(rpcCalls.some((c) => c.fn === 'join_spin_session'), 'Creator must auto-join Seat #1 on create');
      assert.equal(host.querySelector('[data-testid="spin-game-setup-stage"]'), null, 'Must leave setup stage after create');
      assert.ok(host.textContent.includes('Host'), 'Creator name must appear in waiting Seat #1');
      assert.ok(host.textContent.includes('1 / 4'), 'Seat count 1 / 4 must reflect creator Seat #1 auto-join');
      assert.ok(host.textContent.includes('90'), 'Non-zero prize pot (90 after 10% fee for Seat #1) must render while waiting');
    } finally {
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

  test('Phase 10.2 regression — Quick Match no-match shows alert without creating a new round', async () => {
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
    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        return {
          data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null },
          error: null,
        };
      }
      if (fn === 'quick_join_arcade_spin') {
        return {
          data: { success: false, matched: 'none', error: 'no_matching_public_round' },
          error: null,
        };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 2000 }, error: null }),
      single: async () => ({ data: { coins: 2000 }, error: null }),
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
      user: { id: 'u-quick', name: 'QuickTester' },
      session: { user: { id: 'u-quick' } },
      loading: false,
      isHydrating: false,
    };

    try {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games'] },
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

      await act(async () => {
        host.querySelector('[data-testid="arcade-game-card-spin"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="arcade-open-quick-btn"]').click();
      });
      await act(async () => {
        host.querySelector('[data-testid="arcade-quick-join-btn"]').click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      assert.ok(rpcCalls.some((c) => c.fn === 'quick_join_arcade_spin'));
      assert.equal(
        rpcCalls.filter((c) => c.fn === 'create_arcade_spin_session').length,
        0,
        'Quick Match must NEVER create a new round when no public match exists'
      );
      const alertBox = host.querySelector('[role="alert"]');
      assert.ok(alertBox, 'Alert must render when no public round matches');
      assert.ok(alertBox.textContent.includes(enJson.phase10.arcade.noMatchingPublicRound));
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

  test('Phase 10.2 regression — Public Hub shows open rounds, hides manual Spin in Public mode, and auto-starts immediately when full', async () => {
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
    let lobbyState = {
      public_sessions: [
        {
          id: 'pub-open-2',
          mode: 'public',
          status: 'waiting',
          entry_cost: 200,
          max_players: 2,
          player_count: 1,
          platform_fee_percent: 10,
          creator_id: 'u-host',
          creator_name: 'Nora',
          players: [{ user_id: 'u-host', seat_number: 1, name: 'Nora' }],
        },
        {
          id: 'pub-owned-4',
          mode: 'public',
          status: 'waiting',
          entry_cost: 500,
          max_players: 4,
          player_count: 2,
          platform_fee_percent: 10,
          creator_id: 'u-player',
          creator_name: 'SelfHost',
          players: [
            { user_id: 'u-player', seat_number: 1, name: 'SelfHost' },
            { user_id: 'u-2', seat_number: 2, name: 'Omar' },
          ],
        },
      ],
      friends_sessions: [],
      my_invites: [],
      focused_session: null,
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        return { data: lobbyState, error: null };
      }
      if (fn === 'join_arcade_spin_session') {
        const countdownSess = {
          id: 'pub-open-2',
          mode: 'public',
          status: 'waiting',
          auto_start_at: new Date(Date.now() + 3000).toISOString(),
          entry_cost: 200,
          max_players: 2,
          player_count: 2,
          platform_fee_percent: 10,
          creator_id: 'u-host',
          creator_name: 'Nora',
          players: [
            { user_id: 'u-host', seat_number: 1, name: 'Nora' },
            { user_id: 'u-player', seat_number: 2, name: 'SelfHost' },
          ],
        };
        lobbyState = { ...lobbyState, public_sessions: [countdownSess] };
        return { data: { success: true, session: countdownSess }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 3000 }, error: null }),
      single: async () => ({ data: { coins: 3000 }, error: null }),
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
      user: { id: 'u-player', name: 'SelfHost' },
      session: { user: { id: 'u-player' } },
      loading: false,
      isHydrating: false,
    };

    try {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(host.querySelector('[data-testid="arcade-game-card-spin"]'));
      await act(async () => {
        host.querySelector('[data-testid="arcade-game-card-spin"]').click();
      });

      const hubOpenStrip = host.querySelector('[data-testid="arcade-hub-public-rounds"]');
      assert.ok(hubOpenStrip, 'Spin game hub must render arcade-hub-public-rounds when open public rounds exist');
      assert.ok(hubOpenStrip.textContent.includes('Nora'));
      const publicTile = host.querySelector('[data-testid="arcade-mode-public"]');
      assert.ok(publicTile.textContent.includes('2'), 'Public tile badge must show open waiting rounds count');

      // Enter Public mode and verify manual Spin button is hidden for creator even with >=2 waiting players
      await act(async () => {
        publicTile.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
      const autoStartNote = host.querySelector('[data-testid="arcade-public-autostart-note"]');
      assert.ok(autoStartNote, 'Public mode active stage must display autoStartWhenFull note');
      const spinActionBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.trim() === enJson.s2.spinGame.spinAction);
      assert.equal(spinActionBtn, undefined, 'Manual Spin button must be hidden in Public mode');

      // Back to Hub and click Join on 2-player public round -> transitions immediately to spinning
      await act(async () => {
        host.querySelector('[data-testid="arcade-back-to-modes"]').click();
      });
      const hubStripAgain = host.querySelector('[data-testid="arcade-hub-public-rounds"]');
      const joinNoraBtn = hubStripAgain
        .querySelectorAll('button')
        .find((b) => b.textContent.trim() === enJson.s2.roomsLobby.join);
      assert.ok(joinNoraBtn, 'Join button must render on Nora open public round');
      await act(async () => {
        joinNoraBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(rpcCalls.some((c) => c.fn === 'join_arcade_spin_session' && c.params.p_session_id === 'pub-open-2'));
      assert.equal(host.querySelector('[data-testid="arcade-mode-hub"]'), null, 'Joining from hub transitions to public view');
      assert.ok(host.querySelector('[data-testid="arcade-prespin-countdown"]'), 'Full public table must show 4s pre-spin countdown before spinning');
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

  test('Phase 10.2 regression — Friends mode code-only join & invite modal search + error retry', async () => {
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
    let inviteAttempts = 0;
    const friendRound = {
      id: 'fr-sess-1',
      mode: 'friends',
      status: 'waiting',
      invite_code: 'ZX9012',
      entry_cost: 200,
      max_players: 4,
      player_count: 1,
      platform_fee_percent: 10,
      creator_id: 'u-joe',
      creator_name: 'Joe.',
      players: [{ user_id: 'u-joe', seat_number: 1, name: 'Joe.' }],
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        return {
          data: {
            public_sessions: [],
            friends_sessions: [friendRound],
            my_invites: [],
            focused_session: null,
          },
          error: null,
        };
      }
      if (fn === 'list_invitable_arcade_friends') {
        return {
          data: [{ id: 'u-koka', profile_id: 2002, name: 'Koka', avatar_url: null }],
          error: null,
        };
      }
      if (fn === 'invite_friend_to_arcade_spin') {
        inviteAttempts += 1;
        if (inviteAttempts === 1) {
          return { data: { success: false, error: 'temp_notify_error' }, error: null };
        }
        return { data: { success: true }, error: null };
      }
      if (fn === 'join_arcade_spin_session') {
        return { data: { success: true, session: friendRound }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 4000 }, error: null }),
      single: async () => ({ data: { coins: 4000 }, error: null }),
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
      user: { id: 'u-joe', name: 'Joe.' },
      session: { user: { id: 'u-joe' } },
      loading: false,
      isHydrating: false,
    };

    try {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games?mode=friends&code=ABC123'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 40));
      });

      // 1. Code-only submit from URL ?code=ABC123 prefilled input calls p_session_id: null
      const codeForm = host.querySelector('form');
      assert.ok(codeForm, 'Join-by-code form must render in Friends mode');
      await act(async () => {
        codeForm.dispatchEvent({ type: 'submit', bubbles: true, target: codeForm });
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.ok(
        rpcCalls.some(
          (c) =>
            c.fn === 'join_arcade_spin_session' &&
            c.params.p_session_id === null &&
            c.params.p_invite_code === 'ABC123'
        ),
        'Join by code must call join_arcade_spin_session with p_session_id: null and p_invite_code: ABC123'
      );

      // 2. Open Invite Friends modal -> error first attempt allows retry -> second succeeds
      const inviteOpenBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.phase10.arcade.inviteFriendsBtn));
      assert.ok(inviteOpenBtn, 'Invite Friends button must render for waiting Friends round');
      await act(async () => {
        inviteOpenBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });

      assert.ok(rpcCalls.some((c) => c.fn === 'list_invitable_arcade_friends'));
      const sendBtn1 = host
        .querySelectorAll('button')
        .find((b) => b.textContent.trim() === enJson.phase10.arcade.sendInviteBtn);
      assert.ok(sendBtn1, 'Friend invite send button must appear for Koka');

      await act(async () => {
        sendBtn1.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      const retryBtn = host
        .querySelectorAll('button')
        .find((b) => b.textContent.includes(enJson.phase10.arcade.inviteFailed));
      assert.ok(retryBtn, 'Failed invite must show clickable retry error state instead of Sent');

      await act(async () => {
        retryBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.ok(
        host
          .querySelectorAll('button')
          .some((b) => b.textContent.includes(enJson.phase10.arcade.invitedBtn)),
        'Retrying invite must mark friend as Invited'
      );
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

  test('Phase 10.3 regression — Full table arms 4s countdown, auto-triggers spin on expiry, and uses 8s/8.5s quintic deceleration', async () => {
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

    const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
    const arcadeSrc = readRepoFile('src/pages/GamesArcadePage.jsx');
    assert.match(spinGameSrc, /duration = 8000/);
    assert.match(spinGameSrc, /Math\.pow\(1 - progress,\s*5\)/);
    assert.match(arcadeSrc, /const duration = 8500/);
    assert.match(arcadeSrc, /Math\.pow\(1 - progress,\s*5\)/);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const rpcCalls = [];
    let countdownEndIso = null;
    const baseFullWaitingSession = {
      id: 'pub-cd-1',
      mode: 'public',
      status: 'waiting',
      entry_cost: 200,
      max_players: 2,
      player_count: 2,
      platform_fee_percent: 10,
      creator_id: 'u-1',
      creator_name: 'Nora',
      players: [
        { user_id: 'u-1', seat_number: 1, name: 'Nora' },
        { user_id: 'u-2', seat_number: 2, name: 'Omar' },
      ],
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        countdownEndIso = countdownEndIso || new Date(Date.now() + 160).toISOString();
        const fullWaitingSession = { ...baseFullWaitingSession, auto_start_at: countdownEndIso };
        return {
          data: {
            public_sessions: [fullWaitingSession],
            friends_sessions: [],
            my_invites: [],
            focused_session: fullWaitingSession,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }
      if (fn === 'trigger_arcade_spin_session') {
        const spinningSess = {
          ...baseFullWaitingSession,
          status: 'spinning',
          auto_start_at: null,
          started_at: new Date().toISOString(),
          target_rotation: 16 * Math.PI,
          winner_seat: 1,
          selected_winner_id: 'u-1',
        };
        return { data: { success: true, session: spinningSess }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 3000 }, error: null }),
      single: async () => ({ data: { coins: 3000 }, error: null }),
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
      user: { id: 'u-1', name: 'Nora' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    try {
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games?spin=pub-cd-1&mode=public'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 40));
      });

      const cdBanner = host.querySelector('[data-testid="arcade-prespin-countdown"]');
      assert.ok(cdBanner, 'Countdown banner must appear immediately when full waiting table has auto_start_at');

      await act(async () => {
        await new Promise((r) => setTimeout(r, 260));
      });

      assert.ok(
        rpcCalls.some((c) => c.fn === 'trigger_arcade_spin_session' && c.params.p_session_id === 'pub-cd-1'),
        'trigger_arcade_spin_session must fire automatically once pre-spin countdown reaches zero'
      );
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

  test('Phase 10.3 regression — Finished arcade round supports Rematch Same Round and Close Result dismissal without leaving /games', async () => {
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
    const finishedSession = {
      id: 'fin-sess-1',
      mode: 'public',
      status: 'finished',
      entry_cost: 200,
      max_players: 2,
      player_count: 2,
      platform_fee_percent: 10,
      winner_id: 'u-2',
      winner_seat: 2,
      winner_coins: 360,
      creator_id: 'u-1',
      creator_name: 'PlayerOne',
      rematch_session: null,
      players: [
        { user_id: 'u-1', seat_number: 1, name: 'PlayerOne' },
        { user_id: 'u-2', seat_number: 2, name: 'WinnerTwo' },
      ],
    };
    const rematchSession = {
      id: 'rematch-sess-2',
      mode: 'public',
      status: 'waiting',
      parent_session_id: 'fin-sess-1',
      entry_cost: 200,
      max_players: 2,
      player_count: 1,
      platform_fee_percent: 10,
      creator_id: 'u-1',
      creator_name: 'PlayerOne',
      players: [{ user_id: 'u-1', seat_number: 1, name: 'PlayerOne' }],
    };
    let activeLobbyList = [finishedSession];

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_arcade_spin_lobby') {
        const focused = activeLobbyList.find((s) => s.id === params?.p_focus_session_id) || activeLobbyList[0];
        return {
          data: {
            public_sessions: activeLobbyList,
            friends_sessions: [],
            my_invites: [],
            focused_session: focused || null,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }
      if (fn === 'request_arcade_spin_rematch') {
        activeLobbyList = [rematchSession, finishedSession];
        return { data: { success: true, created_rematch: true, session: rematchSession }, error: null };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 2800 }, error: null }),
      single: async () => ({ data: { coins: 2800 }, error: null }),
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
      user: { id: 'u-1', name: 'PlayerOne' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    try {
      // 1. Render finished session on /games -> verify Close Result & Rematch controls -> test Close Result
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'fin-close', initialEntries: ['/games?spin=fin-sess-1&mode=public'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(host.querySelector('[data-testid="arcade-close-stage-btn"]'));
      assert.ok(host.querySelector('[data-testid="arcade-new-round-btn"]'));
      const closeResBtn = host.querySelector('[data-testid="arcade-close-result-btn"]');
      const rematchBtn = host.querySelector('[data-testid="arcade-rematch-btn"]');
      assert.ok(closeResBtn && rematchBtn, 'Result card must expose Close Result and Rematch Same Round controls');
      assert.ok(host.textContent.includes('WinnerTwo'));

      await act(async () => {
        closeResBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.equal(
        host.querySelector('[data-testid="arcade-close-result-btn"]'),
        null,
        'Clicking Close Result must dismiss the winner card cleanly while keeping user in /games'
      );

      // 2. Render finished session cleanly -> click Rematch Same Round -> joins linked waiting rematch round (1/2)
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'fin-rematch', initialEntries: ['/games?spin=fin-sess-1&mode=public'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      await act(async () => {
        host.querySelector('[data-testid="arcade-rematch-btn"]').click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(
        rpcCalls.some((c) => c.fn === 'request_arcade_spin_rematch' && c.params.p_session_id === 'fin-sess-1'),
        'Clicking Rematch Same Round must invoke request_arcade_spin_rematch'
      );
      assert.equal(host.querySelector('[data-testid="arcade-rematch-btn"]'), null, 'Rematch advances stage to waiting rematch round');
      assert.ok(host.textContent.includes('1/2'), 'Rematch stage must show Seat #1 occupied and Seat #2 open');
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

  test('Phase 10.3 regression — In-room GPU hardening removes transform/blur/filter triggers and LiveRoomPage isolates visitor game role', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SpinGame,
      supabase,
    } = bundle;

    const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
    const wheelCanvasSrc = readRepoFile('src/components/games/SpinWheelCanvas.jsx');
    const wheelIconSrc = readRepoFile('src/components/games/SpinWheelIcon.jsx');
    const roomChatSrc = readRepoFile('src/components/room/RoomChat.jsx');
    const roomSeatsSrc = readRepoFile('src/components/room/RoomSeats.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');

    assert.match(spinGameSrc, /fixed inset-x-0 bottom-\[4\.75rem\] sm:bottom-auto sm:top-\[84px\][\s\S]*?z-\[75\]/);
    assert.doesNotMatch(spinGameSrc, /fixed inset-0[\s\S]*?h-\[?100dvh/);
    assert.match(spinGameSrc, /renderer=\{inlineStage \? 'svg' : 'canvas'\}/);
    assert.doesNotMatch(wheelIconSrc, /drop-shadow/);
    assert.doesNotMatch(wheelCanvasSrc, /drop-shadow/);
    assert.doesNotMatch(wheelCanvasSrc, /className="rounded-full/);
    assert.match(roomChatSrc, /const pauseGpuEffects = Boolean\(pauseBackdropBlur \|\| pauseWelcomeAnim\)/);
    assert.match(roomChatSrc, /pauseGpuEffects\s*\?\s*'bg-black\/40'/);
    assert.match(roomSeatsSrc, /pauseBackdropBlur\s*=\s*false/);
    assert.match(roomSeatsSrc, /pauseBackdropBlur\s*\?\s*""\s*:\s*"backdrop-blur-sm"/);
    assert.match(liveRoomSrc, /const canManageRoomGames = Boolean\(isOwner \|\| isRoomAdmin \|\| isMod\)/);
    assert.match(liveRoomSrc, /setRoomRole\('guest'\);\s*setMyRoomRole\(null\);/);
    assert.match(liveRoomSrc, /<GamesLobby[\s\S]*?canModerate=\{canManageRoomGames\}/);
    assert.match(liveRoomSrc, /<SpinGame[\s\S]*?canModerate=\{canManageRoomGames\}/);
    assert.match(liveRoomSrc, /<RaceGame[\s\S]*?canModerate=\{canManageRoomGames\}/);
    assert.match(liveRoomSrc, /<LudoGame[\s\S]*?canModerate=\{canManageRoomGames\}/);
    assert.match(liveRoomSrc, /<TriviaGame[\s\S]*?canModerate=\{canManageRoomGames\}/);

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const regularRoomSession = {
      id: 'reg-room-sess-1',
      room_id: 'room-other',
      created_by: 'owner-1',
      entry_cost: 100,
      max_players: 4,
      platform_fee_percent: 10,
      status: 'waiting',
      is_staff_practice: false,
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    let snapshotMode = 'active';
    supabase.rpc = async (fn) => {
      if (fn === 'get_room_spin_snapshot') {
        if (snapshotMode === 'empty') {
          return { data: { session: null, players: [] }, error: null };
        }
        return {
          data: {
            session: regularRoomSession,
            players: [{ id: 'p-own', session_id: 'reg-room-sess-1', user_id: 'owner-1', seat_number: 1, name: 'RoomOwner' }],
          },
          error: null,
        };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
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
      maybeSingle: async () => ({ data: snapshotMode === 'empty' ? null : regularRoomSession, error: null }),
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

    try {
      // 1a. Unified room SpinGame (staffPractice: false as passed by LiveRoomPage) lets visitor Lala join RoomOwner round & never shows setup
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'visitor-unified',
              open: true,
              onClose: () => {},
              roomId: 'room-other',
              user: { id: 'staff-visitor', name: 'Lala' },
              canModerate: false,
              staffPractice: false,
              userCoins: 50000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      assert.equal(host.querySelector('[data-testid="spin-game-setup-stage"]'), null, 'Visitors must never see round creation setup');
      assert.equal(host.querySelector('[data-testid="spin-spectator-note"]'), null, 'Unified room SpinGame must not block visitor join with spectator note');
      assert.ok(host.textContent.includes('RoomOwner'), 'Visitor must see occupied seats of room live round');
      const joinBtn = host.querySelectorAll('button').find((b) => b.textContent.includes('100'));
      assert.ok(joinBtn, 'Visitor must see Join button with entry cost (100)');

      // 1b. Explicit staffPractice: true observing a regular non-practice round still renders spectator note guard
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'visitor-spectator-explicit',
              open: true,
              onClose: () => {},
              roomId: 'room-other',
              user: { id: 'staff-visitor', name: 'Lala' },
              canModerate: false,
              staffPractice: true,
              userCoins: 50000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.ok(host.querySelector('[data-testid="spin-spectator-note"]'), 'Explicit staffPractice=true observing regular round still renders spectator note');

      // 2. Visitor opening SpinGame when room has no active round sees wait-for-host message, never setup screen
      snapshotMode = 'empty';
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'visitor-empty',
              open: true,
              onClose: () => {},
              roomId: 'room-other',
              user: { id: 'staff-visitor', name: 'Lala' },
              canModerate: false,
              staffPractice: false,
              userCoins: 50000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.equal(host.querySelector('[data-testid="spin-game-setup-stage"]'), null, 'Visitor must never see setup controls when idle');
      assert.ok(host.textContent.includes(enJson.s2.spinGame.waitForHost));
    } finally {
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

  test('Phase 10.4 regression — /games mute button persists preference & in-room SVG wheel hydrates initialSession without blur/canvas', async () => {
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
      SpinGame,
      RoomSeats,
      renderToStaticMarkup,
      supabase,
    } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const prevTestAuth = globalThis.__PHASE10_TEST_AUTH__;
    globalThis.__PHASE10_TEST_AUTH__ = {
      user: { id: 'player-1', name: 'PlayerOne', avatar_url: null },
    };

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;

    const liveSession = {
      id: 'room-sess-hydrate-1',
      room_id: 'room-104',
      created_by: 'host-104',
      max_players: 4,
      entry_cost: 100,
      platform_fee_percent: 10,
      status: 'waiting',
      is_staff_practice: false,
    };
    const arcadeFocus = {
      id: 'arc-mute-sess-1',
      mode: 'public',
      created_by: 'player-1',
      max_players: 4,
      entry_cost: 100,
      platform_fee_percent: 10,
      status: 'waiting',
      players: [{ user_id: 'player-1', seat_number: 1, name: 'PlayerOne' }],
      rematch_session: null,
    };

    supabase.rpc = async (fn) => {
      if (fn === 'list_arcade_spin_lobby') {
        return {
          data: {
            server_time: new Date().toISOString(),
            public_sessions: [arcadeFocus],
            friends_sessions: [],
            my_invites: [],
            focused_session: arcadeFocus,
          },
          error: null,
        };
      }
      if (fn === 'get_active_room_games_summary') {
        return { data: [], error: null };
      }
      if (fn === 'get_room_spin_snapshot') {
        return { data: { session: null, players: [] }, error: null };
      }
      if (fn === 'get_games_arcade_leaderboard') {
        return { data: [], error: null };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = (table) => ({
      select() { return this; },
      eq() { return this; },
      in() {
        this._inTable = table;
        return this;
      },
      is() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: { coins: 2000 }, error: null }),
      single: async () => ({ data: { coins: 2000 }, error: null }),
      then: (cb) => {
        if (table === 'room_spin_players') {
          return cb({
            data: [{ id: 'rsp-1', session_id: liveSession.id, user_id: 'host-104', seat_number: 1 }],
            error: null,
          });
        }
        if (table === 'v_user_profile_public') {
          return cb({
            data: [{ id: 'host-104', name: 'OwnerHydrated', avatar_url: null }],
            error: null,
          });
        }
        return cb({ data: [], error: null });
      },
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

    try {
      // 1. /games header & stage mute buttons toggle aria-pressed and persist localStorage
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/games?spin=arc-mute-sess-1'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(GamesArcadePage)
            )
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const headerMute = host.querySelector('[data-testid="arcade-mute-sound-btn"]');
      const stageMute = host.querySelector('[data-testid="arcade-stage-mute-sound-btn"]');
      assert.ok(headerMute, '/games header must render arcade-mute-sound-btn');
      assert.ok(stageMute, '/games active stage must render arcade-stage-mute-sound-btn');
      assert.equal(headerMute.getAttribute('aria-pressed'), 'false');
      assert.ok(host.querySelector('canvas'), '/games standalone wheel continues using canvas renderer');

      await act(async () => {
        headerMute.click();
      });
      assert.equal(headerMute.getAttribute('aria-pressed'), 'true');
      assert.equal(stageMute.getAttribute('aria-pressed'), 'true');
      assert.equal(globalThis.localStorage.getItem('famo_arcade_sound_muted'), '1');

      // 2. RoomSeats removes all backdrop-blur passes when pauseBackdropBlur is enabled
      const seatsMarkupPaused = renderToStaticMarkup(
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(RoomSeats, {
            loading: false,
            effectiveSeats: [{ seat_no: 1, room_id: 'room-104', user_id: 'host-104', occupant: { display_name: 'OwnerHydrated' } }],
            user: { id: 'player-1' },
            mutedUsers: {},
            activeSpeakers: { 'host-104': 0.25 },
            pkUserSideMap: new Map(),
            canModerate: false,
            isOwner: false,
            room: { id: 'room-104', owner_user_id: 'host-104' },
            pauseBackdropBlur: true,
            micMode: 'open',
            micGiftTotals: {},
            micGiftTotalsReady: true,
            seatEmojiEffects: [],
          })
        )
      );
      assert.equal(seatsMarkupPaused.includes('backdrop-blur'), false, 'RoomSeats must pause every backdrop-blur when pauseBackdropBlur is true');

      // 3. SpinGame inlineStage uses SVG (no canvas) and hydrates Seat #1 player when initialSession updates while already open
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              onClose: () => {},
              roomId: 'room-104',
              user: { id: 'player-1', name: 'PlayerOne' },
              canModerate: false,
              userCoins: 2000,
              initialSession: null,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      assert.equal(host.querySelector('canvas'), null, 'In-room SpinGame must never render <canvas>');

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              onClose: () => {},
              roomId: 'room-104',
              user: { id: 'player-1', name: 'PlayerOne' },
              canModerate: false,
              userCoins: 2000,
              initialSession: liveSession,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.equal(host.querySelector('canvas'), null, 'Active SpinGame inside room must render pure SVG without canvas');
      assert.ok(host.querySelector('[data-testid="spin-wheel-svg"]'), 'Active SpinGame inside room must render spin-wheel-svg');
      assert.ok(host.textContent.includes('OwnerHydrated'), 'Updating initialSession while SpinGame is open must hydrate Seat #1 player');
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

  test('Phase 10.5 regression — inline SpinGame omits fullscreen inset-0, explains 2-player start, auto-cancels solo host on X, and wires room departure cleanup', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      i18next,
      initReactI18next,
      SpinGame,
      supabase,
    } = bundle;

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
    const origRemoveChannel = supabase.removeChannel;

    const soloSession = {
      id: 'room-sess-105',
      room_id: 'room-105',
      created_by: 'host-105',
      max_players: 4,
      entry_cost: 100,
      platform_fee_percent: 10,
      status: 'waiting',
      is_staff_practice: false,
    };

    const rpcCalls = [];
    let closedSessionId = null;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_room_spin_snapshot') {
        return {
          data: {
            session: soloSession,
            players: [
              { id: 'sp-host', session_id: 'room-sess-105', user_id: 'host-105', seat_number: 1, name: 'Host105' },
            ],
          },
          error: null,
        };
      }
      if (fn === 'cancel_spin_session') {
        return { data: { success: true, replayed: false }, error: null };
      }
      if (fn === 'get_spin_leaderboard_summary' || fn === 'get_games_arcade_leaderboard') {
        return { data: [], error: null };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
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
      maybeSingle: async () => ({ data: soloSession, error: null }),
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

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              roomJoined: true,
              onClose: (sid) => { closedSessionId = sid; },
              roomId: 'room-105',
              user: { id: 'host-105', name: 'Host105' },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const stage = host.querySelector('[data-testid="spin-game-stage"]');
      assert.ok(stage, 'SpinGame inline stage must mount directly');
      assert.equal(stage.parentNode, host, 'Inline SpinGame must mount directly without any wrapper div');
      assert.equal(
        host.querySelectorAll('div').some((d) => String(d.className || '').includes('fixed inset-0')),
        false,
        'Inline SpinGame must NEVER render a full-screen fixed inset-0 overlay'
      );
      assert.ok(stage.className.includes('fixed inset-x-0'), 'Inline SpinGame must anchor only its compact stage shell');

      const waitHint = host.querySelector('[data-testid="spin-waiting-players-hint"]');
      assert.ok(waitHint && waitHint.textContent.includes(arJson.s2.spinGame.needMinPlayersToSpin));

      const startBtn = host.querySelector('[data-testid="spin-game-start-btn"]');
      assert.ok(startBtn, 'Start button must be present for moderator');
      assert.equal(Boolean(startBtn.disabled), false, 'Start button must stay clickable with 1 player so alert explains requirement');

      await act(async () => {
        startBtn.click();
      });
      const alertBox = host.querySelector('[role="alert"]');
      assert.ok(alertBox && alertBox.textContent.includes(arJson.s2.spinGame.needMinPlayersToSpin), 'Clicking Start with <2 players must show needMinPlayersToSpin alert');

      const closeBtn = host.querySelector('[data-testid="spin-game-close-btn"]');
      assert.ok(closeBtn);
      await act(async () => {
        closeBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });

      assert.equal(closedSessionId, 'room-sess-105', 'Close button must pass active session id to onClose');
      const cancelCall = rpcCalls.find((c) => c.fn === 'cancel_spin_session');
      assert.equal(cancelCall?.params?.p_session_id, 'room-sess-105', 'Solo host clicking X must auto-cancel & refund waiting round');
      assert.equal(cancelCall?.params?.p_user_id, 'host-105');

      const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
      assert.match(liveRoomSrc, /<SpinGame[\s\S]*?staffPractice={false}[\s\S]*?roomJoined={isJoinedToRoom}/);

      const migSql = readRepoFile('supabase/migrations/20261119010500_phase10_5_room_spin_unified_and_exit_cleanup.sql');
      assert.match(migSql, /cleanup_room_games_on_departure/);
      assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.leave_live_room[\s\S]*?cleanup_room_games_on_departure/);
      assert.match(migSql, /CREATE OR REPLACE FUNCTION famo_private\.evict_user_other_rooms[\s\S]*?cleanup_room_games_on_departure/);
      assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.cleanup_stale_live_room_participants[\s\S]*?cleanup_room_games_on_departure/);
      assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.get_room_spin_snapshot[\s\S]*?cleanup_room_games_on_departure/);
    } finally {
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

  test('Phase 10.6 regression — In-room SVG Spin Wheel enlarges to >=200px and renders circular player avatars with names', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      i18next,
      initReactI18next,
      SpinGame,
      supabase,
    } = bundle;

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
    const origRemoveChannel = supabase.removeChannel;

    const liveSession = {
      id: 'room-sess-106',
      room_id: 'room-106',
      created_by: 'user-106-a',
      max_players: 4,
      entry_cost: 200,
      platform_fee_percent: 10,
      status: 'waiting',
      is_staff_practice: false,
    };

    supabase.rpc = async (fn) => {
      if (fn === 'get_room_spin_snapshot') {
        return {
          data: {
            session: liveSession,
            players: [
              {
                id: 'sp-1',
                session_id: 'room-sess-106',
                user_id: 'user-106-a',
                seat_number: 1,
                name: 'Yousef',
                avatar_url: 'https://cdn.example/u1.png',
              },
              {
                id: 'sp-2',
                session_id: 'room-sess-106',
                user_id: 'user-106-b',
                seat_number: 2,
                name: 'Lala',
                avatar_url: null,
              },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_spin_leaderboard_summary' || fn === 'get_games_arcade_leaderboard') {
        return { data: [], error: null };
      }
      if (fn === 'get_arcade_honor_and_rewards') {
        return { data: { settings: { rank_rewards: [] }, honor_podium: [] }, error: null };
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
      maybeSingle: async () => ({ data: liveSession, error: null }),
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

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-106',
              user: { id: 'user-106-a', name: 'Yousef' },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const svg = host.querySelector('[data-testid="spin-wheel-svg"]');
      assert.ok(svg, 'Active in-room wheel must render pure SVG');
      assert.ok(
        Number(svg.getAttribute('width')) >= 200,
        `Expected in-room Spin Wheel width >= 200, got ${svg.getAttribute('width')}`
      );

      const avatarImg = host.querySelector('[data-testid="spin-wheel-avatar-1"]');
      assert.ok(avatarImg && avatarImg.tagName === 'IMG', 'Seat #1 with avatar_url must render circular HTML <img> avatar');
      assert.equal(avatarImg.getAttribute('src'), 'https://cdn.example/u1.png');

      assert.equal(svg.querySelectorAll('defs').length, 0, 'Inline SVG wheel must emit zero <defs> even with player avatars');
      assert.equal(svg.querySelectorAll('clipPath').length, 0, 'Inline SVG wheel must emit zero <clipPath> elements');
      assert.equal(svg.querySelectorAll('image').length, 0, 'Inline SVG wheel must emit zero SVG <image> elements');
      assert.equal(svg.querySelectorAll('text').length, 0, 'Inline SVG wheel must emit zero rotated SVG <text> elements');

      assert.equal(host.querySelector('[data-testid="spin-wheel-avatar-2"]'), null, 'Seat #2 without avatar_url must render clean fallback initial without <img>');
      const wheelDisc = host.querySelector('[data-testid="spin-wheel-disc"]');
      assert.ok(wheelDisc && wheelDisc.textContent.includes('Yousef'), 'Wheel overlay disc must display Seat #1 player name');
      assert.ok(wheelDisc && wheelDisc.textContent.includes('Lala'), 'Wheel overlay disc must display Seat #2 player name');
      assert.ok(
        svg.querySelector('[data-testid="spin-wheel-svg-pointer"]'),
        'SVG wheel must embed its golden pointer directly inside viewBox'
      );
      assert.equal(
        [...host.querySelectorAll('svg')].some((el) => (el.className || '').includes('-translate-x-1/2')),
        false,
        'Inline SVG wheel must NOT overlay a separate negative-top translateX pointer'
      );
    } finally {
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

  test('Phase 10.10 regression — eliminate in-room Spin black-card GPU/SVG hazards, scroll jitter, and room re-render/overlay blockers', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SpinGame,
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

    let createdSession = null;
    let activePlayers = [];
    let cancelCalls = 0;
    let releaseCancel = null;
    const closeCalls = [];

    supabase.rpc = async (fn, params = {}) => {
      if (fn === 'create_spin_session') {
        const maxP = params.p_max_players ?? 4;
        const cost = params.p_entry_cost ?? 100;
        createdSession = {
          id: 'spin-111-gpu',
          room_id: params.p_room_id ?? 'room-110-gpu',
          created_by: 'host-110',
          status: 'waiting',
          max_players: maxP,
          entry_cost: cost,
          prize_coins: Math.floor(maxP * cost * 0.9),
          created_at: new Date().toISOString(),
        };
        return { data: createdSession, error: null };
      }
      if (fn === 'join_spin_session') {
        activePlayers = [
          {
            id: 'sp-111-1',
            session_id: params.p_session_id ?? 'spin-111-gpu',
            user_id: params.p_user_id ?? 'host-110',
            seat_number: 1,
            name: 'Hamada ااا',
            avatar_url: 'https://cdn.example.com/hamada.jpg',
          },
        ];
        return { data: { success: true, seat_number: 1 }, error: null };
      }
      if (fn === 'cancel_spin_session') {
        cancelCalls += 1;
        await new Promise((resolve) => {
          releaseCancel = resolve;
        });
        createdSession = null;
        activePlayers = [];
        return { data: { success: true }, error: null };
      }
      return { data: { session: createdSession, players: activePlayers }, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      is() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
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

    try {
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              open: true,
              roomJoined: true,
              onClose: (sid) => closeCalls.push(sid),
              roomId: 'room-110-gpu',
              user: {
                id: 'host-110',
                name: 'Hamada ااا',
                avatar_url: 'https://cdn.example.com/hamada.jpg',
              },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });

      // Moderator opening SpinGame must show setup stage immediately without mounting a spinner flash first
      const immediateSetupStage = host.querySelector('[data-testid="spin-game-setup-stage"]');
      assert.ok(immediateSetupStage, 'Moderator opening SpinGame must render setup stage immediately with zero loading-spinner height jump');

      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const stage = host.querySelector('[data-testid="spin-game-stage"]');
      const setupStage = host.querySelector('[data-testid="spin-game-setup-stage"]');
      assert.ok(stage && setupStage, 'Inline Spin setup stage must render cleanly');
      assert.ok((stage.className || '').includes('bottom-[4.75rem]'), 'Inline Spin stage must anchor at bottom-[4.75rem] above chat footer');
      assert.ok((stage.className || '').includes('rounded-3xl'), 'Inline Spin stage must use rounded-3xl shell matching RaceGame');
      assert.ok((stage.className || '').includes('bg-slate-950/60'), 'Inline Spin stage must use RaceGame-aligned bg-slate-950/60 shell');
      assert.equal((stage.className || '').includes('overflow-hidden'), false, 'Inline Spin fixed root must NOT include overflow-hidden');
      assert.equal((stage.className || '').includes('bg-slate-950/45'), false, 'Inline Spin stage must NOT use translucent bg-slate-950/45');
      assert.equal((stage.className || '').includes('100vh'), false, 'Inline Spin stage must NOT use 100vh lvh');
      assert.equal((stage.className || '').includes('shadow-['), false, 'Inline Spin stage must NOT apply blurred shadow-[...]');
      assert.equal(Boolean(stage.style.contain), false, 'Fixed inline Spin stage must NOT set style.contain');
      assert.equal(Boolean(stage.style.isolation), false, 'Fixed inline Spin stage must NOT set style.isolation');

      const headerNode = stage.querySelector('[data-testid="spin-room-leaderboard-btn"]')?.parentNode?.parentNode;
      assert.ok((headerNode?.className || '').includes('z-20'), 'Spin stage header must use z-20');
      assert.ok((headerNode?.className || '').includes('rounded-t-3xl'), 'Spin stage header must use rounded-t-3xl');

      const scrollBody = setupStage.parentNode;
      assert.equal(scrollBody?.style?.overflowAnchor, 'none', 'Scrollable body must disable scroll anchoring jitter');
      assert.ok((scrollBody?.className || '').includes('min-h-0'), 'Scrollable body must include min-h-0');
      assert.ok((scrollBody?.className || '').includes('rounded-b-3xl'), 'Scrollable body must include rounded-b-3xl');
      assert.ok((scrollBody?.className || '').includes('dvh'), 'Scrollable body must use dvh units');
      assert.equal((scrollBody?.className || '').includes('100vh'), false, 'Scrollable body must NEVER use 100vh lvh');

      const svgWheel = setupStage.querySelector('[data-testid="spin-wheel-svg"]');
      assert.ok(svgWheel, 'Setup stage must render SVG wheel');
      assert.equal(svgWheel.querySelectorAll('defs').length, 0, 'Setup SVG wheel must emit zero <defs>');
      assert.equal(svgWheel.querySelectorAll('clipPath').length, 0, 'Setup SVG wheel must emit zero <clipPath>');
      assert.equal(svgWheel.querySelectorAll('image').length, 0, 'Setup SVG wheel must emit zero SVG <image>');
      assert.equal(svgWheel.querySelectorAll('text').length, 0, 'Setup SVG wheel must emit zero SVG <text>');

      const headerIcon = headerNode
        ?.querySelector('[data-testid="spin-wheel-icon"]')
        ?.querySelector('svg');
      assert.ok(headerIcon, 'Stage header must render SpinWheelIcon');
      assert.equal(headerIcon.querySelectorAll('defs').length, 0, 'Flat header SpinWheelIcon must emit zero <defs> gradients');

      const renderedNodes = [
        ...stage.querySelectorAll('div'),
        ...stage.querySelectorAll('button'),
        ...stage.querySelectorAll('img'),
      ];
      assert.equal(
        renderedNodes.some((el) => (el.className || '').includes('shadow-[0_0_')),
        false,
        'Spin stage must avoid GPU shadow glow blur inside inline card'
      );
      assert.equal(
        renderedNodes.some((el) => (el.className || '').includes('animate-bounce')),
        false,
        'Spin stage must avoid animate-bounce'
      );
      assert.equal(
        [...setupStage.querySelectorAll('button')].some((el) => (el.className || '').includes('active:scale-95')),
        false,
        'Spin setup buttons must avoid active:scale-95 tap transform jitter'
      );

      // Click Create and verify post-create SVG/HTML split with BiDi Arabic/Latin user + avatar
      const createBtn = [...setupStage.querySelectorAll('button')].find((b) =>
        /create/i.test(b.textContent || '')
      );
      assert.ok(createBtn, 'Setup stage must expose Create Spin Game button');
      await act(async () => {
        createBtn.click();
        await new Promise((r) => setTimeout(r, 35));
      });

      const activeWheelSvg = stage.querySelector('[data-testid="spin-wheel-svg"]');
      assert.ok(activeWheelSvg, 'Active post-create stage must render pure SVG wheel');
      assert.equal(activeWheelSvg.querySelectorAll('defs').length, 0, 'Active SVG wheel must emit zero <defs> even with player avatar');
      assert.equal(activeWheelSvg.querySelectorAll('clipPath').length, 0, 'Active SVG wheel must emit zero <clipPath> even with player avatar');
      assert.equal(activeWheelSvg.querySelectorAll('image').length, 0, 'Active SVG wheel must emit zero SVG <image>');
      assert.equal(activeWheelSvg.querySelectorAll('text').length, 0, 'Active SVG wheel must emit zero SVG <text>');

      const discOverlay = stage.querySelector('[data-testid="spin-wheel-disc"]');
      const seatBadge1 = stage.querySelector('[data-testid="spin-wheel-seat-badge-1"]');
      const avatarImg1 = stage.querySelector('[data-testid="spin-wheel-avatar-1"]');
      const hubLabel = stage.querySelector('[data-testid="spin-wheel-hub-label"]');
      assert.ok(discOverlay && seatBadge1 && avatarImg1 && hubLabel, 'Active Spin wheel must render HTML seat badge, circular img, and stationary hub label');
      assert.equal(avatarImg1.getAttribute('src'), 'https://cdn.example.com/hamada.jpg', 'HTML seat badge must render user avatar');
      assert.ok((seatBadge1.textContent || '').includes('Hamada'), 'HTML seat badge must render BiDi player name cleanly');

      // Clicking close must invoke onClose synchronously before cancel RPC resolves
      const closeBtn = stage.querySelector('[data-testid="spin-game-close-btn"]');
      assert.ok(closeBtn, 'Spin stage must render close button with testid');
      await act(async () => {
        closeBtn.click();
      });
      assert.equal(closeCalls.length, 1, 'Close button must invoke onClose synchronously before cancel RPC settles');
      assert.equal(closeCalls[0], 'spin-111-gpu', 'Close button must pass active session id synchronously to onClose');
      assert.equal(cancelCalls, 1, 'Close button must fire background cancel RPC');
      if (releaseCancel) {
        releaseCancel();
        await act(async () => {
          await new Promise((r) => setTimeout(r, 10));
        });
      }

      const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
      const headerSrc = readRepoFile('src/components/room/RoomHeader.jsx');
      const seatsSrc = readRepoFile('src/components/room/RoomSeats.jsx');
      const chatSrc = readRepoFile('src/components/room/RoomChat.jsx');
      const peopleBtnSrc = readRepoFile('src/components/room/PeopleInRoomButton.jsx');
      const micReqSrc = readRepoFile('src/components/room/MicRequestsButton.jsx');
      const giftAudioSrc = readRepoFile('src/contexts/GiftAudioContext.jsx');
      const voiceStatusSrc = readRepoFile('src/components/room/VoiceConnectionStatus.jsx');
      const spinWheelCanvasSrc = readRepoFile('src/components/games/SpinWheelCanvas.jsx');
      const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
      const viteConfigSrc = readRepoFile('vite.config.js');
      const mainSrc = readRepoFile('src/main.jsx');

      assert.match(liveRoomSrc, /bgVideoRef/, 'LiveRoomPage must bind ref to looping room background video');
      assert.match(liveRoomSrc, /videoEl\.pause\?\.\(\)/, 'LiveRoomPage must pause looping background video while game stage is expanded');
      assert.match(liveRoomSrc, /visibility:\s*spinStageExpanded\s*\?\s*'hidden'\s*\:\s*'visible'/, 'LiveRoomPage must hide video layer during expanded game stage');
      assert.match(liveRoomSrc, /spinStageExpandedRef\.current/, 'LiveRoomPage must pause 120ms activeSpeakers re-render storm while game stage is expanded');
      assert.match(liveRoomSrc, /if\s*\(busy\s*\|\|\s*document\.hidden\s*\|\|\s*spinStageExpandedRef\.current\)\s*return;/, 'LiveRoomPage must pause 5s PK polling while game stage is expanded');
      assert.match(liveRoomSrc, /<SpinWheelIcon[^>]*flat\b/, 'LiveRoomPage floating Spin pill must pass flat to SpinWheelIcon');
      assert.match(liveRoomSrc, /pauseBackdropBlur=\{spinStageExpanded\}/, 'LiveRoomPage must pass pauseBackdropBlur to header, seats, chat, gift pill, and voice status');
      assert.match(liveRoomSrc, /openSpinStage/, 'LiveRoomPage must enforce Spin/Race mutual exclusion');
      assert.match(liveRoomSrc, /openRaceStage/, 'LiveRoomPage must enforce Race/Spin mutual exclusion');
      assert.match(headerSrc, /pauseVideo\s*=\s*false/, 'RoomHeader RoomAvatarMedia must pause video avatars during game stage');
      assert.match(headerSrc, /pauseGpuEffects=\{pauseBackdropBlur\}/, 'RoomHeader must forward pauseGpuEffects to PeopleInRoomButton & MicRequestsButton');
      assert.match(peopleBtnSrc, /pauseGpuEffects\s*=\s*false/, 'PeopleInRoomButton must pause backdrop-blur & crown bounce');
      assert.match(micReqSrc, /pauseGpuEffects\s*=\s*false/, 'MicRequestsButton must pause blur & ping/bounce animations');
      assert.match(giftAudioSrc, /pauseBackdropBlur\s*=\s*false/, 'GiftAudioControlPill must support pauseBackdropBlur');
      assert.match(voiceStatusSrc, /pauseBackdropBlur\s*=\s*false/, 'VoiceConnectionStatus must support pauseBackdropBlur');
      assert.match(seatsSrc, /pauseBackdropBlur/, 'RoomSeats must support pauseBackdropBlur');
      assert.match(chatSrc, /pauseGpuEffects/, 'RoomChat must disable backdrop-blur when pauseGpuEffects is active');
      assert.doesNotMatch(spinWheelCanvasSrc, /paintOrder/, 'SpinWheelCanvas must not use paintOrder stroke');
      assert.match(spinWheelCanvasSrc, /setAngleRad\(/, 'SpinWheelCanvas must expose imperative setAngleRad handle');
      assert.match(spinGameSrc, /wheelDiscRef\.current\?\.setAngleRad/, 'Inline SpinGame must rotate SVG & HTML disc via imperative discRef handle');
      assert.match(spinGameSrc, /React\.memo\(SpinGame,\s*areSpinGamePropsEqual\)/, 'SpinGame must export React.memo with shallow prop comparator');
      assert.match(spinGameSrc, /canModerateRef\.current/, 'SpinGame must skip blocking loading toggle for moderators on initial open');
      assert.match(viteConfigSrc, /\*\*\/accessories\/\*\*/, 'vite.config.js must ignore heavy media folders from SW precache manifest');
      assert.match(mainSrc, /triggerSwUpdate/, 'src/main.jsx must check for SW updates on visibilitychange outside active voice calls');
    } finally {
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

  test('Phase 10.12 regression — non-blocking Web Audio startSpin, realtime cancelled ID guard, wallet-0 Seat #1 auto-join, finished close reset, and overlay/SW contracts', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SpinGame,
      useSpinAudio,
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
    const origGetChannels = supabase.getChannels;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    let resumeCalls = 0;
    class HangingAudioContext {
      constructor() {
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() {
        resumeCalls += 1;
        return new Promise(() => {});
      }
      close() {
        this.state = 'closed';
      }
      createOscillator() {
        return {
          type: 'square',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
        };
      }
      createBiquadFilter() {
        return {
          type: 'bandpass',
          frequency: { setValueAtTime() {} },
          Q: { setValueAtTime() {} },
          connect() {},
          disconnect() {},
        };
      }
      createGain() {
        return {
          gain: {
            value: 0.1,
            cancelScheduledValues() {},
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          disconnect() {},
        };
      }
    }

    globalThis.AudioContext = HangingAudioContext;
    globalThis.webkitAudioContext = HangingAudioContext;

    try {
      // (a1) ensureAudioContext itself must never hang when AudioContext.prototype.resume never resolves
      let audioApi = null;
      function AudioProbe() {
        audioApi = useSpinAudio(false);
        return null;
      }
      await act(async () => {
        root.render(React.createElement(AudioProbe));
      });
      const audioStart = Date.now();
      const ctxRes = await audioApi.ensureAudioContext();
      const audioElapsed = Date.now() - audioStart;
      assert.ok(ctxRes instanceof HangingAudioContext, 'ensureAudioContext must resolve to AudioContext after timeout');
      assert.ok(audioElapsed >= 150 && audioElapsed < 800, `ensureAudioContext must cap hanging resume() around 200ms (got ${audioElapsed}ms)`);
      assert.ok(resumeCalls >= 1, 'Hanging AudioContext.prototype.resume must have been invoked');

      // (a2) + (b) startSpin calls start_spin_session immediately despite hanging AudioContext.resume,
      // and unrelated old status='cancelled' realtime payload does NOT wipe the active session
      const rpcCalls = [];
      let startRpcTs = 0;
      let sessionChangeEvents = [];
      let realtimeSessionCb = null;

      const activeSess = {
        id: 'spin-1012-live',
        room_id: 'room-1012',
        created_by: 'host-12',
        status: 'waiting',
        max_players: 4,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const twoPlayers = [
        { id: 'p-12-1', session_id: 'spin-1012-live', user_id: 'host-12', seat_number: 1, name: 'Host12', avatar_url: null },
        { id: 'p-12-2', session_id: 'spin-1012-live', user_id: 'guest-12', seat_number: 2, name: 'Guest12', avatar_url: null },
      ];

      supabase.getChannels = () => [];
      supabase.removeChannel = () => Promise.resolve('ok');
      supabase.channel = (topic) => ({
        subTopic: topic,
        topic: `realtime:${topic}`,
        on(type, filter, cb) {
          if (type === 'postgres_changes' && filter?.table === 'room_spin_sessions') {
            realtimeSessionCb = cb;
          }
          return this;
        },
        subscribe() {
          return this;
        },
        send() {
          return Promise.resolve('ok');
        },
        unsubscribe() {
          return Promise.resolve('ok');
        },
      });
      supabase.rpc = async (fn, params) => {
        rpcCalls.push({ fn, params });
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: activeSess, players: twoPlayers }, error: null };
        }
        if (fn === 'start_spin_session') {
          startRpcTs = Date.now();
          return { data: { success: true, winner_id: 'guest-12' }, error: null };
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
        maybeSingle: async () => ({ data: activeSess, error: null }),
        then: (cb) =>
          cb({
            data: table === 'room_spin_players' ? twoPlayers : [],
            error: null,
          }),
      });

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1012-live',
              open: true,
              roomJoined: true,
              onClose: () => {},
              onSessionChange: (s) => sessionChangeEvents.push(s),
              roomId: 'room-1012',
              user: { id: 'host-12', name: 'Host12' },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(typeof realtimeSessionCb === 'function', 'SpinGame must register room_spin_sessions realtime callback');
      assert.ok(host.querySelector('[data-testid="spin-game-start-btn"]'), 'Active 2-player waiting round must expose spin-game-start-btn');

      // Emit unrelated old session cancelled -> MUST NOT wipe active session!
      const eventsBeforeStaleCancel = sessionChangeEvents.length;
      await act(async () => {
        realtimeSessionCb({
          new: {
            id: 'old-stale-session-999',
            room_id: 'room-1012',
            status: 'cancelled',
            is_staff_practice: false,
          },
        });
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.equal(host.querySelector('[data-testid="spin-game-setup-stage"]'), null, 'Unrelated old cancelled payload must NOT wipe active round to Setup');
      assert.ok(host.querySelector('[data-testid="spin-game-start-btn"]'), 'Active round controls must stay mounted after unrelated cancelled payload');
      assert.equal(
        sessionChangeEvents.slice(eventsBeforeStaleCancel).some((s) => s === null),
        false,
        'Unrelated cancelled payload must NOT notify parent with null session'
      );

      // Click Start Spin with hanging AudioContext.prototype.resume -> must call start_spin_session immediately!
      const resumeBeforeStart = resumeCalls;
      const clickTs = Date.now();
      const startBtn = host.querySelector('[data-testid="spin-game-start-btn"]');
      await act(async () => {
        startBtn.click();
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(startRpcTs > 0, 'start_spin_session RPC must fire even when AudioContext.prototype.resume never resolves');
      assert.ok(startRpcTs - clickTs < 150, `start_spin_session must be invoked immediately without awaiting resume() (took ${startRpcTs - clickTs}ms)`);
      assert.ok(resumeCalls > resumeBeforeStart, 'Hanging resume() must have been triggered non-blockingly');
      const wedgesEl = host.querySelector('[data-testid="spin-wheel-svg-wedges"]');
      const discEl = host.querySelector('[data-testid="spin-wheel-disc"]');
      assert.ok(
        wedgesEl && String(wedgesEl.getAttribute('transform') || '').startsWith('rotate('),
        'Wheel SVG wedges must rotate imperatively after startSpin'
      );
      assert.ok(
        discEl && String(discEl.style.transform || '').startsWith('rotate('),
        'Wheel HTML disc overlay must rotate imperatively after startSpin'
      );

      // Matching session ID cancelled -> MUST clear cleanly back to Setup!
      await act(async () => {
        realtimeSessionCb({
          new: {
            id: 'spin-1012-live',
            room_id: 'room-1012',
            status: 'cancelled',
            is_staff_practice: false,
          },
        });
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.ok(host.querySelector('[data-testid="spin-game-setup-stage"]'), 'Matching session ID cancelled payload must reset cleanly to Setup');

      // (c) createSession with userCoins === 0 (pre-hydration wallet) STILL calls join_spin_session & shows Seat #1 on wheel
      const zeroCalls = [];
      let zeroSession = null;
      let zeroPlayers = [];
      supabase.rpc = async (fn, params) => {
        zeroCalls.push({ fn, params });
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: zeroSession, players: zeroPlayers }, error: null };
        }
        if (fn === 'create_spin_session') {
          zeroSession = {
            id: 'spin-zero-1',
            room_id: params.p_room_id,
            created_by: 'host-zero',
            status: 'waiting',
            max_players: params.p_max_players,
            entry_cost: params.p_entry_cost,
            is_staff_practice: false,
          };
          return { data: zeroSession, error: null };
        }
        if (fn === 'join_spin_session') {
          zeroPlayers = [
            {
              id: 'zp-1',
              session_id: params.p_session_id,
              user_id: params.p_user_id,
              seat_number: 1,
              name: 'Hamada ااا',
              avatar_url: 'https://cdn.example.com/hamada.jpg',
            },
          ];
          return { data: { success: true, seat_number: 1 }, error: null };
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
        maybeSingle: async () => ({ data: zeroSession, error: null }),
        then: (cb) =>
          cb({
            data: table === 'room_spin_players' ? zeroPlayers : [],
            error: null,
          }),
      });

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1012-zero-wallet',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-zero',
              user: {
                id: 'host-zero',
                name: 'Hamada ااا',
                avatar_url: 'https://cdn.example.com/hamada.jpg',
              },
              canModerate: true,
              staffPractice: false,
              userCoins: 0,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      const zeroSetup = host.querySelector('[data-testid="spin-game-setup-stage"]');
      assert.ok(zeroSetup, 'Moderator with unhydrated userCoins=0 must still see Setup stage');
      const zeroCreateBtn = [...zeroSetup.querySelectorAll('button')].find((b) =>
        /create/i.test(b.textContent || '')
      );
      assert.ok(zeroCreateBtn, 'Create button must render with userCoins=0');
      await act(async () => {
        zeroCreateBtn.click();
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.ok(
        zeroCalls.some((c) => c.fn === 'join_spin_session' && c.params?.p_session_id === 'spin-zero-1' && c.params?.p_user_id === 'host-zero'),
        'createSession with userCoins === 0 must STILL call join_spin_session for Seat #1'
      );
      const seat1Badge = host.querySelector('[data-testid="spin-wheel-seat-badge-1"]');
      const seat1Avatar = host.querySelector('[data-testid="spin-wheel-avatar-1"]');
      assert.ok(seat1Badge && seat1Badge.textContent.includes('Hamada'), 'Seat #1 badge must render creator on the wheel');
      assert.ok(seat1Avatar && seat1Avatar.getAttribute('src') === 'https://cdn.example.com/hamada.jpg', 'Seat #1 avatar must render on the wheel');
      assert.ok(host.textContent.includes('1 / 4'), 'Seat count 1 / 4 must reflect Seat #1 auto-join even when client userCoins was 0');

      // (d) Closing after status === 'finished' clears currentSession cleanly on reopen
      let finRealtimeCb = null;
      let holdNextSnapshot = false;
      const finSess = {
        id: 'spin-fin-1012',
        room_id: 'room-fin',
        created_by: 'host-fin',
        status: 'spinning',
        max_players: 4,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const finPlayers = [
        { id: 'fp-1', session_id: 'spin-fin-1012', user_id: 'host-fin', seat_number: 1, name: 'WinnerHost', avatar_url: null },
        { id: 'fp-2', session_id: 'spin-fin-1012', user_id: 'guest-fin', seat_number: 2, name: 'RunnerUp', avatar_url: null },
      ];

      supabase.channel = (topic) => ({
        subTopic: topic,
        topic: `realtime:${topic}`,
        on(type, filter, cb) {
          if (type === 'postgres_changes' && filter?.table === 'room_spin_sessions') {
            finRealtimeCb = cb;
          }
          return this;
        },
        subscribe() { return this; },
        send() { return Promise.resolve('ok'); },
        unsubscribe() { return Promise.resolve('ok'); },
      });
      supabase.rpc = async (fn) => {
        if (fn === 'get_room_spin_snapshot') {
          if (holdNextSnapshot) {
            return new Promise(() => {});
          }
          return { data: { session: finSess, players: finPlayers }, error: null };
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
        maybeSingle: async () => ({ data: finSess, error: null }),
        then: (cb) =>
          cb({
            data: table === 'room_spin_players' ? finPlayers : [],
            error: null,
          }),
      });

      const renderFinSpin = async (openFlag) => {
        await act(async () => {
          root.render(
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(SpinGame, {
                key: 'p1012-fin-close',
                open: openFlag,
                roomJoined: true,
                onClose: () => {},
                roomId: 'room-fin',
                user: { id: 'host-fin', name: 'WinnerHost' },
                canModerate: true,
                staffPractice: false,
                userCoins: 5000,
                inlineStage: true,
                minimized: false,
              })
            )
          );
        });
      };

      await renderFinSpin(true);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(typeof finRealtimeCb === 'function');

      await act(async () => {
        finRealtimeCb({
          new: {
            ...finSess,
            status: 'finished',
            winner_id: 'host-fin',
            winner_coins: 180,
          },
        });
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(host.querySelector('[data-testid="spin-room-close-result-btn"]'), 'Finished realtime event must render winner result view');

      // Close while status === 'finished', then reopen with slow snapshot -> must show Setup immediately (not stale finished session)
      await renderFinSpin(false);
      holdNextSnapshot = true;
      await renderFinSpin(true);
      assert.equal(host.querySelector('[data-testid="spin-room-close-result-btn"]'), null, 'Reopening after closing finished round must not show stale result');
      assert.ok(host.querySelector('[data-testid="spin-game-setup-stage"]'), 'Closing finished round must clear currentSession cleanly');

      // (e) Phase 10.12 source contract assertions across Spin core, room overlays, and SW/cache config
      const spinWheelCanvasSrc = readRepoFile('src/components/games/SpinWheelCanvas.jsx');
      const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
      const pwaBtnSrc = readRepoFile('src/components/PwaInstallButton.jsx');
      const vehicleJsxSrc = readRepoFile('src/components/cosmetics/VehicleEntranceOverlay.jsx');
      const vehicleCssSrc = readRepoFile('src/components/cosmetics/vehicle-entrance.css');
      const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
      const viteConfigSrc = readRepoFile('vite.config.js');
      const vercelJsonSrc = readRepoFile('vercel.json');
      const mainSrc = readRepoFile('src/main.jsx');

      assert.match(spinWheelCanvasSrc, /Promise\.race\(\[[\s\S]*?200/, 'SpinWheelCanvas ensureAudioContext must guard resume() with a 200ms Promise.race timeout');
      assert.match(spinGameSrc, /void ensureAudioContext\(\)/, 'SpinGame startSpin must call ensureAudioContext non-blockingly');
      assert.doesNotMatch(spinGameSrc, /await ensureAudioContext\(\)/, 'SpinGame must never await ensureAudioContext before RPC');
      assert.match(spinGameSrc, /prev\.activeParticipants === next\.activeParticipants/, 'areSpinGamePropsEqual must compare activeParticipants');
      assert.match(spinGameSrc, /prev\.participantsMap === next\.participantsMap/, 'areSpinGamePropsEqual must compare participantsMap');
      assert.match(spinGameSrc, /prev\.onSpinResult === next\.onSpinResult/, 'areSpinGamePropsEqual must compare onSpinResult');
      assert.match(spinGameSrc, /prev\.user\?\.name/, 'areSpinGamePropsEqual must compare user?.name');
      assert.match(spinGameSrc, /prev\.user\?\.avatar_url/, 'areSpinGamePropsEqual must compare user?.avatar_url');

      assert.match(pwaBtnSrc, /location\.pathname\.startsWith\(['"]\/rooms\/['"]\)/, 'PwaInstallButton must hide on /rooms/ routes');
      assert.match(vehicleJsxSrc, /paused\s*=\s*false/, 'VehicleEntranceOverlay must accept paused = false prop');
      const cyberWarpIdx = vehicleCssSrc.indexOf('.famo-vehicle-stage--cyber_warp .famo-vehicle-track');
      const videoTrackIdx = vehicleCssSrc.lastIndexOf('.famo-vehicle-stage--video');
      const hasHigherSpecVideo = /\.famo-vehicle-stage--video\.famo-vehicle-stage\s+\.famo-vehicle-track/.test(vehicleCssSrc);
      assert.ok(
        hasHigherSpecVideo || (cyberWarpIdx !== -1 && videoTrackIdx > cyberWarpIdx),
        'vehicle-entrance.css --video track rule must win over --cyber_warp'
      );
      assert.match(liveRoomSrc, /<VehicleEntranceOverlay[\s\S]*?paused=\{spinStageExpanded\}/, 'LiveRoomPage must pass paused={spinStageExpanded} to VehicleEntranceOverlay');
      assert.match(liveRoomSrc, /session\?\.status === ['"]cancelled['"][\s\S]*?activeSpinSessionRef\.current\?\.id/, 'LiveRoomPage must guard room_spin_sessions cancelled updates by active session ID');
      assert.match(liveRoomSrc, /session\?\.status === ['"]finished['"][\s\S]*?setShowSpinGame\(true\)/, 'LiveRoomPage must preserve Spin stage via setShowSpinGame(true) on finished rounds');

      assert.match(viteConfigSrc, /navigateFallback:\s*null/, 'vite.config.js must disable CacheFirst navigateFallback');
      assert.match(viteConfigSrc, /handler:\s*['"]NetworkFirst['"]/, 'vite.config.js must use NetworkFirst for HTML navigations');
      const vercelCfg = JSON.parse(vercelJsonSrc);
      const vercelRules = [...(vercelCfg.headers || []), ...(vercelCfg.routes || [])];
      const hasCacheRule = (pathMatch, headerValueMatch) =>
        vercelRules.some((r) => {
          const target = String(r.source || r.src || '');
          if (!pathMatch.test(target)) return false;
          if (Array.isArray(r.headers)) {
            return r.headers.some(
              (h) => /^cache-control$/i.test(h.key || '') && headerValueMatch.test(String(h.value || ''))
            );
          }
          if (r.headers && typeof r.headers === 'object') {
            return Object.entries(r.headers).some(
              ([k, v]) => /^cache-control$/i.test(k) && headerValueMatch.test(String(v || ''))
            );
          }
          return false;
        });
      assert.ok(hasCacheRule(/sw\\?\.js/, /no-cache,\s*no-store,\s*must-revalidate/), 'vercel.json must serve /sw.js with no-cache headers');
      assert.ok(hasCacheRule(/index\\?\.html/, /no-cache,\s*no-store,\s*must-revalidate/), 'vercel.json must serve /index.html with no-cache headers');
      assert.ok(hasCacheRule(/\/assets\//, /immutable/), 'vercel.json must serve /assets/* as immutable');
      assert.match(mainSrc, /__famoSwReloadPending/, 'src/main.jsx must defer SW reload via __famoSwReloadPending when voice host is mounted');
    } finally {
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      supabase.getChannels = origGetChannels;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('Phase 10.13 P0 regression — LiveRoomPage unique prefixed sibling game keys, session-signature dedupe, and SQL rejoin guard', () => {
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const spinGameSrc = readRepoFile('src/components/room/SpinGame.jsx');
    const sqlMigrationSrc = readRepoFile(
      'supabase/migrations/20261120210000_phase10_13_spin_rejoin_refunded_guard.sql'
    );

    // 1. All 4 root-container sibling game components MUST have distinct prefixed keys
    const spinKeyMatch = liveRoomSrc.match(/<SpinGame\b[^>]*\bkey=\{([^}]+)\}/);
    const raceKeyMatch = liveRoomSrc.match(/<RaceGame\b[^>]*\bkey=\{([^}]+)\}/);
    const ludoKeyMatch = liveRoomSrc.match(/<LudoGame\b[^>]*\bkey=\{([^}]+)\}/);
    const triviaKeyMatch = liveRoomSrc.match(/<TriviaGame\b[^>]*\bkey=\{([^}]+)\}/);

    assert.ok(spinKeyMatch, 'LiveRoomPage must pass explicit key prop to <SpinGame>');
    assert.ok(raceKeyMatch, 'LiveRoomPage must pass explicit key prop to <RaceGame>');
    assert.ok(ludoKeyMatch, 'LiveRoomPage must pass explicit key prop to <LudoGame>');
    assert.ok(triviaKeyMatch, 'LiveRoomPage must pass explicit key prop to <TriviaGame>');

    assert.match(spinKeyMatch[1], /^`spin:/, '<SpinGame> key must be prefixed with spin:');
    assert.match(raceKeyMatch[1], /^`race:/, '<RaceGame> key must be prefixed with race:');
    assert.match(ludoKeyMatch[1], /^`ludo:/, '<LudoGame> key must be prefixed with ludo:');
    assert.match(triviaKeyMatch[1], /^`trivia:/, '<TriviaGame> key must be prefixed with trivia:');

    const gameKeys = [
      spinKeyMatch[1].trim(),
      raceKeyMatch[1].trim(),
      ludoKeyMatch[1].trim(),
      triviaKeyMatch[1].trim(),
    ];
    assert.equal(
      new Set(gameKeys).size,
      4,
      `SpinGame, RaceGame, LudoGame, and TriviaGame must have 4 unique keys (got: ${gameKeys.join(', ')})`
    );

    // Scan all root-level JSX sibling component keys rendered alongside GamesLobby/SpinGame/RaceGame/LudoGame/TriviaGame
    const gamesBlockStart = liveRoomSrc.indexOf('<SpinGame');
    assert.ok(gamesBlockStart > 0, 'Expected <SpinGame> mount block in LiveRoomPage.jsx');
    const gamesTail = liveRoomSrc.slice(gamesBlockStart);
    const siblingKeyMatches = [...gamesTail.matchAll(/<([A-Z][A-Za-z0-9]*)\b[^>]*\bkey=\{([^}]+)\}/g)];
    const siblingKeys = siblingKeyMatches.map((m) => m[2].trim());
    assert.equal(
      new Set(siblingKeys).size,
      siblingKeys.length,
      `Duplicate sibling React key detected in LiveRoomPage root game block: ${siblingKeys.join(', ')}`
    );

    // 2. Session-signature deduplication in handleSpinSessionChange & handleRaceSessionChange
    assert.match(liveRoomSrc, /function\s+getSpinSessionSignature\s*\(/, 'LiveRoomPage must define getSpinSessionSignature');
    assert.match(liveRoomSrc, /function\s+getRaceSessionSignature\s*\(/, 'LiveRoomPage must define getRaceSessionSignature');
    assert.match(
      liveRoomSrc,
      /handleSpinSessionChange\s*=\s*useCallback\([\s\S]*?getSpinSessionSignature\(prevSess\)\s*===\s*nextSig/,
      'handleSpinSessionChange must deduplicate unchanged session snapshots by signature'
    );
    assert.match(
      liveRoomSrc,
      /handleRaceSessionChange\s*=\s*useCallback\([\s\S]*?getRaceSessionSignature\(prevSess\)\s*===\s*nextSig/,
      'handleRaceSessionChange must deduplicate unchanged session snapshots by signature'
    );

    // 3. SpinGame source-level sequence & realtime creation guards
    assert.match(spinGameSrc, /playersReqSeqRef\s*=\s*useRef\(0\)/, 'SpinGame must guard loadPlayers with monotonic playersReqSeqRef');
    assert.match(spinGameSrc, /if\s*\(creatingRef\.current\)\s*return;/, 'SpinGame realtime players handler must skip while creatingRef.current is active');

    // 4. SQL migration converts unique constraints to partial WHERE refunded_at IS NULL and filters refunded_at IS NULL
    assert.match(
      sqlMigrationSrc,
      /CREATE UNIQUE INDEX IF NOT EXISTS room_spin_players_session_id_user_id_active_key[\s\S]*?WHERE refunded_at IS NULL/i,
      'SQL migration must enforce partial unique index on (session_id, user_id) WHERE refunded_at IS NULL'
    );
    assert.match(
      sqlMigrationSrc,
      /CREATE UNIQUE INDEX IF NOT EXISTS room_spin_players_session_id_seat_number_active_key[\s\S]*?WHERE refunded_at IS NULL/i,
      'SQL migration must enforce partial unique index on (session_id, seat_number) WHERE refunded_at IS NULL'
    );
    assert.match(
      sqlMigrationSrc,
      /CREATE OR REPLACE FUNCTION public\.join_spin_session[\s\S]*?refunded_at IS NULL[\s\S]*?generate_series/i,
      'join_spin_session must filter refunded_at IS NULL and allocate lowest free active seat'
    );
  });

  test('Phase 10.13 SpinGame self-healing — loadPlayers error preserve & seq race guard, Already joined recovery, userCoins=0 clickable Join, createSession auto-join handling, and same-ID initialSession sync', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SpinGame,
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
    const origGetChannels = supabase.getChannels;
    const origWarn = console.warn;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const warnLogs = [];
    console.warn = (...args) => {
      warnLogs.push(args.map(String).join(' '));
    };

    try {
      // (a) loadPlayers transient error/throw preserves Seat #1, and stale out-of-order response is discarded
      let realtimePlayersCb = null;
      const sessA = {
        id: 'spin-1013-a',
        room_id: 'room-1013-a',
        created_by: 'host-a',
        status: 'waiting',
        max_players: 2,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const seat1A = {
        id: 'p-1013-1',
        session_id: 'spin-1013-a',
        user_id: 'host-a',
        seat_number: 1,
        name: 'Hamada ااا',
        avatar_url: 'https://cdn.example.com/hamada.jpg',
      };
      const seat2A = {
        id: 'p-1013-2',
        session_id: 'spin-1013-a',
        user_id: 'guest-a',
        seat_number: 2,
        name: 'Queen Egypt',
        avatar_url: 'https://cdn.example.com/queen.jpg',
      };

      let playersReadMode = 'seat1';
      let resolveSlowRead = null;

      supabase.getChannels = () => [];
      supabase.removeChannel = () => Promise.resolve('ok');
      supabase.channel = (topic) => ({
        subTopic: topic,
        topic: `realtime:${topic}`,
        on(type, filter, cb) {
          if (type === 'postgres_changes' && filter?.table === 'room_spin_players') {
            realtimePlayersCb = cb;
          }
          return this;
        },
        subscribe() {
          return this;
        },
        unsubscribe() {
          return Promise.resolve('ok');
        },
      });
      supabase.rpc = async (fn) => {
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: sessA, players: [seat1A] }, error: null };
        }
        return { data: null, error: null };
      };
      supabase.from = (table) => {
        const builder = {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          order() { return this; },
          limit() { return this; },
          maybeSingle: async () => ({ data: sessA, error: null }),
          then(resolve, reject) {
            if (table !== 'room_spin_players') {
              return Promise.resolve({ data: [], error: null }).then(resolve, reject);
            }
            if (playersReadMode === 'error') {
              return Promise.resolve({ data: null, error: { message: 'transient 502' } }).then(resolve, reject);
            }
            if (playersReadMode === 'throw') {
              return Promise.reject(new Error('network reset')).then(resolve, reject);
            }
            if (playersReadMode === 'slow-empty') {
              const p = new Promise((res) => {
                resolveSlowRead = res;
              });
              return p.then(resolve, reject);
            }
            if (playersReadMode === 'two-players') {
              return Promise.resolve({ data: [seat1A, seat2A], error: null }).then(resolve, reject);
            }
            return Promise.resolve({ data: [seat1A], error: null }).then(resolve, reject);
          },
        };
        return builder;
      };

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1013-load-players',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-1013-a',
              user: { id: 'host-a', name: 'Hamada ااا', avatar_url: seat1A.avatar_url },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      assert.equal(typeof realtimePlayersCb, 'function', 'SpinGame must subscribe to room_spin_players realtime');
      assert.ok(host.textContent.includes('1 / 2'), 'Initial snapshot must show 1 / 2');
      assert.ok(host.textContent.includes('Hamada'), 'Initial snapshot must show Seat #1 Hamada');

      // Transient DB read error must preserve Seat #1 (never wipe to 0 / 2)
      playersReadMode = 'error';
      await act(async () => {
        realtimePlayersCb({});
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.ok(host.textContent.includes('1 / 2'), 'Transient loadPlayers error must preserve 1 / 2');
      assert.ok(host.textContent.includes('Hamada'), 'Transient loadPlayers error must preserve Seat #1');

      // Thrown exception in loadPlayers must also preserve Seat #1
      playersReadMode = 'throw';
      await act(async () => {
        realtimePlayersCb({});
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.ok(host.textContent.includes('1 / 2'), 'loadPlayers throw must preserve 1 / 2');
      assert.ok(host.textContent.includes('Hamada'), 'loadPlayers throw must preserve Seat #1');

      // Out-of-order race: req #1 is slow and resolves with stale [], req #2 finishes first with [seat1A, seat2A]
      playersReadMode = 'slow-empty';
      await act(async () => {
        realtimePlayersCb({});
        await new Promise((r) => setTimeout(r, 10));
      });
      assert.equal(typeof resolveSlowRead, 'function', 'Slow loadPlayers request #1 must be in flight');

      playersReadMode = 'two-players';
      await act(async () => {
        realtimePlayersCb({});
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.ok(host.textContent.includes('2 / 2'), 'Newer loadPlayers request #2 must update UI to 2 / 2');
      assert.ok(host.textContent.includes('Queen Egypt'), 'Newer loadPlayers request #2 must render Seat #2');

      // Now settle stale slow request #1 with empty [] -> MUST be discarded!
      await act(async () => {
        resolveSlowRead({ data: [], error: null });
        await new Promise((r) => setTimeout(r, 25));
      });
      assert.ok(host.textContent.includes('2 / 2'), 'Stale out-of-order loadPlayers response must NOT overwrite 2 / 2');
      assert.ok(host.textContent.includes('Hamada') && host.textContent.includes('Queen Egypt'), 'Both players must remain intact after stale loadPlayers settles');

      // (b) + (c) Join button stays clickable when userCoins === 0, and joinSession self-heals on 'Already joined'
      const sessB = {
        id: 'spin-1013-b',
        room_id: 'room-1013-b',
        created_by: 'host-b',
        status: 'waiting',
        max_players: 2,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const seat1B = {
        id: 'p-1013-b1',
        session_id: 'spin-1013-b',
        user_id: 'host-b',
        seat_number: 1,
        name: 'Hamada ااا',
        avatar_url: 'https://cdn.example.com/hamada.jpg',
      };
      const joinRpcCallsB = [];

      supabase.rpc = async (fn, params) => {
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: sessB, players: [] }, error: null };
        }
        if (fn === 'join_spin_session') {
          joinRpcCallsB.push(params);
          return { data: { success: false, error: 'Already joined' }, error: null };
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
        maybeSingle: async () => ({ data: sessB, error: null }),
        then: (cb) =>
          cb({
            data: table === 'room_spin_players' ? [seat1B] : [],
            error: null,
          }),
      });

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1013-already-joined-zero-coins',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-1013-b',
              user: { id: 'host-b', name: 'Hamada ااا', avatar_url: seat1B.avatar_url },
              canModerate: true,
              staffPractice: false,
              userCoins: 0,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });

      const isBtnDisabled = (el) => Boolean(el?.disabled || el?.hasAttribute('disabled'));
      const joinBtnZero = host.querySelector('[data-testid="spin-game-join-btn"]');
      assert.ok(joinBtnZero, 'Join button must render when session shows 0/2 players');
      assert.equal(
        isBtnDisabled(joinBtnZero),
        false,
        'Join button MUST remain clickable when userCoins === 0 (pre-hydration wallet)'
      );

      // Click Join with userCoins === 0 -> RPC returns 'Already joined' -> self-heals Seat #1 cleanly without alert!
      await act(async () => {
        joinBtnZero.click();
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.equal(
        joinRpcCallsB.length,
        1,
        'joinSession must call server join_spin_session authoritatively when userCoins === 0'
      );
      assert.equal(
        host.querySelector('[role="alert"]'),
        null,
        'Already joined self-heal must NOT surface an error alert'
      );
      assert.ok(host.textContent.includes('1 / 2'), 'Already joined self-heal must recover 1 / 2 into UI');
      assert.ok(host.textContent.includes('Hamada'), 'Already joined self-heal must recover Seat #1 player');
      assert.ok(
        host.textContent.includes(enJson.s2.spinGame.leaveAndRefund),
        'Recovered Seat #1 must render Leave & Refund button'
      );

      // Positive hydrated balance strictly below entry_cost MUST disable Join button
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1013-low-positive-coins',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-1013-b',
              user: { id: 'host-b', name: 'Hamada ااا' },
              canModerate: false,
              staffPractice: false,
              userCoins: 50,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });
      const joinBtnLow = host.querySelector('[data-testid="spin-game-join-btn"]');
      assert.ok(joinBtnLow, 'Join button must render for unjoined player');
      assert.equal(
        isBtnDisabled(joinBtnLow),
        true,
        'Join button must disable when hydrated userCoins > 0 and userCoins < entry_cost'
      );
      const joinCallsBeforeLowClick = joinRpcCallsB.length;
      await act(async () => {
        joinBtnLow.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      assert.equal(
        joinRpcCallsB.length,
        joinCallsBeforeLowClick,
        'Disabled low-coins Join button must not invoke join_spin_session RPC when 0 < userCoins < entry_cost'
      );

      // (d) createSession auto-join: 'Already joined' hydrates Seat #1, while other failures surface errorMsg cleanly
      let autoJoinBehavior = 'already-joined';
      const createdSessD1 = {
        id: 'spin-1013-d1',
        room_id: 'room-1013-d',
        created_by: 'host-d',
        status: 'waiting',
        max_players: 4,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const seat1D1 = {
        id: 'p-1013-d1',
        session_id: 'spin-1013-d1',
        user_id: 'host-d',
        seat_number: 1,
        name: 'CreatorD',
        avatar_url: null,
      };
      supabase.rpc = async (fn, params) => {
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: null, players: [] }, error: null };
        }
        if (fn === 'create_spin_session') {
          return {
            data: { ...createdSessD1, id: autoJoinBehavior === 'already-joined' ? 'spin-1013-d1' : 'spin-1013-d2', max_players: params.p_max_players, entry_cost: params.p_entry_cost },
            error: null,
          };
        }
        if (fn === 'join_spin_session') {
          if (autoJoinBehavior === 'already-joined') {
            return { data: { success: false, error: 'Already joined' }, error: null };
          }
          return { data: { success: false, error: 'Not enough coins' }, error: null };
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
        maybeSingle: async () => ({ data: null, error: null }),
        then: (cb) =>
          cb({
            data: table === 'room_spin_players' && autoJoinBehavior === 'already-joined' ? [seat1D1] : [],
            error: null,
          }),
      });

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1013-create-already-joined',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-1013-d',
              user: { id: 'host-d', name: 'CreatorD' },
              canModerate: true,
              staffPractice: false,
              userCoins: 5000,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      const createBtnD1 = [...host.querySelectorAll('button')].find((b) =>
        /create/i.test(b.textContent || '')
      );
      assert.ok(createBtnD1);
      await act(async () => {
        createBtnD1.click();
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(host.textContent.includes('1 / 4'), 'createSession with Already joined auto-join must still hydrate Seat #1');
      assert.ok(host.textContent.includes('CreatorD'), 'createSession Already joined must show creator name on Seat #1');
      assert.equal(host.querySelector('[role="alert"]'), null, 'createSession Already joined must not show error alert');

      // Now verify non-Already-joined auto-join failure surfaces errorMsg cleanly
      autoJoinBehavior = 'insufficient';
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SpinGame, {
              key: 'p1013-create-join-fail',
              open: true,
              roomJoined: true,
              onClose: () => {},
              roomId: 'room-1013-d',
              user: { id: 'host-d', name: 'CreatorD' },
              canModerate: true,
              staffPractice: false,
              userCoins: 0,
              inlineStage: true,
              minimized: false,
            })
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      const createBtnD2 = [...host.querySelectorAll('button')].find((b) =>
        /create/i.test(b.textContent || '')
      );
      assert.ok(createBtnD2);
      await act(async () => {
        createBtnD2.click();
        await new Promise((r) => setTimeout(r, 35));
      });
      const alertD2 = host.querySelector('[role="alert"]');
      assert.ok(alertD2 && alertD2.textContent.includes('Not enough coins'), 'createSession auto-join failure must surface errorMsg cleanly instead of swallowing');

      // (e) initialSession same-ID status transition syncs via commitSession
      const sessEWaiting = {
        id: 'spin-1013-e',
        room_id: 'room-1013-e',
        created_by: 'host-e',
        status: 'waiting',
        max_players: 2,
        entry_cost: 100,
        is_staff_practice: false,
      };
      const playersE = [
        { id: 'pe-1', session_id: 'spin-1013-e', user_id: 'host-e', seat_number: 1, name: 'HostE', avatar_url: null },
        { id: 'pe-2', session_id: 'spin-1013-e', user_id: 'guest-e', seat_number: 2, name: 'GuestE', avatar_url: null },
      ];
      supabase.rpc = async (fn) => {
        if (fn === 'get_room_spin_snapshot') {
          return { data: { session: sessEWaiting, players: playersE }, error: null };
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
        maybeSingle: async () => ({ data: sessEWaiting, error: null }),
        then: (cb) => cb({ data: table === 'room_spin_players' ? playersE : [], error: null }),
      });

      const renderSessionE = async (initSess) => {
        await act(async () => {
          root.render(
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(SpinGame, {
                key: 'p1013-same-id-sync',
                open: true,
                roomJoined: true,
                onClose: () => {},
                roomId: 'room-1013-e',
                user: { id: 'host-e', name: 'HostE' },
                canModerate: true,
                staffPractice: false,
                userCoins: 5000,
                initialSession: initSess,
                inlineStage: true,
                minimized: false,
              })
            )
          );
        });
      };

      await renderSessionE(sessEWaiting);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.ok(host.querySelector('[data-testid="spin-game-start-btn"]'), 'Waiting session must expose start button');

      await renderSessionE({
        ...sessEWaiting,
        status: 'spinning',
        selected_winner_id: 'host-e',
        started_at: new Date().toISOString(),
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 35));
      });
      assert.equal(
        host.querySelector('[data-testid="spin-game-start-btn"]'),
        null,
        'Same-ID initialSession status update to spinning must sync via commitSession and hide waiting controls'
      );
    } finally {
      console.warn = origWarn;
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      supabase.getChannels = origGetChannels;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });
});

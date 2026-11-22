import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-trivia-bundle.mjs');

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
  const matches = value.match(/\{\{[^}]+\}\}|\{[a-zA-Z0-9_]+\}/g) || [];
  return [...new Set(matches)].sort();
}

function installMiniDom() {
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    location: globalThis.location,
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
    addEventListener(type, fn, opts) {
      const capture = Boolean(typeof opts === 'boolean' ? opts : opts?.capture);
      const list = this._listeners.get(type) || [];
      list.push({ fn, capture });
      this._listeners.set(type, list);
    }
    removeEventListener(type, fn, opts) {
      const capture = Boolean(typeof opts === 'boolean' ? opts : opts?.capture);
      const list = this._listeners.get(type) || [];
      this._listeners.set(type, list.filter((x) => !(x.fn === fn && x.capture === capture)));
    }
    dispatchEvent(evt) {
      const ev = typeof evt === 'string' ? { type: evt, target: this } : { target: this, ...evt };
      ev.preventDefault = ev.preventDefault || (() => {});
      ev.stopPropagation = ev.stopPropagation || (() => {});
      const ancestors = [];
      let p = this.parentNode;
      while (p) { ancestors.push(p); p = p.parentNode; }
      for (let i = ancestors.length - 1; i >= 0; i -= 1) {
        for (const entry of [...(ancestors[i]._listeners.get(ev.type) || [])]) {
          if (entry.capture) entry.fn.call(ancestors[i], ev);
        }
      }
      for (const entry of [...(this._listeners.get(ev.type) || [])]) {
        entry.fn.call(this, ev);
      }
      if (ev.bubbles !== false) {
        for (let i = 0; i < ancestors.length; i += 1) {
          for (const entry of [...(ancestors[i]._listeners.get(ev.type) || [])]) {
            if (!entry.capture) entry.fn.call(ancestors[i], ev);
          }
        }
      }
      return true;
    }
  }

  function matchesSimpleSelector(el, sel) {
    const trimmed = String(sel || '').trim();
    if (trimmed.startsWith('#')) {
      return el.id === trimmed.slice(1);
    }
    const attrMatch = trimmed.match(/^([a-zA-Z0-9_-]+)?((?:\[[a-zA-Z0-9_-]+(?:=["'][^"']*["'])?\])+)$/);
    if (attrMatch) {
      const [, tag, attrsChunk] = attrMatch;
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      const parts = [...attrsChunk.matchAll(/\[([a-zA-Z0-9_-]+)(?:=["']([^"']*)["'])?\]/g)];
      return parts.every(([, attr, val]) => (val !== undefined ? el.getAttribute(attr) === val : el.hasAttribute(attr)));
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
      this._value = '';
      this.type = '';
      this.checked = false;
      this.disabled = false;
      this.scrollLeft = 0;
      this.scrollWidth = 320;
      this.clientWidth = 320;
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = String(v ?? '');
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'type') this.type = String(v);
      if (k === 'value') this._value = String(v);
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
      const parts = String(sel || '').trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) return [];
      const findMatches = (root, simpleSel) => {
        const out = [];
        const walk = (n) => {
          for (const c of n.childNodes) {
            if (c.nodeType === 1) {
              if (matchesSimpleSelector(c, simpleSel)) out.push(c);
              walk(c);
            }
          }
        };
        walk(root);
        return out;
      };
      let current = findMatches(this, parts[0]);
      for (let i = 1; i < parts.length; i += 1) {
        const nextSet = new Set();
        for (const el of current) {
          for (const m of findMatches(el, parts[i])) nextSet.add(m);
        }
        current = [...nextSet];
      }
      return current;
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
  doc.oninput = null;
  doc.onchange = null;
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
  globalThis.location = { search: '', pathname: '/', hash: '', href: 'http://localhost/' };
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

function setInputValue(ReactDomInputSetterOwner, inputEl, value) {
  const prevVal = inputEl.value;
  const nativeSetter = Object.getOwnPropertyDescriptor(
    ReactDomInputSetterOwner || Object.getPrototypeOf(inputEl),
    'value'
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(inputEl, String(value));
  } else {
    inputEl.value = String(value);
  }
  if (inputEl._valueTracker?.setValue) {
    inputEl._valueTracker.setValue(prevVal);
  }
  inputEl.dispatchEvent({ type: 'input', bubbles: true, target: inputEl });
  inputEl.dispatchEvent({ type: 'change', bubbles: true, target: inputEl });
}

let bundle;

before(async () => {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const envShim = {
    name: 'phase10-trivia-env-shim',
    setup(b) {
      b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({
        path: 'phase10-trivia-supa-shim',
        namespace: 'phase10-trivia-supa-shim',
      }));
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-trivia-lottie-shim',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-trivia-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-trivia-supa-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-trivia-lottie-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-trivia-auth-shim' }, () => ({
        contents: `
          import React, { createContext, useContext } from 'react';
          const AuthContext = createContext({});
          export const useAuth = () => globalThis.__PHASE10_TRIVIA_TEST_AUTH__ || useContext(AuthContext);
          export function AuthProvider({ children }) {
            return React.createElement(AuthContext.Provider, { value: globalThis.__PHASE10_TRIVIA_TEST_AUTH__ || {} }, children);
          }
        `,
        loader: 'js',
      }));
      b.onResolve({ filter: /^(https:\/\/deno\.land\/|npm:@supabase\/)/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-trivia-deno-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-trivia-deno-shim' }, () => ({
        contents: `
          export const serve = () => {};
          export const createClient = () => ({});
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
    export { default as TriviaGameIcon } from './src/components/games/TriviaGameIcon.jsx';
    export * as triviaSoundEngine from './src/components/games/triviaSoundEngine.js';
    export { default as TriviaGame } from './src/components/room/TriviaGame.jsx';
    export { TriviaQuestionFrame, TriviaOptionFrame, TriviaCenterTimerOrb } from './src/components/games/TriviaStudioFrames.jsx';
    export { default as ArcadeTriviaDirectory } from './src/components/games/ArcadeTriviaDirectory.jsx';
    export { default as GamesArcadePage } from './src/pages/GamesArcadePage.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as HomeGamesShelf } from './src/components/home/HomeGamesShelf.jsx';
    export { default as ClassicStudioTools } from './src/components/broadcast/ClassicStudioTools.jsx';
    export { GiftAudioProvider } from './src/contexts/GiftAudioContext.jsx';
    export { loadHomeGamesShowcase } from './src/lib/homeApi.js';
    export { listLiveTriviaHosts } from './src/lib/gamesArcadeService.js';
    export { detectPromptLanguage } from './supabase/functions/quick-worker/index.ts';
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
    define: {
      'import.meta.env.MODE': '"test"',
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
    },
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });

  const preDom = installMiniDom();
  try {
    bundle = await import(`file:///${BUNDLE_PATH.replace(/\\/g, '/')}?t=${Date.now()}`);
  } finally {
    preDom.restore();
  }
});

after(() => {
  try {
    fs.rmSync(BUNDLE_PATH, { force: true });
  } catch {
    // non-fatal cleanup
  }
});

describe('Phase 10.19 — Trivia Dash Studio, Broadcast, Paid AI & Live Directory', { concurrency: 1 }, () => {
  test('1. Static zero-regression & security audit across Trivia UI, Broadcast, Arcade, LiveRoomPage, SQL migration & Edge Function', () => {
    const strictTriviaFiles = [
      'src/components/games/TriviaGameIcon.jsx',
      'src/components/games/TriviaStudioFrames.jsx',
      'src/components/games/triviaSoundEngine.js',
      'src/components/room/TriviaGame.jsx',
      'src/components/games/ArcadeTriviaDirectory.jsx',
      'src/components/home/HomeGamesShelf.jsx',
      'src/components/broadcast/ClassicStudioTools.jsx',
      'src/pages/BroadcastPage.jsx',
      'src/pages/BroadcastDirectory.jsx',
      'src/pages/RoomsLobby.jsx',
    ];

    const forbiddenPatterns = [
      '<canvas',
      '<filter',
      'shadowBlur',
      'backdrop-blur',
      'blur-3xl',
      'blur-md',
      'animate-bounce',
      'kromboLogo',
    ];

    for (const relPath of strictTriviaFiles) {
      const src = readRepoFile(relPath);
      for (const token of forbiddenPatterns) {
        assert.equal(src.includes(token), false, `${relPath} must NOT contain ${token}`);
      }
      assert.doesNotMatch(src, /\bwindow\.alert\s*\(/, `${relPath} must NOT call window.alert()`);
      assert.doesNotMatch(src, /\bwindow\.confirm\s*\(/, `${relPath} must NOT call window.confirm()`);
    }

    // Check GamesArcadePage Trivia sections specifically (pre-existing Invite modal uses backdrop-blur-sm)
    const arcadeSrc = readRepoFile('src/pages/GamesArcadePage.jsx');
    const triviaCardIdx = arcadeSrc.indexOf('data-testid="arcade-game-card-trivia"');
    const triviaThemeIdx = arcadeSrc.indexOf('data-testid="arcade-theme-bg-trivia"');
    assert.ok(triviaCardIdx > 0 && triviaThemeIdx > 0, 'GamesArcadePage must render Trivia cover card and theme bg');
    const triviaArcadeSnippets = [
      arcadeSrc.slice(triviaCardIdx - 100, triviaCardIdx + 2400),
      arcadeSrc.slice(triviaThemeIdx - 100, triviaThemeIdx + 900),
    ];
    for (const snip of triviaArcadeSnippets) {
      for (const token of forbiddenPatterns) {
        assert.equal(snip.includes(token), false, `GamesArcadePage Trivia section must NOT contain ${token}`);
      }
    }
    assert.doesNotMatch(arcadeSrc, /\bwindow\.alert\s*\(/);
    assert.doesNotMatch(arcadeSrc, /\bwindow\.confirm\s*\(/);

    // Check LiveRoomPage preserves <TriviaGame key="trivia:..." canModerate={canManageRoomGames} />
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    assert.match(
      liveRoomSrc,
      /<TriviaGame\b[^>]*key=\{`trivia:[^`]+`\}[\s\S]*?canModerate=\{canManageRoomGames\}/,
      'LiveRoomPage must preserve <TriviaGame key="trivia:..." canModerate={canManageRoomGames}>'
    );
    assert.match(liveRoomSrc, /TriviaGameIcon/);

    // Check Broadcast & Rooms deep-link preservation
    const roomsLobbySrc = readRepoFile('src/pages/RoomsLobby.jsx');
    const broadcastDirSrc = readRepoFile('src/pages/BroadcastDirectory.jsx');
    const broadcastPageSrc = readRepoFile('src/pages/BroadcastPage.jsx');
    assert.match(roomsLobbySrc, /nextGameParam\s*===\s*'trivia'/);
    assert.match(roomsLobbySrc, /\?game=trivia&create=1/);
    assert.match(broadcastDirSrc, /nextGame\s*===\s*'trivia'/);
    assert.match(broadcastDirSrc, /\?game=trivia&create=1/);
    assert.match(broadcastPageSrc, /surface="broadcast"/);
    assert.match(broadcastPageSrc, /broadcast-trivia-live-pill/);

    // Check migration security invariants: NO GRANT SELECT on room_trivia_questions or room_trivia_players.answers
    const migSql = readRepoFile('supabase/migrations/20261122040000_phase10_19_trivia_dash_broadcast_ai_speed_and_directory.sql');
    assert.doesNotMatch(migSql, /GRANT\s+SELECT\b[^;]*\broom_trivia_questions\b/i, 'Migration must NEVER grant SELECT on room_trivia_questions');
    assert.doesNotMatch(migSql, /GRANT\s+SELECT\s*\([^)]*\banswers\b[^)]*\)\s*ON\s+(?:public\.)?room_trivia_players/i, 'Migration must NEVER grant SELECT on room_trivia_players.answers');
    assert.match(migSql, /REVOKE\s+SELECT\s+ON\s+public\.room_trivia_questions\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
    assert.match(migSql, /REVOKE\s+SELECT\s*\(answers\)\s+ON\s+public\.room_trivia_players\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
    assert.match(migSql, /ai_requires_paid_session/);
    assert.match(migSql, /v_platform_fee\s*:=\s*v_total_coins\s*\*\s*5\s*\/\s*100/);
    assert.match(migSql, /v_host_fee\s*:=\s*v_total_coins\s*\*\s*5\s*\/\s*100/);
    assert.match(migSql, /famo_private\.cleanup_broadcast_trivia/);
    assert.match(migSql, /CREATE OR REPLACE FUNCTION public\.list_live_trivia_hosts/);
    assert.match(migSql, /SELECT\s+famo_competitions\.require_staff_policy\(\)/i);

    // Check Phase 10.20 migration & quick-worker entry-cost multiples + prompt language preservation
    const mig20Sql = readRepoFile('supabase/migrations/20261122130000_phase10_20_trivia_entry_cost_multiples.sql');
    assert.match(mig20Sql, /invalid_entry_cost_multiple/);
    assert.match(mig20Sql, /p_entry_cost\s+IN\s*\(\s*0\s*,\s*100\s*,\s*200\s*,\s*500\s*\)/i);
    assert.match(mig20Sql, /p_entry_cost\s*>=\s*1000\s+AND\s+\(p_entry_cost\s*%\s*1000\)\s*=\s*0/i);
    assert.match(mig20Sql, /ai_requires_paid_session/);
    assert.match(mig20Sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.create_trivia_session/i);
    assert.match(mig20Sql, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.create_trivia_session[\s\S]*TO\s+authenticated/i);
    assert.match(mig20Sql, /SELECT\s+famo_competitions\.require_staff_policy\(\)/i);

    // Check quick-worker edge function: paid-only AI gate, no VIP gate, batch max 15, exclude_questions, multiples, prompt-language preservation
    const workerSrc = readRepoFile('supabase/functions/quick-worker/index.ts');
    assert.match(workerSrc, /paid_contest_required/);
    assert.match(workerSrc, /invalid_entry_cost_multiple/);
    assert.match(workerSrc, /export\s+function\s+detectPromptLanguage/);
    assert.match(workerSrc, /fallback_language/);
    assert.doesNotMatch(workerSrc, /target_language/, 'quick-worker must NEVER override prompt language with target_language');
    assert.match(workerSrc, /MAX_QUESTION_COUNT\s*=\s*15/);
    assert.match(workerSrc, /exclude_questions/);
    assert.match(workerSrc, /is_blocked/);
    assert.doesNotMatch(workerSrc, /is_vip|vip_number/i, 'AI generator must NOT enforce any VIP gate');
  });

  test('2. TriviaGameIcon renders pure SVG without <filter>/<img> & triviaSoundEngine safely manages mute + 7 cues with 1 singleton AudioContext', async () => {
    const dom = installMiniDom();
    const { React, renderToStaticMarkup, TriviaGameIcon, triviaSoundEngine } = bundle;

    try {
      const iconHtml = renderToStaticMarkup(React.createElement(TriviaGameIcon, { size: 72, live: true }));
      assert.match(iconHtml, /data-testid="trivia-game-icon"/);
      assert.match(iconHtml, /<svg\b/);
      assert.equal(iconHtml.includes('<filter'), false, 'TriviaGameIcon must NEVER include <filter>');
      assert.equal(iconHtml.includes('<img'), false, 'TriviaGameIcon must NEVER include <img>');
      assert.match(iconHtml, /bg-emerald-400/);

      // Sound engine mock tracking AudioContext count and oscillator calls
      let ctxCreatedCount = 0;
      let oscStartCount = 0;
      const masterGainHistory = [];

      class MockAudioContext {
        constructor() {
          ctxCreatedCount += 1;
          this.state = 'suspended';
          this.currentTime = 1.0;
          this.destination = { node: 'dest' };
        }
        resume() {
          this.state = 'running';
          return Promise.resolve();
        }
        createGain() {
          const g = {
            gain: {
              setValueAtTime: (val) => masterGainHistory.push(val),
              linearRampToValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
          };
          return g;
        }
        createOscillator() {
          return {
            type: 'sine',
            frequency: {
              setValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
            start: () => { oscStartCount += 1; },
            stop: () => {},
          };
        }
      }

      globalThis.AudioContext = MockAudioContext;
      globalThis.webkitAudioContext = MockAudioContext;

      // Muted state suppresses all 7 cues
      assert.equal(triviaSoundEngine.setTriviaMuted(true), true);
      assert.equal(triviaSoundEngine.getTriviaMuted(), true);
      assert.equal(globalThis.localStorage.getItem('famo_trivia_muted'), '1');

      triviaSoundEngine.playQuestionEnter();
      triviaSoundEngine.playLockAnswer();
      triviaSoundEngine.playCountdownTick();
      triviaSoundEngine.playTimeout();
      triviaSoundEngine.playCorrect(3);
      triviaSoundEngine.playWrong();
      triviaSoundEngine.playFanfare();
      assert.equal(oscStartCount, 0, 'Muted triviaSoundEngine must emit zero oscillator tones');

      // Unmuted state plays all 7 cues through a single singleton AudioContext
      assert.equal(triviaSoundEngine.setTriviaMuted(false), false);
      assert.equal(triviaSoundEngine.getTriviaMuted(), false);
      assert.equal(globalThis.localStorage.getItem('famo_trivia_muted'), '0');

      triviaSoundEngine.playQuestionEnter();
      triviaSoundEngine.playLockAnswer();
      triviaSoundEngine.playCountdownTick();
      triviaSoundEngine.playTimeout();
      triviaSoundEngine.playCorrect(4);
      triviaSoundEngine.playWrong();
      triviaSoundEngine.playFanfare();

      assert.equal(ctxCreatedCount, 1, 'triviaSoundEngine must create exactly 1 singleton AudioContext across all 7 cues');
      assert.ok(oscStartCount >= 14, `All 7 cues must synthesize tones cleanly (got ${oscStartCount})`);
      assert.ok(masterGainHistory.some((v) => v > 0.05 && v <= 0.25), 'Master gain must be gentle and broadcast-friendly');
    } finally {
      dom.restore();
    }
  });

  test('3. TriviaGame Setup: Free locks AI, Paid unlocks AI even when isVIP=false, multi-batch 15+15=30 Replace/Append + dedup, passes p_used_ai: true', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, initReactI18next, i18next, TriviaGame, supabase } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origInvoke = supabase.functions.invoke;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    const invokeCalls = [];
    const rpcCalls = [];
    let batchStep = 0;

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });

    supabase.functions.invoke = async (fn, opts) => {
      invokeCalls.push({ fn, body: opts?.body });
      batchStep += 1;
      const count = Number(opts?.body?.count || 1);
      if (batchStep === 1) {
        return {
          data: {
            questions: Array.from({ length: count }, (_, idx) => ({
              question_text: `Space Q${idx + 1}`,
              option_a: 'Mars',
              option_b: 'Venus',
              option_c: 'Jupiter',
              option_d: 'Saturn',
              correct_answer: 'C',
            })),
          },
          error: null,
        };
      }
      if (batchStep === 2) {
        // Return 1 intentional duplicate of Space Q1 + 14 new -> forces dedup + 3rd batch for remaining 1!
        const items = [
          {
            question_text: 'Space Q1', // duplicate!
            option_a: 'Mars',
            option_b: 'Venus',
            option_c: 'Jupiter',
            option_d: 'Saturn',
            correct_answer: 'C',
          },
          ...Array.from({ length: count - 1 }, (_, idx) => ({
            question_text: `Space Q${16 + idx}`,
            option_a: 'Alpha',
            option_b: 'Beta',
            option_c: 'Gamma',
            option_d: 'Delta',
            correct_answer: 'B',
          })),
        ];
        return { data: { questions: items }, error: null };
      }
      if (batchStep === 3) {
        return {
          data: {
            questions: [
              {
                question_text: 'Space Q30',
                option_a: 'One',
                option_b: 'Two',
                option_c: 'Three',
                option_d: 'Four',
                correct_answer: 'A',
              },
            ],
          },
          error: null,
        };
      }
      return {
        data: {
          questions: Array.from({ length: count }, (_, idx) => ({
            question_text: `Append Q${batchStep}-${idx + 1}`,
            option_a: 'A1',
            option_b: 'B1',
            option_c: 'C1',
            option_d: 'D1',
            correct_answer: 'D',
          })),
        },
        error: null,
      };
    };

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_trivia_snapshot') {
        return {
          data: {
            server_time: new Date().toISOString(),
            session: null,
            players: [],
            teams: [],
            current_question: null,
            my_answer: null,
            revealed_correct_answer: null,
            question_stats: { answered_count: 0, total_players: 0, all_answered: false, distribution: null },
          },
          error: null,
        };
      }
      if (fn === 'create_trivia_session') {
        return {
          data: {
            success: true,
            session: {
              id: 'trivia-paid-1',
              room_id: params.p_room_id,
              entry_cost: params.p_entry_cost,
              time_per_question: params.p_time_per_question,
              points_per_question: params.p_points_per_question,
              total_questions: params.p_questions.length,
              mode: params.p_mode,
              status: 'waiting',
              used_ai: params.p_used_ai,
              topic_label: params.p_topic_label,
            },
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
            React.createElement(TriviaGame, {
              open: true,
              inlineStage: true,
              roomId: 'room-ai-1',
              user: { id: 'u-nonvip', name: 'Host' },
              canModerate: true,
              isVIP: false,
              userCoins: 10000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      // 1. Free (0) locks AI even for moderator
      assert.ok(host.querySelector('[data-testid="trivia-ai-paid-only-notice"]'), 'Free stake must show trivia-ai-paid-only-notice');
      assert.equal(host.querySelector('[data-testid="trivia-ai-generate-btn"]').disabled, true, 'AI generate button must be disabled at 0 entry');

      // 2. Paid (500) unlocks AI even when isVIP: false
      await act(async () => { host.querySelector('[data-testid="trivia-entry-cost-500"]').click(); });
      assert.equal(host.querySelector('[data-testid="trivia-ai-paid-only-notice"]'), null, 'Paid stake (500) must unlock AI even with isVIP: false');

      const topicInput = host.querySelector('[data-testid="trivia-ai-topic-input"]');
      const countInput = host.querySelector('[data-testid="trivia-ai-count-input"]');
      await act(async () => { setInputValue(null, topicInput, 'Space Astronomy'); });
      await act(async () => { setInputValue(null, countInput, '30'); });

      const genBtn = host.querySelector('[data-testid="trivia-ai-generate-btn"]');
      assert.equal(genBtn.disabled, false, 'Paid AI generate button must unlock for non-VIP host');

      // 3. Replace mode batch generation (15 + 15 with dedup -> 30 unique questions)
      await act(async () => { genBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

      assert.equal(invokeCalls[0].fn, 'quick-worker');
      assert.equal(invokeCalls[0].body.count, 15);
      assert.equal(invokeCalls[0].body.entry_cost, 500);
      assert.equal(invokeCalls[1].body.count, 15);
      assert.ok(invokeCalls[1].body.exclude_questions.includes('Space Q1'), '2nd batch must pass exclude_questions from 1st batch');
      assert.equal(invokeCalls[2].body.count, 1, 'Deduplicated duplicate triggers final batch of 1 to reach 30');
      assert.match(host.querySelector('[data-testid="trivia-ai-progress"]').textContent, /30\/30/);

      // 4. Append mode adds unique questions without overwriting existing 30
      await act(async () => { setInputValue(null, countInput, '2'); });
      await act(async () => { host.querySelector('[data-testid="trivia-ai-append-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.ok(host.textContent.includes('32'), 'Append mode must extend question list to 32');

      // 5. Reverting to Free (0) blocks submit with AI questions
      await act(async () => { host.querySelector('[data-testid="trivia-entry-cost-0"]').click(); });
      assert.equal(host.querySelector('[data-testid="trivia-create-btn"]').disabled, true, 'Cannot submit AI questions under Free (0) entry');

      // 6. Switch back to 500 and submit -> passes p_used_ai: true
      await act(async () => { host.querySelector('[data-testid="trivia-entry-cost-500"]').click(); });
      await act(async () => { host.querySelector('[data-testid="trivia-create-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const createCall = rpcCalls.find((c) => c.fn === 'create_trivia_session');
      assert.ok(createCall, 'create_trivia_session RPC must be invoked');
      assert.equal(createCall.params.p_entry_cost, 500);
      assert.equal(createCall.params.p_used_ai, true);
      assert.equal(createCall.params.p_questions.length, 32);
      assert.equal(createCall.params.p_room_id, 'room-ai-1');
      assert.equal(createCall.params.p_broadcast_id, null);
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.functions.invoke = origInvoke;
      supabase.channel = origChannel;
      supabase.getChannels = origGetChannels;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('4. TriviaGame Active Question (Speed Bonus + Streak + Distribution), Spectator Mode, Smart Host Advance, Persistent Podium & Broadcast Surface', async () => {
    const dom = installMiniDom();
    const { React, act, createRoot, I18nextProvider, initReactI18next, i18next, TriviaGame, supabase } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    const rpcCalls = [];
    const nowIso = new Date().toISOString();

    let activeSnapshot = {
      server_time: nowIso,
      session: {
        id: 'sess-active-1',
        room_id: 'room-active-1',
        host_surface: 'room',
        entry_cost: 500,
        time_per_question: 20,
        points_per_question: 100,
        current_question: 1,
        total_questions: 2,
        question_started_at: nowIso,
        mode: 'solo',
        status: 'active',
        topic_label: 'Champions Quiz',
      },
      players: [
        { id: 'tp1', session_id: 'sess-active-1', user_id: 'u1', seat_number: 1, score: 0, total_time_ms: 0, name: 'HostPlayer', answered_current: false, correct_count: 0, wrong_count: 0, streak: 0 },
        { id: 'tp2', session_id: 'sess-active-1', user_id: 'u2', seat_number: 2, score: 0, total_time_ms: 0, name: 'Rival', answered_current: false, correct_count: 0, wrong_count: 0, streak: 0 },
      ],
      teams: [],
      current_question: {
        id: 'q1',
        question_order: 1,
        question_text: 'Which planet is known as the Red Planet?',
        option_a: 'Venus',
        option_b: 'Mars',
        option_c: 'Saturn',
        option_d: 'Mercury',
      },
      my_answer: null,
      revealed_correct_answer: null,
      question_stats: { answered_count: 0, total_players: 2, all_answered: false, distribution: null },
    };

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_trivia_snapshot') {
        return { data: activeSnapshot, error: null };
      }
      if (fn === 'submit_trivia_answer') {
        activeSnapshot = {
          ...activeSnapshot,
          players: [
            { ...activeSnapshot.players[0], score: 122, total_time_ms: 1400, answered_current: true, correct_count: 1, streak: 2 },
            { ...activeSnapshot.players[1], score: 110, total_time_ms: 3500, answered_current: true, correct_count: 1, streak: 1 },
          ],
          my_answer: { q: 1, a: params.p_answer, correct: true, base_points: 100, speed_bonus: 22, points: 122, streak: 2 },
          revealed_correct_answer: 'B',
          question_stats: {
            answered_count: 2,
            total_players: 2,
            all_answered: true,
            distribution: { A: 0, B: 2, C: 0, D: 0 },
          },
        };
        return {
          data: {
            success: true,
            is_correct: true,
            correct_answer: 'B',
            base_points: 100,
            speed_bonus: 22,
            points: 122,
            streak: 2,
            time_ms: 1400,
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
      // 1. Active participant + Host controls
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'active-host',
              open: true,
              inlineStage: true,
              roomId: 'room-active-1',
              user: { id: 'u1', name: 'HostPlayer' },
              canModerate: true,
              userCoins: 5000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const qCard = host.querySelector('[data-testid="trivia-question-card"]');
      const optA = host.querySelector('[data-testid="trivia-option-A"]');
      const optB = host.querySelector('[data-testid="trivia-option-B"]');
      const optC = host.querySelector('[data-testid="trivia-option-C"]');
      const optD = host.querySelector('[data-testid="trivia-option-D"]');
      assert.ok(qCard && optA && optB && optC && optD, 'Question card and all 4 options must render');
      assert.equal(qCard.contains(optA), false, 'High-contrast question card must be separate from option cards');
      assert.equal(host.querySelector('[data-testid="trivia-spectator-banner"]'), null, 'Joined player must not see spectator banner');
      assert.equal(host.querySelector('[data-testid="trivia-next-btn"]').disabled, true, 'Next button stays disabled before all_answered/timeout');

      // Answer Option B -> unlocks speed_bonus, streak, distribution bars, and smart early advance
      await act(async () => { optB.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const feedback = host.querySelector('[data-testid="trivia-answer-feedback"]');
      assert.ok(feedback, 'Answer feedback must render after answer submission');
      assert.ok(feedback.textContent.includes('+100') && feedback.textContent.includes('+22') && feedback.textContent.includes('2'), 'Feedback must display base points, speed bonus, and streak');
      assert.ok(host.querySelector('[data-testid="trivia-option-B"]').textContent.includes('100%'), 'Distribution percentage must render on revealed option');
      assert.equal(host.querySelector('[data-testid="trivia-next-btn"]').disabled, false, 'Host Next button must enable immediately when all_answered=true');

      // 2. Late-joiner Spectator Mode
      const submitCallsBeforeSpectator = rpcCalls.filter((c) => c.fn === 'submit_trivia_answer').length;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'active-spectator',
              open: true,
              inlineStage: true,
              roomId: 'room-active-1',
              user: { id: 'u-late', name: 'Spectator' },
              canModerate: false,
              userCoins: 5000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      assert.ok(host.querySelector('[data-testid="trivia-spectator-banner"]'), 'Late-joiner must see spectator banner');
      for (const letter of ['A', 'B', 'C', 'D']) {
        assert.equal(host.querySelector(`[data-testid="trivia-option-${letter}"]`).disabled, true, `Spectator option ${letter} must be disabled`);
      }
      await act(async () => { host.querySelector('[data-testid="trivia-option-A"]').click(); });
      assert.equal(rpcCalls.filter((c) => c.fn === 'submit_trivia_answer').length, submitCallsBeforeSpectator, 'Spectator clicks must not submit answers');

      // 3. Persistent Result Podium with Host Share + Close + New Round
      activeSnapshot = {
        ...activeSnapshot,
        session: {
          ...activeSnapshot.session,
          status: 'finished',
          winner_id: 'u1',
          winner_coins: 900,
          host_fee: 50,
          total_pool: 1000,
        },
      };
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'finished-podium',
              open: true,
              inlineStage: true,
              roomId: 'room-active-1',
              user: { id: 'u1', name: 'HostPlayer' },
              canModerate: true,
              userCoins: 5950,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const podium = host.querySelector('[data-testid="trivia-result-podium"]');
      assert.ok(podium, 'Persistent trivia-result-podium must render');
      assert.ok(podium.textContent.includes('900') && podium.textContent.includes('50'), 'Podium must show winner (900) and host share (50)');
      assert.ok(host.querySelector('[data-testid="trivia-close-result-btn"]'));
      assert.ok(host.querySelector('[data-testid="trivia-new-round-btn"]'));

      await act(async () => { host.querySelector('[data-testid="trivia-new-round-btn"]').click(); });
      assert.ok(host.querySelector('[data-testid="trivia-setup-stage"]'), 'New Round button must return host to setup stage');

      // 4. Broadcast surface + minimize pill
      activeSnapshot = {
        ...activeSnapshot,
        session: {
          ...activeSnapshot.session,
          id: 'sess-bc-1',
          room_id: null,
          broadcast_id: 'bc-1',
          host_surface: 'broadcast',
          status: 'active',
        },
        my_answer: null,
        revealed_correct_answer: null,
      };
      let minimizedState = false;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'broadcast-surface',
              open: true,
              surface: 'broadcast',
              broadcastId: 'bc-1',
              inlineStage: true,
              minimized: false,
              onMinimizeChange: (val) => { minimizedState = val; },
              user: { id: 'u1', name: 'Broadcaster' },
              canModerate: true,
              userCoins: 5950,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const bcStage = host.querySelector('[data-testid="trivia-game-stage"]');
      assert.equal(bcStage?.getAttribute('data-surface'), 'broadcast');
      assert.ok(bcStage?.className.includes('max-h-[62dvh]'), 'Broadcast surface must dock cleanly inside max-h-[62dvh]');
      assert.ok(rpcCalls.some((c) => c.fn === 'get_trivia_snapshot' && c.params.p_broadcast_id === 'bc-1' && c.params.p_room_id === null));

      await act(async () => { host.querySelector('[data-testid="trivia-minimize-btn"]').click(); });
      assert.equal(minimizedState, true);

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'broadcast-surface',
              open: true,
              surface: 'broadcast',
              broadcastId: 'bc-1',
              inlineStage: true,
              minimized: true,
              onMinimizeChange: (val) => { minimizedState = val; },
              user: { id: 'u1', name: 'Broadcaster' },
              canModerate: true,
              userCoins: 5950,
              onClose: () => {},
            })
          )
        );
      });
      const pill = host.querySelector('[data-testid="trivia-minimized-pill"]');
      assert.ok(pill && pill.querySelector('[data-testid="trivia-game-icon"]'), 'Broadcast minimized pill must show TriviaGameIcon');
      await act(async () => { host.querySelector('[data-testid="trivia-expand-btn"]').click(); });
      assert.equal(minimizedState, false);
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.getChannels = origGetChannels;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('5. GamesArcadePage 4-card hub, ArcadeTriviaDirectory live rooms/broadcasts & deep-links, HomeGamesShelf, GamesLobby & ClassicStudioTools', async () => {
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
      GamesArcadePage,
      ArcadeTriviaDirectory,
      HomeGamesShelf,
      GamesLobby,
      ClassicStudioTools,
      GiftAudioProvider,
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
    const prevAuth = globalThis.__PHASE10_TRIVIA_TEST_AUTH__;

    let directoryResponse = {
      server_time: new Date().toISOString(),
      sessions: [
        {
          id: 't-room-1',
          surface: 'room',
          room_id: 'room-live-1',
          title: 'Champions Voice Trivia',
          topic_label: 'World History',
          status: 'active',
          current_question: 3,
          total_questions: 10,
          entry_cost: 200,
          player_count: 8,
          host_name: 'Nadia',
        },
        {
          id: 't-bc-1',
          surface: 'broadcast',
          broadcast_id: 'bc-live-1',
          channel_id: 'ch-live-1',
          title: 'Friday Live Quiz Show',
          topic_label: 'Cinema',
          status: 'waiting',
          current_question: 0,
          total_questions: 15,
          entry_cost: 0,
          player_count: 14,
          host_name: 'Tariq',
        },
      ],
      my_room: null,
      my_broadcast: null,
    };

    supabase.rpc = async (fn) => {
      if (fn === 'list_live_trivia_hosts') return { data: directoryResponse, error: null };
      if (fn === 'list_arcade_spin_lobby' || fn === 'list_arcade_race_lobby' || fn === 'list_arcade_ludo_lobby') {
        return { data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null }, error: null };
      }
      if (fn === 'get_games_arcade_leaderboard') return { data: [], error: null };
      if (fn === 'get_active_room_games_summary') return { data: [], error: null };
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: { coins: 4000 }, error: null }),
      single: async () => ({ data: { coins: 4000 }, error: null }),
      then: (cb) => cb({ data: [], count: 0, error: null }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => Promise.resolve('ok');
    globalThis.__PHASE10_TRIVIA_TEST_AUTH__ = {
      user: { id: 'u-1', name: 'Tester' },
      session: { user: { id: 'u-1' } },
      loading: false,
      isHydrating: false,
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      // 1. GamesArcadePage 4-card hub -> opens Trivia directory stage
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-hub-4', initialEntries: ['/games'] },
            React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const grid = host.querySelector('[data-testid="arcade-games-grid"]');
      assert.ok(grid && grid.className.includes('sm:grid-cols-3'), 'Arcade hub grid must use 3-column 2-row responsive grid for 6 games');
      for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
        assert.ok(grid.querySelector(`[data-testid="arcade-game-card-${g}"]`), `Arcade hub must render ${g} card`);
      }
      assert.ok(grid.querySelector('[data-testid="arcade-game-card-trivia"] [data-testid="trivia-game-icon"]'), 'Trivia card must render TriviaGameIcon');

      await act(async () => { host.querySelector('[data-testid="arcade-game-card-trivia"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-trivia"]'));
      assert.ok(host.querySelector('[data-testid="arcade-game-themed-stage"][data-game="trivia"]'));
      assert.ok(host.querySelector('[data-testid="arcade-trivia-directory"]'));
      assert.equal(host.querySelectorAll('[data-testid="arcade-trivia-host-card"]').length, 2, 'Directory must render both Voice Room and Live Video hosts');

      // 2. Host Launcher deep links when my_room=null & my_broadcast=null
      let currentRoute = '/';
      function RouteProbe() {
        const loc = useLocation();
        currentRoute = `${loc.pathname}${loc.search}`;
        return null;
      }

      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'dir-room-link', initialEntries: ['/games?game=trivia'] },
            React.createElement(
              I18nextProvider,
              { i18n: i18nInst },
              React.createElement(React.Fragment, null, React.createElement(ArcadeTriviaDirectory), React.createElement(RouteProbe))
            )
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      await act(async () => { host.querySelector('[data-testid="arcade-trivia-host-room-btn"]').click(); });
      assert.equal(currentRoute, '/rooms?create=1&nextGame=trivia');

      await act(async () => { host.querySelector('[data-testid="arcade-trivia-host-broadcast-btn"]').click(); });
      assert.equal(currentRoute, '/live?create=1&nextGame=trivia');

      const joinLinks = [...host.querySelectorAll('[data-testid="arcade-trivia-join-link"]')].map((a) => a.getAttribute('href'));
      assert.ok(joinLinks.includes('/rooms/room-live-1?game=trivia'));
      assert.ok(joinLinks.includes('/live/channel/ch-live-1?game=trivia'));

      // 3. HomeGamesShelf renders TriviaGameIcon + /games?game=trivia + trivia_host showcase
      const showcaseItems = await loadHomeGamesShowcase();
      const triviaEntry = showcaseItems.find((x) => x.kind === 'game_entry' && x.game === 'trivia');
      assert.equal(triviaEntry?.open_count, 2);
      const shelfHtml = renderToStaticMarkup(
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
      const triviaCardMatch = shelfHtml.match(/<a[^>]*data-testid="home-games-card-game-trivia"[^>]*>[\s\S]*?<\/a>/);
      assert.ok(triviaCardMatch, 'HomeGamesShelf must render home-games-card-game-trivia');
      assert.match(triviaCardMatch[0], /href="\/games\?game=trivia"/);
      assert.match(triviaCardMatch[0], /data-testid="trivia-game-icon"/);

      // 4. GamesLobby renders TriviaGameIcon
      const lobbyHtml = renderToStaticMarkup(
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(GamesLobby, {
            open: true,
            canModerate: true,
            activeTriviaSession: { id: 't-room-1' },
            onClose: () => {},
          })
        )
      );
      assert.match(lobbyHtml, /data-testid="trivia-game-icon"/);

      // 5. ClassicStudioTools renders broadcast-open-trivia-btn & disables during PK
      const studioHtml = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(
              GiftAudioProvider,
              { surface: 'broadcast', contextId: 'bc-1', isHost: true, userId: 'u-1' },
              React.createElement(ClassicStudioTools, {
                state: { broadcast: { id: 'bc-1', host_away: false }, host: { avatar_url: null }, self: {} },
                userId: 'u-1',
                media: { status: 'connected', camera: true, mic: true, quality: 'good' },
                isHost: true,
                publisher: true,
                connected: true,
                onOpenTrivia: () => {},
                triviaActive: true,
                pkActive: true,
              })
            )
          )
        )
      );
      assert.match(studioHtml, /data-testid="broadcast-open-trivia-btn"[^>]*disabled/);
    } finally {
      globalThis.__PHASE10_TRIVIA_TEST_AUTH__ = prevAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('6. Full 21-locale parity & placeholder verification (including Phase 10.19 & Phase 10.20 phase10.trivia.* keys)', () => {
    const enObj = JSON.parse(readRepoFile('src/locales/en.json'));
    const arObj = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enLeaves = flattenLeaves(enObj);
    const arLeaves = flattenLeaves(arObj);

    assert.equal(enLeaves.size, arLeaves.size, `en.json (${enLeaves.size}) and ar.json (${arLeaves.size}) leaf counts must match`);

    const requiredTriviaKeys = [
      'phase10.arcade.triviaGameTitle',
      'phase10.homeShelf.triviaCardDesc',
      'phase10.trivia.aiPaidOnlyNotice',
      'phase10.trivia.aiReplaceBtn',
      'phase10.trivia.aiAppendBtn',
      'phase10.trivia.prizeSplitLabel',
      'phase10.trivia.winnerShareLabel',
      'phase10.trivia.hostShareLabel',
      'phase10.trivia.spectatorBanner',
      'phase10.trivia.speedBonusLabel',
      'phase10.trivia.streakLabel',
      'phase10.trivia.newRoundBtn',
      'phase10.trivia.closeResultBtn',
      'phase10.trivia.surfaceRoom',
      'phase10.trivia.surfaceBroadcast',
      'phase10.trivia.hostInRoomBtn',
      'phase10.trivia.hostInBroadcastBtn',
      'phase10.trivia.customStakeLabel',
      'phase10.trivia.customStakePlaceholder',
      'phase10.trivia.customStakeStepHint',
      'phase10.trivia.customStakeMultipleError',
      'phase10.trivia.snapToValidStake',
      'phase10.trivia.aiPromptLangHint',
    ];
    for (const reqKey of requiredTriviaKeys) {
      assert.ok(enLeaves.has(reqKey), `en.json missing ${reqKey}`);
      assert.ok(arLeaves.has(reqKey), `ar.json missing ${reqKey}`);
    }

    for (const loc of REQUIRED_LOCALES) {
      const obj = JSON.parse(readRepoFile(`src/locales/${loc}.json`));
      const leaves = flattenLeaves(obj);
      assert.equal(leaves.size, enLeaves.size, `${loc}.json leaf count (${leaves.size}) must match en.json (${enLeaves.size})`);
      for (const [k, enVal] of enLeaves.entries()) {
        assert.ok(leaves.has(k), `${loc}.json missing key ${k}`);
        const val = leaves.get(k);
        if (typeof enVal === 'string') {
          assert.equal(typeof val, 'string', `${loc}.json key ${k} must be a string`);
          assert.ok(val.trim().length > 0, `${loc}.json key ${k} must not be empty`);
          assert.deepEqual(
            extractPlaceholders(val),
            extractPlaceholders(enVal),
            `${loc}.json key ${k} placeholders mismatch`
          );
        }
      }
    }
  });

  test('7. Phase 10.20 — Custom 1,000-multiple entry cost, AI prompt-language preservation, sheer translucent stage & interlocking gold studio frames', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      TriviaGame,
      detectPromptLanguage,
      supabase,
    } = bundle;

    // 1. Verify quick-worker detectPromptLanguage keeps non-English prompts in their prompt language
    assert.equal(detectPromptLanguage('تاريخ كرة القدم'), 'Arabic');
    assert.equal(detectPromptLanguage('الفضاء والنجوم'), 'Arabic');
    assert.equal(detectPromptLanguage('تاریخ ایران باستان'), 'Persian');
    assert.equal(detectPromptLanguage('پاکستان کے مشہور شہر'), 'Urdu');
    assert.equal(detectPromptLanguage('Türkiye tarihi ve coğrafyası'), 'Turkish');
    assert.equal(detectPromptLanguage('Histoire de France'), 'French');
    assert.equal(detectPromptLanguage('Historia de España'), 'Spanish');
    assert.equal(detectPromptLanguage('Deutsche Geschichte'), 'German');
    assert.equal(detectPromptLanguage('日本の歴史'), 'Japanese');
    assert.equal(detectPromptLanguage('한국의 역사'), 'Korean');
    assert.equal(detectPromptLanguage('中国历史'), 'Chinese');
    assert.equal(detectPromptLanguage('История России'), 'Russian');
    assert.equal(detectPromptLanguage('Football in Arabic'), 'Arabic');
    assert.equal(detectPromptLanguage('2026'), null, 'Pure numeric topic returns null so fallback_language applies');

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origInvoke = supabase.functions.invoke;
    const origChannel = supabase.channel;
    const origGetChannels = supabase.getChannels;
    const origRemoveChannel = supabase.removeChannel;

    const invokeCalls = [];
    const rpcCalls = [];
    const nowIso = new Date().toISOString();
    let modeSnapshot = {
      server_time: nowIso,
      session: null,
      players: [],
      teams: [],
      current_question: null,
      my_answer: null,
      revealed_correct_answer: null,
      question_stats: { answered_count: 0, total_players: 0, all_answered: false, distribution: null },
    };

    supabase.getChannels = () => [];
    supabase.removeChannel = () => Promise.resolve('ok');
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      send() { return Promise.resolve('ok'); },
      unsubscribe() { return Promise.resolve('ok'); },
    });

    supabase.functions.invoke = async (fn, opts) => {
      invokeCalls.push({ fn, body: opts?.body });
      return {
        data: {
          questions: [
            {
              question_text: 'أي منتخب فاز بأول كأس عالم؟',
              option_a: 'البرازيل',
              option_b: 'أوروغواي',
              option_c: 'إيطاليا',
              option_d: 'الأرجنتين',
              correct_answer: 'B',
            },
          ],
        },
        error: null,
      };
    };

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_trivia_snapshot') {
        return { data: modeSnapshot, error: null };
      }
      if (fn === 'create_trivia_session') {
        return {
          data: {
            success: true,
            session: {
              id: 'trivia-p20-1',
              room_id: params.p_room_id,
              broadcast_id: params.p_broadcast_id,
              host_surface: params.p_broadcast_id ? 'broadcast' : 'room',
              entry_cost: params.p_entry_cost,
              time_per_question: params.p_time_per_question,
              points_per_question: params.p_points_per_question,
              total_questions: params.p_questions.length,
              mode: params.p_mode,
              status: 'waiting',
              used_ai: params.p_used_ai,
              topic_label: params.p_topic_label,
            },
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
      // 2. Setup stage under English UI: Custom 1,000-multiple validation + snap + +1,000 stepper + AI prompt language
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'p20-setup',
              open: true,
              inlineStage: true,
              roomId: 'room-p20-1',
              user: { id: 'u-host', name: 'Host' },
              canModerate: true,
              isVIP: false,
              userCoins: 25000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const customInput = host.querySelector('[data-testid="trivia-custom-cost-input"]');
      assert.ok(host.querySelector('[data-testid="trivia-custom-entry-cost"]'));
      assert.ok(customInput, 'trivia-custom-cost-input must render');
      assert.ok(host.querySelector('[data-testid="trivia-ai-prompt-lang-hint"]'));

      // Invalid non-multiple: 1005
      await act(async () => { setInputValue(null, customInput, '1005'); });
      assert.ok(host.querySelector('[data-testid="trivia-custom-cost-error"]'), '1005 must trigger trivia-custom-cost-error');
      assert.equal(host.querySelector('[data-testid="trivia-ai-generate-btn"]').disabled, true, 'Invalid custom stake 1005 must disable AI generation');
      assert.equal(host.querySelector('[data-testid="trivia-create-btn"]').disabled, true, 'Invalid custom stake 1005 must disable Create');

      // Invalid non-multiple: 1500
      await act(async () => { setInputValue(null, customInput, '1500'); });
      assert.ok(host.querySelector('[data-testid="trivia-custom-cost-error"]'), '1500 must trigger trivia-custom-cost-error');
      assert.equal(host.querySelector('[data-testid="trivia-ai-generate-btn"]').disabled, true, 'Invalid custom stake 1500 must disable AI generation');
      assert.equal(host.querySelector('[data-testid="trivia-create-btn"]').disabled, true, 'Invalid custom stake 1500 must disable Create');

      // Type 1005 then snap cleanly to 1000
      await act(async () => { setInputValue(null, customInput, '1005'); });
      const snapBtn = host.querySelector('[data-testid="trivia-custom-cost-snap"]');
      assert.ok(snapBtn, 'trivia-custom-cost-snap must render for invalid stake');
      await act(async () => { snapBtn.click(); });
      assert.equal(customInput.value, '1000', 'Snap button must snap 1005 cleanly to 1000');
      assert.equal(host.querySelector('[data-testid="trivia-custom-cost-error"]'), null, 'Error alert must clear after snap');
      assert.equal(host.querySelector('[data-testid="trivia-ai-paid-only-notice"]'), null, 'Paid AI must unlock at 1000');

      // Stepper +1000 -> 2000
      await act(async () => { host.querySelector('[data-testid="trivia-custom-cost-inc"]').click(); });
      assert.equal(customInput.value, '2000', '+1000 stepper must increment from 1000 to 2000');
      assert.equal(host.querySelector('[data-testid="trivia-custom-cost-error"]'), null);
      assert.equal(host.querySelector('[data-testid="trivia-create-btn"]').disabled, false);

      // English UI + Arabic topic -> invokes quick-worker with topic intact + fallback_language: 'en' (no language override)
      await act(async () => { setInputValue(null, host.querySelector('[data-testid="trivia-ai-topic-input"]'), 'تاريخ كرة القدم'); });
      await act(async () => { setInputValue(null, host.querySelector('[data-testid="trivia-ai-count-input"]'), '1'); });
      await act(async () => { host.querySelector('[data-testid="trivia-ai-generate-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      assert.equal(invokeCalls.length, 1);
      assert.equal(invokeCalls[0].fn, 'quick-worker');
      assert.equal(invokeCalls[0].body.topic, 'تاريخ كرة القدم');
      assert.equal(invokeCalls[0].body.entry_cost, 2000);
      assert.equal(invokeCalls[0].body.fallback_language, 'en');
      assert.equal(Object.prototype.hasOwnProperty.call(invokeCalls[0].body, 'language'), false, 'Client must NOT pass overriding language field');

      // Per-question regenerate also preserves fallback_language: 'en' and no overriding language
      const regenBtn = host.querySelectorAll('button').find((b) => b.textContent.includes('Regenerate (1)'));
      assert.ok(regenBtn, 'Per-question Regenerate (1) button must render');
      await act(async () => { regenBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      assert.equal(invokeCalls.length, 2);
      assert.equal(invokeCalls[1].body.fallback_language, 'en');
      assert.equal(Object.prototype.hasOwnProperty.call(invokeCalls[1].body, 'language'), false);

      // Submit Create Session -> passes p_entry_cost: 2000
      await act(async () => { host.querySelector('[data-testid="trivia-create-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const createCall = rpcCalls.find((c) => c.fn === 'create_trivia_session');
      assert.ok(createCall, 'create_trivia_session must be called');
      assert.equal(createCall.params.p_entry_cost, 2000);
      assert.equal(createCall.params.p_used_ai, true);

      // 3. Active Room Stage: Sheer bg-slate-950/[0.48] + Interlocking Gold Frames + Center Timer Orb
      modeSnapshot = {
        server_time: nowIso,
        session: {
          id: 'sess-p20-room',
          room_id: 'room-p20-1',
          broadcast_id: null,
          host_surface: 'room',
          entry_cost: 2000,
          time_per_question: 20,
          points_per_question: 100,
          current_question: 1,
          total_questions: 5,
          question_started_at: nowIso,
          mode: 'solo',
          status: 'active',
          topic_label: 'تاريخ كرة القدم',
        },
        players: [
          { id: 'tp1', session_id: 'sess-p20-room', user_id: 'u-host', seat_number: 1, score: 0, total_time_ms: 0, name: 'Host', answered_current: false, correct_count: 0, wrong_count: 0, streak: 0 },
        ],
        teams: [],
        current_question: {
          id: 'q-p20-1',
          question_order: 1,
          question_text: 'أي منتخب فاز بأول كأس عالم؟',
          option_a: 'البرازيل',
          option_b: 'أوروغواي',
          option_c: 'إيطاليا',
          option_d: 'الأرجنتين',
        },
        my_answer: null,
        revealed_correct_answer: null,
        question_stats: { answered_count: 0, total_players: 1, all_answered: false, distribution: null },
      };

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'p20-room-active',
              open: true,
              inlineStage: true,
              surface: 'room',
              roomId: 'room-p20-1',
              user: { id: 'u-host', name: 'Host' },
              canModerate: true,
              userCoins: 25000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const roomStage = host.querySelector('[data-testid="trivia-game-stage"]');
      assert.ok(roomStage?.className.includes('bg-slate-950/[0.48]'), 'Active room stage must use sheer bg-slate-950/[0.48]');
      assert.equal(roomStage?.className.includes('bg-slate-950/[0.92]'), false);
      assert.equal(roomStage?.className.includes('backdrop-blur'), false);
      assert.equal(host.querySelector('[data-testid="trivia-question-card"]')?.getAttribute('data-frame-style'), 'interlocking-gold');
      for (const letter of ['A', 'B', 'C', 'D']) {
        assert.equal(host.querySelector(`[data-testid="trivia-option-${letter}"]`)?.getAttribute('data-frame-style'), 'interlocking-gold');
      }
      const orb = host.querySelector('[data-testid="trivia-center-timer-orb"]');
      assert.ok(orb, 'trivia-center-timer-orb must render');
      assert.ok(orb.className.includes('pointer-events-none'), 'Center timer orb must be pointer-events-none');
      assert.equal(host.querySelectorAll('filter').length, 0, 'Studio SVG frames must NEVER contain <filter>');

      // 4. Active Broadcast Stage: Sheer bg-slate-950/[0.38] + Interlocking Gold Frames
      modeSnapshot = {
        ...modeSnapshot,
        session: {
          ...modeSnapshot.session,
          id: 'sess-p20-bc',
          room_id: null,
          broadcast_id: 'bc-p20-1',
          host_surface: 'broadcast',
        },
      };
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(TriviaGame, {
              key: 'p20-bc-active',
              open: true,
              inlineStage: true,
              surface: 'broadcast',
              broadcastId: 'bc-p20-1',
              user: { id: 'u-host', name: 'Host' },
              canModerate: true,
              userCoins: 25000,
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const bcStage = host.querySelector('[data-testid="trivia-game-stage"]');
      assert.ok(bcStage?.className.includes('bg-slate-950/[0.38]'), 'Active broadcast stage must use sheer bg-slate-950/[0.38]');
      assert.equal(bcStage?.className.includes('bg-slate-950/[0.92]'), false);
      assert.equal(bcStage?.className.includes('backdrop-blur'), false);
      assert.equal(host.querySelector('[data-testid="trivia-question-card"]')?.getAttribute('data-frame-style'), 'interlocking-gold');
      for (const letter of ['A', 'B', 'C', 'D']) {
        assert.equal(host.querySelector(`[data-testid="trivia-option-${letter}"]`)?.getAttribute('data-frame-style'), 'interlocking-gold');
      }
      assert.ok(host.querySelector('[data-testid="trivia-center-timer-orb"]'));
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.functions.invoke = origInvoke;
      supabase.channel = origChannel;
      supabase.getChannels = origGetChannels;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });
});

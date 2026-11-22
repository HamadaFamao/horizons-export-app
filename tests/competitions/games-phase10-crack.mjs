import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-crack-bundle.mjs');

const REQUIRED_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function stripJsComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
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

function collectSvgDefIds(markup) {
  return [...String(markup || '').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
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

  let alertCalls = 0;
  let confirmCalls = 0;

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
  globalThis.confirm = () => {
    confirmCalls += 1;
    throw new Error('window.confirm must never be used');
  };
  globalThis.alert = () => {
    alertCalls += 1;
    throw new Error('window.alert must never be used');
  };

  return {
    getAlertCalls: () => alertCalls,
    getConfirmCalls: () => confirmCalls,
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
    name: 'phase10-crack-env-shim',
    setup(b) {
      b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({
        path: 'phase10-crack-supa-shim',
        namespace: 'phase10-crack-supa-shim',
      }));
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-crack-lottie-shim',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-crack-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-crack-supa-shim' }, () => ({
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
              insert() { return this; },
              upsert() { return this; },
              eq() { return this; },
              neq() { return this; },
              gt() { return this; },
              gte() { return this; },
              lt() { return this; },
              lte() { return this; },
              not() { return this; },
              or() { return this; },
              in() { return this; },
              is() { return this; },
              contains() { return this; },
              filter() { return this; },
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-crack-lottie-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-crack-auth-shim' }, () => ({
        contents: `
          import React, { createContext, useContext } from 'react';
          const AuthContext = createContext({});
          export const useAuth = () => globalThis.__PHASE10_CRACK_TEST_AUTH__ || useContext(AuthContext);
          export function AuthProvider({ children }) {
            return React.createElement(AuthContext.Provider, { value: globalThis.__PHASE10_CRACK_TEST_AUTH__ || {} }, children);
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
    export * as crackPolicy from './src/lib/crackPolicy.js';
    export { default as CrackGameIcon } from './src/components/games/CrackGameIcon.jsx';
    export { default as CrackEggSvg } from './src/components/games/CrackEggSvg.jsx';
    export { default as CrackHammerSvg } from './src/components/games/CrackHammerSvg.jsx';
    export * as crackSoundEngine from './src/components/games/crackSoundEngine.js';
    export * as gameEventBanner from './src/lib/gameEventBanner.js';
    export { default as GiftActivityBanner } from './src/components/room/GiftActivityBanner.jsx';
    export { default as CrackGame } from './src/components/room/CrackGame.jsx';
    export { default as SlotGame } from './src/components/room/SlotGame.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as RoomChat } from './src/components/room/RoomChat.jsx';
    export { default as HomeGamesShelf } from './src/components/home/HomeGamesShelf.jsx';
    export { default as GamesArcadePage } from './src/pages/GamesArcadePage.jsx';
    export { loadHomeGamesShowcase } from './src/lib/homeApi.js';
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

describe('Phase 10.23 — Crack! (Egg & Hammer) Economy, Checkpoints, Bag Gifts & Dual-Surface Overhaul', { concurrency: 1 }, () => {
  test('1. Migration & Live SQL static audit, analytical + 120k Monte Carlo economic proof, broadcast isolation & forbidden-pattern audit', () => {
    const migPath = 'supabase/migrations/20261122180000_phase10_23_crack_overhaul_economy_checkpoints_gifts.sql';
    assert.equal(fs.existsSync(path.join(REPO_ROOT, migPath)), true, `${migPath} must exist`);
    const migSql = readRepoFile(migPath);

    assert.match(migSql, /\bBEGIN;/i);
    assert.match(migSql, /SET LOCAL lock_timeout = '5s';/i);
    assert.match(migSql, /NOTIFY pgrst,\s*'reload schema';/i);
    assert.match(migSql, /\bCOMMIT;/i);
    assert.match(migSql, /famo_competitions\.require_staff_policy\(\)/i);

    // 1a. Verify all 12 rebalanced crack_eggs rows in SQL
    const expectedEggs = [
      { order: 1, group: 'normal', cost: 100, win: 150, attempts: 1, prob: 0.56 },
      { order: 2, group: 'normal', cost: 150, win: 250, attempts: 2, prob: 0.50 },
      { order: 3, group: 'normal', cost: 200, win: 360, attempts: 2, prob: 0.47 },
      { order: 4, group: 'normal', cost: 300, win: 600, attempts: 2, prob: 0.42 },
      { order: 5, group: 'normal', cost: 500, win: 1100, attempts: 2, prob: 0.38 },
      { order: 6, group: 'bronze', cost: 800, win: 1920, attempts: 3, prob: 0.35 },
      { order: 7, group: 'bronze', cost: 1000, win: 2600, attempts: 3, prob: 0.32 },
      { order: 8, group: 'bronze', cost: 1500, win: 4200, attempts: 3, prob: 0.30 },
      { order: 9, group: 'silver', cost: 2000, win: 6000, attempts: 4, prob: 0.28 },
      { order: 10, group: 'silver', cost: 3000, win: 9600, attempts: 4, prob: 0.26 },
      { order: 11, group: 'silver', cost: 5000, win: 17000, attempts: 4, prob: 0.25 },
      { order: 12, group: 'gold', cost: 8000, win: 28800, attempts: 5, prob: 0.22 },
    ];

    for (const e of expectedEggs) {
      const rowRe = new RegExp(
        `\\(\\s*${e.order}\\s*,\\s*'${e.group}'\\s*,\\s*'[^']+'\\s*,\\s*${e.cost}\\s*,\\s*${e.win}\\s*,\\s*${e.attempts}\\s*,\\s*'#[0-9a-f]{6}'\\s*\\)`,
        'i'
      );
      assert.match(migSql, rowRe, `SQL migration missing egg #${e.order} (${e.group}, ${e.cost}/${e.win}/${e.attempts})`);
    }

    // 1b. Verify schema alterations, write REVOKEs & 3 bespoke Bag gifts
    assert.match(migSql, /crack_sessions_status_check[\s\S]*?'active'::text[\s\S]*?'finished'::text[\s\S]*?'reset'::text/i);
    assert.match(migSql, /ALTER TABLE public\.crack_sessions\s+ADD COLUMN IF NOT EXISTS room_id uuid/i);
    assert.match(migSql, /ALTER TABLE public\.crack_attempts\s+ADD COLUMN IF NOT EXISTS room_id uuid/i);
    assert.match(migSql, /ALTER TABLE public\.crack_attempts\s+ADD COLUMN IF NOT EXISTS gift_id bigint/i);
    assert.match(
      migSql,
      /REVOKE INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER\s+ON public\.crack_sessions,\s*public\.crack_attempts,\s*public\.crack_eggs\s+FROM PUBLIC,\s*anon,\s*authenticated/i
    );
    assert.match(
      migSql,
      /REVOKE INSERT\(%I\),\s*UPDATE\(%I\),\s*REFERENCES\(%I\)\s+ON public\.%I FROM PUBLIC,\s*anon,\s*authenticated/i
    );

    const expectedGifts = [
      { code: 'crack_golden_egg', nameEn: 'Golden Egg Relic', gems: 5000, icon: '/games/crack/golden-egg-relic.svg', mult: 1 },
      { code: 'crack_royal_hammer', nameEn: 'Royal Hammer', gems: 15000, icon: '/games/crack/royal-hammer.svg', mult: 3 },
      { code: 'crack_imperial_phoenix', nameEn: 'Imperial Phoenix Egg', gems: 50000, icon: '/games/crack/imperial-phoenix-egg.svg', mult: 10 },
    ];
    for (const g of expectedGifts) {
      const giftRe = new RegExp(
        `'${g.code}'\\s*,\\s*'${g.nameEn}'\\s*,\\s*'[^']+'\\s*,\\s*0\\s*,\\s*${g.gems}\\s*,\\s*0\\s*,\\s*true\\s*,\\s*'crack'[\\s\\S]*?'${g.icon.replace(/\//g, '\\/')}'`,
        'i'
      );
      assert.match(migSql, giftRe, `SQL migration missing bag_only crack gift ${g.code} (${g.gems} gems)`);
    }

    // 1c. Overload cleanup & all 4 RPC definitions + security posture
    for (const sig of [
      /DROP FUNCTION IF EXISTS public\.start_crack_session\(uuid,\s*integer\);/i,
      /DROP FUNCTION IF EXISTS public\.crack_egg\(uuid,\s*uuid\);/i,
      /DROP FUNCTION IF EXISTS public\.start_crack_session\(uuid,\s*integer,\s*uuid\);/i,
      /DROP FUNCTION IF EXISTS public\.crack_egg\(uuid,\s*uuid,\s*uuid\);/i,
      /DROP FUNCTION IF EXISTS public\.reset_crack_session\(uuid\);/i,
      /DROP FUNCTION IF EXISTS public\.get_crack_catalog\(\);/i,
    ]) {
      assert.match(migSql, sig, `Missing overload DROP guard: ${sig}`);
    }

    const catalogFn = migSql.match(/CREATE OR REPLACE FUNCTION public\.get_crack_catalog\(\)[\s\S]*?\$function\$;/i);
    const resetFn = migSql.match(/CREATE OR REPLACE FUNCTION public\.reset_crack_session\(p_user_id uuid\)[\s\S]*?\$function\$;/i);
    const startFn = migSql.match(/CREATE OR REPLACE FUNCTION public\.start_crack_session\([\s\S]*?\$function\$;/i);
    const crackFn = migSql.match(/CREATE OR REPLACE FUNCTION public\.crack_egg\([\s\S]*?\$function\$;/i);

    assert.ok(catalogFn, 'get_crack_catalog() must be defined');
    assert.ok(resetFn, 'reset_crack_session(uuid) must be defined');
    assert.ok(startFn, 'start_crack_session(uuid, integer, uuid) must be defined');
    assert.ok(crackFn, 'crack_egg(uuid, uuid, uuid) must be defined');

    for (const [name, fnMatch] of [
      ['get_crack_catalog', catalogFn[0]],
      ['reset_crack_session', resetFn[0]],
      ['start_crack_session', startFn[0]],
      ['crack_egg', crackFn[0]],
    ]) {
      assert.match(fnMatch, /SECURITY DEFINER/i, `${name} must be SECURITY DEFINER`);
      assert.match(fnMatch, /SET search_path TO 'public',\s*'pg_temp'/i, `${name} must pin search_path`);
    }

    assert.match(startFn[0], /p_room_id IS NOT NULL AND NOT coalesce\(public\.room_voice_access\(p_room_id\),\s*false\)/i);
    assert.match(crackFn[0], /p_room_id IS NOT NULL AND NOT coalesce\(public\.room_voice_access\(p_room_id\),\s*false\)/i);
    assert.doesNotMatch(startFn[0], /can_manage_live_room|owner_user_id|moderator|is_host/i);
    assert.doesNotMatch(crackFn[0], /can_manage_live_room|owner_user_id|moderator|is_host/i);

    for (const grantSig of [
      /REVOKE ALL ON FUNCTION public\.get_crack_catalog\(\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.get_crack_catalog\(\) TO authenticated;/i,
      /REVOKE ALL ON FUNCTION public\.reset_crack_session\(uuid\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.reset_crack_session\(uuid\) TO authenticated;/i,
      /REVOKE ALL ON FUNCTION public\.start_crack_session\(uuid,\s*integer,\s*uuid\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.start_crack_session\(uuid,\s*integer,\s*uuid\) TO authenticated;/i,
      /REVOKE ALL ON FUNCTION public\.crack_egg\(uuid,\s*uuid,\s*uuid\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.crack_egg\(uuid,\s*uuid,\s*uuid\) TO authenticated;/i,
    ]) {
      assert.match(migSql, grantSig, `Missing REVOKE/GRANT block: ${grantSig}`);
    }
    assert.doesNotMatch(migSql, /GRANT EXECUTE ON FUNCTION public\.(?:get_crack_catalog|reset_crack_session|start_crack_session|crack_egg)\([^)]*\) TO (?:anon|PUBLIC)/i);

    // Parse exact win probabilities & Egg #12 gift drop chance directly from crack_egg() SQL
    const sqlProbs = {};
    for (const m of crackFn[0].matchAll(/WHEN\s+(\d+)\s+THEN\s+(0\.\d+)/gi)) {
      sqlProbs[Number(m[1])] = Number(m[2]);
    }
    const dropChanceMatch = crackFn[0].match(/IF\s+random\(\)\s*<\s*(0\.\d+)\s+THEN\s+v_gift_code_target/i);
    assert.ok(dropChanceMatch, 'crack_egg must define Egg #12 gift drop probability');
    const sqlGiftDropProb = Number(dropChanceMatch[1]);
    assert.equal(sqlGiftDropProb, 0.35);

    const { CRACK_DEFAULT_EGGS, CRACK_GIFT_TIERS } = bundle.crackPolicy;
    assert.equal(CRACK_DEFAULT_EGGS.length, 12);

    // 1d. Analytical Face-Value RTP proof across ALL 12 eggs × ALL 3 multipliers (1, 3, 10)
    for (const egg of expectedEggs) {
      assert.equal(sqlProbs[egg.order], egg.prob, `SQL crack_egg win_prob mismatch on egg #${egg.order}`);
      const policyEgg = CRACK_DEFAULT_EGGS[egg.order - 1];
      assert.equal(policyEgg.egg_order, egg.order);
      assert.equal(policyEgg.group_name, egg.group);
      assert.equal(policyEgg.base_cost, egg.cost);
      assert.equal(policyEgg.base_win, egg.win);
      assert.equal(policyEgg.max_attempts, egg.attempts);
      assert.equal(policyEgg.win_prob, egg.prob);
      assert.equal(policyEgg.is_checkpoint, egg.order === 6 || egg.order === 9);

      for (const g of expectedGifts) {
        const mult = g.mult;
        const scaledCost = egg.cost * mult;
        const scaledWin = egg.win * mult;
        const expectedGiftGems = egg.order === 12 ? egg.prob * sqlGiftDropProb * g.gems : 0;
        const singleHitFaceRtp = (egg.prob * scaledWin + expectedGiftGems) / scaledCost;
        assert.ok(
          singleHitFaceRtp >= 0.83 && singleHitFaceRtp <= 0.855,
          `Egg #${egg.order} @ ×${mult} single-hit Face RTP ${(singleHitFaceRtp * 100).toFixed(4)}% must be in [83.0%, 85.5%]`
        );
      }
    }

    // 1e. Deterministic 120,000-strike full-run simulation with Checkpoints #6 & #9 and escalating attempts
    let prngState = 0x1023CAFE >>> 0;
    const nextRand = () => {
      prngState = (prngState + 0x6D2B79F5) >>> 0;
      let z = prngState;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };

    const MC_STRIKES = 120000;
    for (const g of expectedGifts) {
      const mult = g.mult;
      let eggIdx = 0;
      let attemptsLeft = expectedEggs[0].attempts;
      let totalSpent = 0;
      let totalCoinsWon = 0;
      let totalGiftGems = 0;
      let egg12Cracks = 0;
      let egg12Gifts = 0;
      let checkpointSaves = 0;

      for (let i = 0; i < MC_STRIKES; i += 1) {
        const cur = expectedEggs[eggIdx];
        totalSpent += cur.cost * mult;
        const r = nextRand();
        const giftR = nextRand();

        if (r < cur.prob) {
          totalCoinsWon += cur.win * mult;
          if (cur.order === 12) {
            egg12Cracks += 1;
            if (giftR < sqlGiftDropProb) {
              egg12Gifts += 1;
              totalGiftGems += g.gems;
            }
            eggIdx = 0;
            attemptsLeft = expectedEggs[0].attempts;
          } else {
            eggIdx += 1;
            attemptsLeft = expectedEggs[eggIdx].attempts;
          }
        } else {
          attemptsLeft -= 1;
          if (attemptsLeft <= 0) {
            const floor = cur.order >= 9 ? 9 : cur.order >= 6 ? 6 : 1;
            const targetOrder = Math.max(floor, cur.order - 1);
            assert.ok(targetOrder >= floor, `Checkpoint floor violated: order ${cur.order} -> ${targetOrder} < ${floor}`);
            if (cur.order === 6 || cur.order === 9) {
              assert.equal(targetOrder, cur.order, `Checkpoint #${cur.order} must never drop below floor`);
              checkpointSaves += 1;
            }
            eggIdx = targetOrder - 1;
            attemptsLeft = expectedEggs[eggIdx].attempts;
          }
        }
      }

      const combinedFaceRtp = (totalCoinsWon + totalGiftGems) / totalSpent;
      const recycle75Rtp = (totalCoinsWon + 0.75 * totalGiftGems) / totalSpent;
      const egg12GiftDropRate = egg12Gifts / egg12Cracks;

      assert.ok(checkpointSaves > 100, `Expected significant checkpoint #6/#9 saves in 120k strikes (got ${checkpointSaves})`);
      assert.ok(
        combinedFaceRtp >= 0.815 && combinedFaceRtp <= 0.86,
        `Tier ×${mult} Combined Face RTP (${(combinedFaceRtp * 100).toFixed(3)}%) must be in [81.5%, 86.0%]`
      );
      assert.ok(
        recycle75Rtp < 0.845,
        `Tier ×${mult} Recycle RTP @ 75% (${(recycle75Rtp * 100).toFixed(3)}%) must be < 84.5%`
      );
      assert.ok(
        egg12GiftDropRate >= 0.30 && egg12GiftDropRate <= 0.40,
        `Tier ×${mult} Egg #12 gift drop rate (${egg12GiftDropRate.toFixed(4)}) must be in [0.30, 0.40]`
      );
    }

    // 1f. Broadcast boundary isolation (0 diff, 0 Crack references)
    for (const bcFile of ['src/pages/BroadcastPage.jsx', 'src/pages/BroadcastPageLegacy.jsx']) {
      const bcSrc = readRepoFile(bcFile);
      assert.doesNotMatch(
        bcSrc,
        /\bCrackGame\b|\bcrackPolicy\b|\bCrackGameIcon\b|\bCrackEggSvg\b|\bCrackHammerSvg\b/,
        `${bcFile} must have ZERO Crack UI imports or references`
      );
    }
    const broadcastDiff = execSync('git diff -- src/pages/BroadcastPage.jsx src/pages/BroadcastPageLegacy.jsx', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    assert.equal(broadcastDiff.trim(), '', 'BroadcastPage.jsx & BroadcastPageLegacy.jsx must have ZERO git diff');

    // 1g. Forbidden patterns, React.useId(), and bespoke Gift SVG disk verification
    const crackFiles = [
      'src/lib/crackPolicy.js',
      'src/components/games/CrackGameIcon.jsx',
      'src/components/games/CrackEggSvg.jsx',
      'src/components/games/CrackHammerSvg.jsx',
      'src/components/games/crackSoundEngine.js',
      'src/components/room/CrackGame.jsx',
    ];
    const forbiddenTokens = [
      'backdrop-blur-',
      'blur-2xl',
      'blur-3xl',
      'animate-bounce',
      'filter: drop-shadow',
      '<filter',
      'feGaussianBlur',
    ];

    for (const relPath of crackFiles) {
      const raw = readRepoFile(relPath);
      const code = stripJsComments(raw);
      for (const tok of forbiddenTokens) {
        assert.equal(raw.includes(tok), false, `${relPath} must NOT contain ${tok}`);
      }
      assert.doesNotMatch(code, /\bwindow\.alert\b/, `${relPath} must NOT reference window.alert`);
      assert.doesNotMatch(code, /\bwindow\.confirm\b/, `${relPath} must NOT reference window.confirm`);
      assert.doesNotMatch(code, /\balert\s*\(/, `${relPath} must NOT call alert()`);
      assert.doesNotMatch(code, /\bconfirm\s*\(/, `${relPath} must NOT call confirm()`);
    }

    for (const svgComp of [
      'src/components/games/CrackGameIcon.jsx',
      'src/components/games/CrackEggSvg.jsx',
      'src/components/games/CrackHammerSvg.jsx',
    ]) {
      assert.match(readRepoFile(svgComp), /\bReact\.useId\(\)|\buseId\(\)/, `${svgComp} must use React.useId()`);
    }

    const arcadeSrc = readRepoFile('src/pages/GamesArcadePage.jsx');
    for (const marker of [
      'data-testid="arcade-theme-bg-crack"',
      'data-testid="arcade-game-card-crack"',
      'data-game="crack"',
    ]) {
      const idx = arcadeSrc.indexOf(marker);
      assert.ok(idx > 0, `GamesArcadePage.jsx must contain ${marker}`);
      const snip = arcadeSrc.slice(Math.max(0, idx - 120), idx + 2200);
      for (const tok of forbiddenTokens) {
        assert.equal(snip.includes(tok), false, `GamesArcadePage Crack section (${marker}) must NOT contain ${tok}`);
      }
    }

    for (const giftTier of Object.values(CRACK_GIFT_TIERS)) {
      const relAsset = giftTier.icon_url.replace(/^\//, '');
      const fullAsset = path.join(REPO_ROOT, 'public', relAsset);
      assert.equal(fs.existsSync(fullAsset), true, `Gift asset public/${relAsset} must exist on disk`);
      const svgRaw = fs.readFileSync(fullAsset, 'utf8');
      assert.match(svgRaw, /<svg[^>]+viewBox="0 0 96 96"/i);
      assert.equal(svgRaw.includes('<filter'), false, `public/${relAsset} must have ZERO <filter>`);
      assert.equal(svgRaw.includes('feGaussianBlur'), false, `public/${relAsset} must have ZERO feGaussianBlur`);
    }
  });

  test('2. Announcement policy & Cross-Game Event Banner (crackPolicy.js + gameEventBanner.js + GiftActivityBanner EN/AR)', async () => {
    const dom = installMiniDom();
    const {
      React,
      renderToStaticMarkup,
      I18nextProvider,
      initReactI18next,
      i18next,
      crackPolicy,
      gameEventBanner,
      GiftActivityBanner,
    } = bundle;

    const {
      evaluateCrackWinAnnouncements,
      isCrackCheckpoint,
      getCrackCheckpointFloor,
      computeCrackDamageStage,
      resolveCrackGiftName,
      resolveCrackTierGift,
    } = crackPolicy;

    const {
      isGameWinBanner,
      buildGameWinBanner,
      toGlobalBannerBroadcastPayload,
      fromGlobalBannerBroadcastPayload,
      formatBannerJumpMessage,
    } = gameEventBanner;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enI18n = i18next.createInstance();
    await enI18n.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson }, ar: { translation: arJson } },
    });
    const arI18n = i18next.createInstance();
    await arI18n.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: { ar: { translation: arJson }, en: { translation: enJson } },
    });

    const enT = enI18n.t.bind(enI18n);
    const arT = arI18n.t.bind(arI18n);

    const stripStyleTag = (html) =>
      html
        .replace(/<style>[\s\S]*?<\/style>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'");

    const renderBanner = (inst, largeGiftBanner) =>
      stripStyleTag(
        renderToStaticMarkup(
          React.createElement(
            I18nextProvider,
            { i18n: inst },
            React.createElement(GiftActivityBanner, { largeGiftBanner, onLargeGiftBannerClick: () => {} })
          )
        )
      );

    try {
      // 2a. Strict announcement thresholds
      assert.deepEqual(evaluateCrackWinAnnouncements({ cracked: false, winAmount: 60000, giftGems: 50000 }), {
        isWin: false,
        totalWinValue: 110000,
        shouldPostChat: false,
        shouldTriggerBanner: false,
        isGlobalBanner: false,
      });

      assert.deepEqual(evaluateCrackWinAnnouncements({ cracked: true, winAmount: 5000, giftGems: 0 }), {
        isWin: true,
        totalWinValue: 5000,
        shouldPostChat: true,
        shouldTriggerBanner: false,
        isGlobalBanner: false,
      });

      assert.deepEqual(evaluateCrackWinAnnouncements({ cracked: true, winAmount: 5001, giftGems: 0 }), {
        isWin: true,
        totalWinValue: 5001,
        shouldPostChat: true,
        shouldTriggerBanner: true,
        isGlobalBanner: false,
      });

      assert.deepEqual(
        evaluateCrackWinAnnouncements({
          cracked: true,
          winAmount: 45000,
          giftId: 137,
          giftName: 'Golden Egg Relic',
          giftGems: 5000,
        }),
        {
          isWin: true,
          totalWinValue: 50000,
          shouldPostChat: true,
          shouldTriggerBanner: true,
          isGlobalBanner: true,
        }
      );

      // Helper utilities
      assert.equal(isCrackCheckpoint(6), true);
      assert.equal(isCrackCheckpoint(9), true);
      assert.equal(isCrackCheckpoint(5), false);
      assert.equal(getCrackCheckpointFloor(1), 1);
      assert.equal(getCrackCheckpointFloor(6), 6);
      assert.equal(getCrackCheckpointFloor(8), 6);
      assert.equal(getCrackCheckpointFloor(9), 9);
      assert.equal(getCrackCheckpointFloor(12), 9);
      assert.equal(computeCrackDamageStage(5, 5), 0);
      assert.equal(computeCrackDamageStage(4, 5), 1);
      assert.equal(computeCrackDamageStage(1, 5), 4);
      assert.equal(computeCrackDamageStage(0, 5), 4);
      assert.equal(resolveCrackTierGift(3).code, 'crack_royal_hammer');
      assert.equal(resolveCrackTierGift(10).code, 'crack_imperial_phoenix');
      assert.equal(resolveCrackGiftName(enT, 'crack_golden_egg', 'Fallback'), 'Golden Egg Relic');
      assert.equal(resolveCrackGiftName(arT, 'crack_golden_egg', 'Fallback'), arJson.s2.crackGame.gifts.crack_golden_egg);

      // 2b. Cross-game banner rendering for Crack! coin-only (Egg #9) & Egg #12 coin + Bag gift in EN & AR
      const fmt = (n) => Number(n).toLocaleString();
      const crackVariants = [
        {
          id: 'crack-coin-only-egg9',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'crack',
              senderName: 'Nadia',
              senderAvatar: 'https://cdn.example.com/nadia.png',
              coinsWon: 18000,
              eggGroup: 'silver',
              eggOrder: 9,
              roomId: 'room-crack-egg9',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Nadia', reward: `🪙 ${fmt(18000)}`, game: '⚪ Crack! Egg #9' },
          expectedAr: { subject: 'Nadia', reward: `🪙 ${fmt(18000)}`, game: '⚪ كسر البيضة! بيضة رقم 9' },
        },
        {
          id: 'crack-egg12-golden-egg-relic',
          isGlobal: false,
          expectIconUrl: '/games/crack/golden-egg-relic.svg',
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'crack',
              senderName: 'Tariq',
              senderAvatar: 'https://cdn.example.com/tariq.png',
              coinsWon: 28800,
              eggGroup: 'gold',
              eggOrder: 12,
              giftCode: 'crack_golden_egg',
              giftName: 'Golden Egg Relic',
              giftIcon: '/games/crack/golden-egg-relic.svg',
              roomId: 'room-crack-egg12-t1',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Tariq', reward: `🪙 ${fmt(28800)} + Golden Egg Relic`, game: '🥇 Crack! Egg #12' },
          expectedAr: {
            subject: 'Tariq',
            reward: `🪙 ${fmt(28800)} + ${arJson.s2.crackGame.gifts.crack_golden_egg}`,
            game: '🥇 كسر البيضة! بيضة رقم 12',
          },
        },
        {
          id: 'crack-egg12-imperial-phoenix-global',
          isGlobal: true,
          expectIconUrl: '/games/crack/imperial-phoenix-egg.svg',
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'crack',
              senderName: 'Samira',
              senderAvatar: 'https://cdn.example.com/samira.png',
              coinsWon: 288000,
              eggGroup: 'gold',
              eggOrder: 12,
              giftCode: 'crack_imperial_phoenix',
              giftName: 'Imperial Phoenix Egg',
              giftIcon: '/games/crack/imperial-phoenix-egg.svg',
              roomId: 'room-crack-egg12-t10',
              isGlobal: true,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Samira', reward: `🪙 ${fmt(288000)} + Imperial Phoenix Egg`, game: '🥇 Crack! Egg #12' },
          expectedAr: {
            subject: 'Samira',
            reward: `🪙 ${fmt(288000)} + ${arJson.s2.crackGame.gifts.crack_imperial_phoenix}`,
            game: '🥇 كسر البيضة! بيضة رقم 12',
          },
        },
      ];

      for (const v of crackVariants) {
        for (const [lang, inst, tFn, exp] of [
          ['en', enI18n, enT, v.expectedEn],
          ['ar', arI18n, arT, v.expectedAr],
        ]) {
          const banner = v.build(tFn, lang);
          assert.equal(isGameWinBanner(banner), true);
          const bodyHtml = renderBanner(inst, banner);

          assert.match(bodyHtml, /data-banner-kind="game_win"/);
          assert.match(bodyHtml, /data-game-type="crack"/);
          assert.equal(bodyHtml.includes('🎁'), false, `${v.id} (${lang}) must have ZERO 🎁`);
          if (lang === 'en') {
            assert.ok(bodyHtml.includes('dir="ltr"'));
            assert.doesNotMatch(bodyHtml, /\bsent\b/i, `${v.id} EN must have ZERO "sent"`);
            assert.ok(bodyHtml.includes(`>${enJson.s2.roomCore.wonVerb}<`));
            assert.ok(bodyHtml.includes(`>${enJson.s2.roomCore.inGamePreposition}<`));
          } else {
            assert.ok(bodyHtml.includes('dir="rtl"'));
            assert.equal(bodyHtml.includes(arJson.s2.roomCore.sentVerb), false, `${v.id} AR must have ZERO "أرسل"`);
            assert.ok(bodyHtml.includes(`>${arJson.s2.roomCore.wonVerb}<`));
            assert.ok(bodyHtml.includes(`>${arJson.s2.roomCore.inGamePreposition}<`));
          }
          assert.ok(bodyHtml.includes(exp.subject), `${v.id} (${lang}) missing subject ${exp.subject}`);
          assert.ok(bodyHtml.includes(exp.reward), `${v.id} (${lang}) missing reward ${exp.reward}`);
          assert.ok(bodyHtml.includes(exp.game), `${v.id} (${lang}) missing game ${exp.game}`);
          if (v.expectIconUrl) {
            assert.ok(bodyHtml.includes(`src="${v.expectIconUrl}"`), `${v.id} (${lang}) missing icon ${v.expectIconUrl}`);
          }
        }
      }

      // Cross-language wire payload round-trip (AR sender -> EN receiver)
      const arBanner = crackVariants[1].build(arT, 'ar');
      const wire = JSON.parse(JSON.stringify(toGlobalBannerBroadcastPayload(arBanner)));
      const rx = fromGlobalBannerBroadcastPayload(wire);
      const rxText = renderBanner(enI18n, rx).replace(/<[^>]+>/g, '');
      assert.ok(rxText.includes(`🪙 ${fmt(28800)} + Golden Egg Relic`));
      assert.ok(rxText.includes('🥇 Crack! Egg #12'));
      assert.equal(rxText.includes(arJson.s2.crackGame.gifts.crack_golden_egg), false);
      assert.equal(
        formatBannerJumpMessage(enT, rx, 'en'),
        `Won 🪙 ${fmt(28800)} + Golden Egg Relic in 🥇 Crack! Egg #12`
      );
      assert.equal(
        formatBannerJumpMessage(arT, rx, 'ar'),
        `فاز بـ 🪙 ${fmt(28800)} + ${arJson.s2.crackGame.gifts.crack_golden_egg} في 🥇 كسر البيضة! بيضة رقم 12`
      );
    } finally {
      dom.restore();
    }
  });

  test('3. Component Kit (CrackGameIcon, CrackEggSvg, CrackHammerSvg, crackSoundEngine)', () => {
    const dom = installMiniDom();
    const {
      React,
      renderToStaticMarkup,
      CrackGameIcon,
      CrackEggSvg,
      CrackHammerSvg,
      crackSoundEngine,
    } = bundle;

    try {
      // 3a. Multiple CrackGameIcon instances -> unique SVG <defs> IDs + live dot + zero filters
      const iconsHtml = renderToStaticMarkup(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(CrackGameIcon, { size: 44, live: false }),
          React.createElement(CrackGameIcon, { size: 64, live: true })
        )
      );
      assert.equal((iconsHtml.match(/data-testid="crack-game-icon"/g) || []).length, 2);
      assert.equal(iconsHtml.includes('<filter'), false);
      assert.equal(iconsHtml.includes('filter:'), false);
      assert.match(iconsHtml, /bg-emerald-400/);
      assert.match(iconsHtml, /ring-amber-400\/85/);
      const iconIds = collectSvgDefIds(iconsHtml);
      assert.ok(iconIds.length >= 14);
      assert.equal(new Set(iconIds).size, iconIds.length, 'CrackGameIcon mounts must have unique SVG <defs> IDs');

      // 3b. CrackEggSvg across all 4 materials, stages 0..4, checkpoint shield & cracked split shells
      const materialMarkups = ['normal', 'bronze', 'silver', 'gold'].map((group) =>
        React.createElement(CrackEggSvg, { key: group, group, crackStage: 2, isCheckpoint: group === 'bronze', eggOrder: 6 })
      );
      const allMaterialsHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, ...materialMarkups));
      const eggIds = collectSvgDefIds(allMaterialsHtml);
      assert.ok(eggIds.length >= 24);
      assert.equal(new Set(eggIds).size, eggIds.length, 'CrackEggSvg mounts must have unique SVG <defs> IDs');
      assert.equal(allMaterialsHtml.includes('<filter'), false);
      for (const group of ['normal', 'bronze', 'silver', 'gold']) {
        assert.ok(allMaterialsHtml.includes(`data-group="${group}"`), `CrackEggSvg must render group ${group}`);
      }
      assert.match(allMaterialsHtml, /data-checkpoint-shield="true"/);
      assert.match(allMaterialsHtml, /data-royal-crown="true"/);

      // Monotonic progressive crack layers across stages 0..4
      for (let stage = 0; stage <= 4; stage += 1) {
        const html = renderToStaticMarkup(
          React.createElement(CrackEggSvg, { group: 'silver', crackStage: stage, state: 'idle', eggOrder: 9 })
        );
        const layers = [...html.matchAll(/data-crack-layer="(\d+)"/g)].map((m) => Number(m[1]));
        const expectedLayers = Array.from({ length: stage }, (_, idx) => idx + 1);
        assert.deepEqual(layers, expectedLayers, `Stage ${stage} must render crack layers ${JSON.stringify(expectedLayers)}`);
      }

      // Cracked state renders split shells & hides fracture lines
      const crackedHtml = renderToStaticMarkup(
        React.createElement(CrackEggSvg, { group: 'gold', crackStage: 4, state: 'cracked', eggOrder: 12 })
      );
      assert.match(crackedHtml, /data-state="cracked"/);
      assert.match(crackedHtml, /data-cracked-shell="true"/);
      assert.equal(crackedHtml.includes('data-crack-layer='), false);

      // 3c. CrackHammerSvg multiple mounts & states
      const hammersHtml = renderToStaticMarkup(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(CrackHammerSvg, { state: 'idle' }),
          React.createElement(CrackHammerSvg, { state: 'striking' }),
          React.createElement(CrackHammerSvg, { state: 'impact' })
        )
      );
      const hammerIds = collectSvgDefIds(hammersHtml);
      assert.ok(hammerIds.length >= 9);
      assert.equal(new Set(hammerIds).size, hammerIds.length, 'CrackHammerSvg mounts must have unique SVG <defs> IDs');
      assert.equal(hammersHtml.includes('<filter'), false);
      assert.equal((hammersHtml.match(/data-hammer-sparks="true"/g) || []).length, 2);

      // 3d. crackSoundEngine headless safety + MockAudioContext singleton & mute persistence
      crackSoundEngine.setCrackMuted(false);
      assert.equal(crackSoundEngine.isCrackMuted(), false);
      crackSoundEngine.playCrackStrike('normal');
      crackSoundEngine.playCrackFracture();
      crackSoundEngine.playCrackWin('gold');
      crackSoundEngine.playCrackRoyalVictory();
      crackSoundEngine.playCrackCheckpointSaved();
      crackSoundEngine.playCrackStepBack();

      let ctxCount = 0;
      let oscCount = 0;
      class MockAudioContext {
        constructor() {
          ctxCount += 1;
          this.state = 'suspended';
          this.currentTime = 1.0;
          this.destination = { node: 'dest' };
        }
        resume() {
          this.state = 'running';
          return Promise.resolve();
        }
        createGain() {
          return {
            gain: {
              setValueAtTime: () => {},
              linearRampToValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
          };
        }
        createOscillator() {
          return {
            type: 'sine',
            frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
            connect: () => {},
            start: () => { oscCount += 1; },
            stop: () => {},
          };
        }
      }
      globalThis.AudioContext = MockAudioContext;
      globalThis.webkitAudioContext = MockAudioContext;

      assert.equal(crackSoundEngine.setCrackMuted(true), true);
      assert.equal(crackSoundEngine.isCrackMuted(), true);
      assert.equal(globalThis.localStorage.getItem('famo_crack_muted'), '1');
      crackSoundEngine.playCrackStrike('gold');
      crackSoundEngine.playCrackFracture();
      crackSoundEngine.playCrackWin('gold');
      crackSoundEngine.playCrackRoyalVictory();
      crackSoundEngine.playCrackCheckpointSaved();
      crackSoundEngine.playCrackStepBack();
      assert.equal(oscCount, 0, 'Muted crackSoundEngine must schedule 0 oscillators');

      assert.equal(crackSoundEngine.setCrackMuted(false), false);
      assert.equal(crackSoundEngine.isCrackMuted(), false);
      assert.equal(globalThis.localStorage.getItem('famo_crack_muted'), '0');
      crackSoundEngine.playCrackStrike('bronze');
      crackSoundEngine.playCrackFracture();
      crackSoundEngine.playCrackWin('silver');
      crackSoundEngine.playCrackRoyalVictory();
      crackSoundEngine.playCrackCheckpointSaved();
      crackSoundEngine.playCrackStepBack();
      assert.equal(ctxCount, 1, 'crackSoundEngine must reuse 1 singleton AudioContext');
      assert.ok(oscCount >= 18, `Expected sound engine to schedule oscillators (got ${oscCount})`);
    } finally {
      dom.restore();
    }
  });

  test('4. CrackGame.jsx interactive dual-surface flows (Voice Room sheer stage, progressive cracks, checkpoints #6/#9, Royal Victory + Bag gift, two-step Switch Tier, minimize/restore, Paytable/Bag tabs, toggles, catalog fallback)', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      CrackGame,
      crackPolicy,
      supabase,
    } = bundle;

    const { CRACK_DEFAULT_EGGS, CRACK_GIFT_TIERS } = crackPolicy;
    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const rpcCalls = [];
    let catalogShouldFail = false;
    let bagItemsState = [
      {
        id: 'bag-egg-1',
        gift_code: 'crack_golden_egg',
        gift_name: 'Golden Egg Relic',
        gift_icon: '/games/crack/golden-egg-relic.svg',
        gems_awarded: 5000,
        quantity: 1,
      },
    ];

    let simState = null;
    let nextCrackOutcome = null;
    let mockWalletCoins = 120000;

    const resetSimState = (mult = 1) => {
      simState = {
        id: 'crack-sess-1',
        user_id: 'u-crack-visitor',
        multiplier: mult,
        current_egg_id: 1,
        attempts_left: CRACK_DEFAULT_EGGS[0].max_attempts,
        total_won: 0,
        total_spent: 0,
        status: 'active',
      };
    };

    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      order() { return this; },
      limit() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: null }),
      then: (cb) => cb({ data: [], error: null }),
    });

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_crack_catalog') {
        if (catalogShouldFail) {
          throw new Error('catalog_unavailable');
        }
        return {
          data: {
            success: true,
            multipliers: [1, 3, 10],
            checkpoints: [6, 9],
            gift_drop_chance_egg12: 0.35,
            eggs: CRACK_DEFAULT_EGGS,
            gifts: Object.values(CRACK_GIFT_TIERS),
          },
          error: null,
        };
      }
      if (fn === 'get_user_bag') {
        return { data: { success: true, items: bagItemsState }, error: null };
      }
      if (fn === 'start_crack_session') {
        const mult = Number(params?.p_multiplier || 1);
        resetSimState(mult);
        const egg1 = CRACK_DEFAULT_EGGS[0];
        return {
          data: {
            success: true,
            session: { ...simState },
            egg: egg1,
            existing: false,
            wallet_coins: mockWalletCoins,
            tier_gift: CRACK_GIFT_TIERS[mult],
          },
          error: null,
        };
      }
      if (fn === 'reset_crack_session') {
        simState = null;
        return { data: { success: true, reset_count: 1 }, error: null };
      }
      if (fn === 'crack_egg') {
        if (typeof nextCrackOutcome === 'function') {
          return nextCrackOutcome(params);
        }
        return nextCrackOutcome;
      }
      return { data: null, error: null };
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const crackResults = [];
    let coinsUpdates = 0;

    try {
      // 4a. Voice Room inlineStage sheer render & Tier Select gift previews
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(CrackGame, {
              key: 'room-crack',
              open: true,
              inlineStage: true,
              standalone: false,
              roomId: 'room-crack-99',
              user: { id: 'u-crack-visitor', name: 'Visitor' },
              userCoins: 120000,
              instantReveal: true,
              onCoinsUpdated: () => { coinsUpdates += 1; },
              onCrackResult: (r) => crackResults.push(r),
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const stage = host.querySelector('[data-testid="crack-game-stage"]');
      assert.ok(stage, 'crack-game-stage must render');
      assert.ok(stage.className.includes('bg-slate-950/[0.72]'), 'Voice room stage must use sheer bg-slate-950/[0.72]');
      assert.equal(stage.className.includes('backdrop-blur'), false);
      assert.equal(stage.parentNode, host, 'inlineStage must not wrap in fullscreen dark modal');

      const tierSelect = host.querySelector('[data-testid="crack-tier-select"]');
      assert.ok(tierSelect);
      assert.ok(tierSelect.textContent.includes('Golden Egg Relic'));
      assert.ok(tierSelect.textContent.includes('Royal Hammer'));
      assert.ok(tierSelect.textContent.includes('Imperial Phoenix Egg'));
      assert.ok(tierSelect.textContent.includes('28.8k'));
      assert.ok(tierSelect.textContent.includes('86.4k'));
      assert.ok(tierSelect.textContent.includes('288k'));

      // Select Tier ×3 -> start_crack_session
      await act(async () => { host.querySelector('[data-testid="crack-tier-3"]').click(); });
      await act(async () => { host.querySelector('[data-testid="crack-start-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const startCall = rpcCalls.find((c) => c.fn === 'start_crack_session');
      assert.ok(startCall);
      assert.equal(startCall.params.p_multiplier, 3);
      assert.equal(startCall.params.p_room_id, 'room-crack-99');
      assert.ok(host.querySelector('[data-testid="crack-active-stage"]'));
      assert.ok(host.querySelector('[data-testid="crack-journey-rail"]'));
      assert.equal(host.querySelector('[data-testid="crack-rail-egg-6"]').getAttribute('data-checkpoint'), 'true');
      assert.equal(host.querySelector('[data-testid="crack-rail-egg-9"]').getAttribute('data-checkpoint'), 'true');

      // Win Egg #1 -> advance to Egg #2 (2 attempts)
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-1',
          cracked: true,
          win_amount: 450,
          cost_paid: 300,
          wallet_coins: 120150,
          completed_all: false,
          egg_order: 1,
          egg_group: 'normal',
          next_egg_id: 2,
          next_egg_order: 2,
          next_egg_group: 'normal',
          next_max_attempts: 2,
          attempts_left: 2,
          total_won: 450,
          total_spent: 300,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(crackResults.length, 1);
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '2');
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-crack-stage'), '0');

      // Miss Egg #2 -> attempts_left 2 -> 1 => progressive crack stage 1 + layer 1!
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-2',
          cracked: false,
          win_amount: 0,
          cost_paid: 450,
          wallet_coins: 119700,
          completed_all: false,
          stepped_back: false,
          checkpoint_saved: false,
          egg_order: 2,
          egg_group: 'normal',
          attempts_left: 1,
          max_attempts: 2,
          total_won: 450,
          total_spent: 750,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-egg-hit-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(crackResults.length, 1, 'Miss must NOT call onCrackResult');
      const fracturedEggEl = host.querySelector('[data-testid="crack-egg-svg"]');
      assert.equal(fracturedEggEl.getAttribute('data-crack-stage'), '1');
      assert.ok(fracturedEggEl.querySelector('[data-crack-layer="1"]'), 'Fractured Egg #2 must render crack layer 1');

      // Advance cleanly through Egg #5 -> #6 (Checkpoint #1) and verify checkpointSaved on #6
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-5',
          cracked: true,
          win_amount: 3300,
          cost_paid: 1500,
          wallet_coins: 121500,
          completed_all: false,
          egg_order: 5,
          egg_group: 'normal',
          next_egg_id: 6,
          next_egg_order: 6,
          next_egg_group: 'bronze',
          next_max_attempts: 3,
          attempts_left: 3,
          total_won: 3750,
          total_spent: 2250,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '6');

      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-6-cp',
          cracked: false,
          win_amount: 0,
          cost_paid: 2400,
          wallet_coins: 119100,
          completed_all: false,
          stepped_back: false,
          checkpoint_saved: true,
          checkpoint_floor: 6,
          egg_order: 6,
          egg_group: 'bronze',
          next_egg_id: 6,
          next_egg_order: 6,
          attempts_left: 3,
          max_attempts: 3,
          total_won: 3750,
          total_spent: 4650,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '6');
      assert.ok(host.querySelector('[data-testid="crack-status-toast"]').textContent.includes('Safety Shield! Stayed on Egg #6'));

      // Jump to #9 (Checkpoint #2), test checkpointSaved on #9, then #10 step-back to #9
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-8',
          cracked: true,
          win_amount: 12600,
          cost_paid: 4500,
          wallet_coins: 127200,
          completed_all: false,
          egg_order: 8,
          egg_group: 'bronze',
          next_egg_id: 9,
          next_egg_order: 9,
          next_egg_group: 'silver',
          next_max_attempts: 4,
          attempts_left: 4,
          total_won: 16350,
          total_spent: 9150,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '9');

      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-9-cp',
          cracked: false,
          win_amount: 0,
          cost_paid: 6000,
          wallet_coins: 121200,
          completed_all: false,
          stepped_back: false,
          checkpoint_saved: true,
          checkpoint_floor: 9,
          egg_order: 9,
          egg_group: 'silver',
          next_egg_id: 9,
          next_egg_order: 9,
          attempts_left: 4,
          max_attempts: 4,
          total_won: 16350,
          total_spent: 15150,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.ok(host.querySelector('[data-testid="crack-status-toast"]').textContent.includes('Safety Shield! Stayed on Egg #9'));

      // Win #9 -> #10, then fail all attempts on #10 -> step back to #9
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-9-win',
          cracked: true,
          win_amount: 18000,
          cost_paid: 6000,
          wallet_coins: 133200,
          completed_all: false,
          egg_order: 9,
          egg_group: 'silver',
          next_egg_id: 10,
          next_egg_order: 10,
          next_egg_group: 'silver',
          next_max_attempts: 4,
          attempts_left: 4,
          total_won: 34350,
          total_spent: 21150,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '10');

      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-10-back',
          cracked: false,
          win_amount: 0,
          cost_paid: 9000,
          wallet_coins: 124200,
          completed_all: false,
          go_back: true,
          stepped_back: true,
          checkpoint_saved: false,
          checkpoint_floor: 9,
          egg_order: 10,
          egg_group: 'silver',
          next_egg_id: 9,
          next_egg_order: 9,
          next_max_attempts: 4,
          attempts_left: 4,
          total_won: 34350,
          total_spent: 30150,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.equal(host.querySelector('[data-testid="crack-egg-svg"]').getAttribute('data-egg-order'), '9');
      assert.ok(host.querySelector('[data-testid="crack-status-toast"]').textContent.includes('Went back 1 step!'));

      // Progressive multi-hit crack layers on Egg #9 (Silver, 4 attempts: 4 -> 3 -> 2 -> 1 => stage 1..3)
      for (const [attLeft, expStage] of [[3, '1'], [2, '2'], [1, '3']]) {
        nextCrackOutcome = {
          data: {
            success: true,
            attempt_id: `att-9-frac-${attLeft}`,
            cracked: false,
            win_amount: 0,
            cost_paid: 6000,
            wallet_coins: 124200 - (4 - attLeft) * 6000,
            completed_all: false,
            stepped_back: false,
            checkpoint_saved: false,
            egg_order: 9,
            egg_group: 'silver',
            attempts_left: attLeft,
            max_attempts: 4,
            total_won: 34350,
            total_spent: 30150 + (4 - attLeft) * 6000,
          },
          error: null,
        };
        await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
        const silverEgg = host.querySelector('[data-testid="crack-egg-svg"]');
        assert.equal(silverEgg.getAttribute('data-group'), 'silver');
        assert.equal(silverEgg.getAttribute('data-crack-stage'), expStage);
        assert.ok(silverEgg.querySelector(`[data-crack-layer="${expStage}"]`), `Silver Egg #9 must show crack layer ${expStage}`);
      }

      // Mute & Fast Strike toggles
      const muteBtn = host.querySelector('[data-testid="crack-mute-btn"]');
      assert.equal(muteBtn.getAttribute('aria-pressed'), 'false');
      await act(async () => { muteBtn.click(); });
      assert.equal(muteBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(globalThis.localStorage.getItem('famo_crack_muted'), '1');

      const fastBtn = host.querySelector('[data-testid="crack-fast-toggle"]');
      assert.equal(fastBtn.getAttribute('aria-pressed'), 'false');
      await act(async () => { fastBtn.click(); });
      assert.equal(fastBtn.getAttribute('aria-pressed'), 'true');

      // Minimize -> crack-minimized-pill -> restore
      await act(async () => { host.querySelector('[data-testid="crack-minimize-btn"]').click(); });
      assert.equal(host.querySelector('[data-testid="crack-game-stage"]'), null);
      const pill = host.querySelector('[data-testid="crack-minimized-pill"]');
      assert.ok(pill, 'Minimize must render crack-minimized-pill');
      assert.ok(pill.textContent.includes('#9/12'));
      await act(async () => { pill.click(); });
      assert.ok(host.querySelector('[data-testid="crack-game-stage"]'));

      // Paytable tab (×1 / ×3 / ×10) & Bag tab
      await act(async () => { host.querySelector('[data-testid="crack-tab-paytable"]').click(); });
      const payPanel = host.querySelector('[data-testid="crack-paytable-panel"]');
      assert.ok(payPanel);
      assert.ok(payPanel.textContent.includes('Checkpoints & Attempts'));
      await act(async () => { host.querySelector('[data-testid="crack-paytable-tier-10"]').click(); });
      assert.ok(payPanel.textContent.includes((288000).toLocaleString()));

      await act(async () => { host.querySelector('[data-testid="crack-tab-bag"]').click(); });
      const bagPanel = host.querySelector('[data-testid="crack-bag-panel"]');
      assert.ok(bagPanel);
      assert.ok(bagPanel.textContent.includes('Exclusive Egg #12 Bag Gifts'));
      assert.ok(bagPanel.textContent.includes('Golden Egg Relic'));
      assert.ok(bagPanel.textContent.includes('Royal Hammer'));
      assert.ok(bagPanel.textContent.includes('Imperial Phoenix Egg'));

      await act(async () => { host.querySelector('[data-testid="crack-tab-play"]').click(); });

      // Egg #12 Royal Victory persists with Bag gift (Royal Hammer)
      const bagCallsBeforeWin = rpcCalls.filter((c) => c.fn === 'get_user_bag').length;
      bagItemsState = [
        ...bagItemsState,
        {
          id: 'bag-egg-2',
          gift_code: 'crack_royal_hammer',
          gift_name: 'Royal Hammer',
          gift_icon: '/games/crack/royal-hammer.svg',
          gems_awarded: 15000,
          quantity: 1,
        },
      ];
      nextCrackOutcome = {
        data: {
          success: true,
          attempt_id: 'att-12-victory',
          cracked: true,
          win_amount: 86400,
          cost_paid: 24000,
          wallet_coins: 186600,
          completed_all: true,
          egg_order: 12,
          egg_group: 'gold',
          attempts_left: 0,
          max_attempts: 5,
          total_won: 120750,
          total_spent: 54150,
          gift_id: 138,
          gift_code: 'crack_royal_hammer',
          gift_name: 'Royal Hammer',
          gift_icon: '/games/crack/royal-hammer.svg',
          gift_gems: 15000,
          effective_win_value: 101400,
          is_room_banner: true,
          is_global: true,
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 45)); });

      assert.equal(
        rpcCalls.filter((c) => c.fn === 'get_user_bag').length,
        bagCallsBeforeWin + 1,
        'Winning Bag gift must refresh get_user_bag'
      );
      const victoryCard = host.querySelector('[data-testid="crack-victory-card"]');
      assert.ok(victoryCard, 'Royal Victory card must render and persist without auto-dismissing');
      assert.ok(victoryCard.textContent.includes('Royal Golden Egg Shattered!'));
      assert.ok(victoryCard.textContent.includes('Royal Hammer'));
      assert.ok(victoryCard.textContent.includes((15000).toLocaleString()));
      assert.equal(crackResults[crackResults.length - 1].isGlobal, true);
      assert.ok(coinsUpdates >= 4);

      // Play Again (×3) -> starts new session -> inline two-step Switch Tier (crack-switch-tier-btn -> crack-switch-tier-confirm)
      await act(async () => { host.querySelector('[data-testid="crack-victory-play-again"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      assert.ok(host.querySelector('[data-testid="crack-active-stage"]'));

      await act(async () => { host.querySelector('[data-testid="crack-switch-tier-btn"]').click(); });
      assert.ok(host.querySelector('[data-testid="crack-switch-tier-confirm-box"]'));
      await act(async () => { host.querySelector('[data-testid="crack-switch-tier-confirm"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      assert.ok(rpcCalls.some((c) => c.fn === 'reset_crack_session'), 'Confirming switch tier must call reset_crack_session');
      assert.ok(host.querySelector('[data-testid="crack-tier-select"]'), 'Switch tier must return to tier select');
      assert.equal(dom.getAlertCalls(), 0, 'Must NEVER call window.alert');
      assert.equal(dom.getConfirmCalls(), 0, 'Must NEVER call window.confirm');

      // Catalog failure fallback + Standalone Arcade mode (roomId: null) + insufficient coins + RPC error banner
      catalogShouldFail = true;
      mockWalletCoins = 50;
      rpcCalls.length = 0;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(CrackGame, {
              key: 'standalone-crack-fallback',
              open: true,
              standalone: true,
              inlineStage: false,
              roomId: null,
              user: { id: 'u-arcade', name: 'ArcadePlayer' },
              userCoins: 50,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      assert.equal(host.querySelector('[data-testid="crack-minimize-btn"]'), null, 'Standalone mode omits minimize button');
      assert.ok(host.querySelector('[data-testid="crack-tier-select"]').textContent.includes('28.8k'), 'Fallback catalog must still populate tiers');
      await act(async () => { host.querySelector('[data-testid="crack-start-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

      const standaloneStart = rpcCalls.find((c) => c.fn === 'start_crack_session');
      assert.ok(standaloneStart);
      assert.equal(standaloneStart.params.p_room_id, null);
      assert.ok(host.querySelector('[data-testid="crack-insufficient-coins"]'), '50 coins vs 100 strike must show insufficient coins notice');

      // Re-render with coins & test RPC error banner without alert
      mockWalletCoins = 1000;
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(CrackGame, {
              key: 'standalone-crack-error',
              open: true,
              standalone: true,
              inlineStage: false,
              roomId: null,
              user: { id: 'u-arcade', name: 'ArcadePlayer' },
              userCoins: 1000,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      await act(async () => { host.querySelector('[data-testid="crack-start-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      nextCrackOutcome = { data: null, error: { message: 'room_access_denied' } };
      await act(async () => { host.querySelector('[data-testid="crack-strike-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      assert.ok(host.querySelector('[data-testid="crack-error-banner"]').textContent.includes('room_access_denied'));
      assert.equal(dom.getAlertCalls(), 0);
      assert.equal(dom.getConfirmCalls(), 0);
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('5. Surface integrations (GamesLobby, RoomChat, GamesArcadePage 6-card hub & /games?game=crack, HomeGamesShelf, LiveRoomPage) & 21-locale i18n parity', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      initReactI18next,
      i18next,
      GamesLobby,
      RoomChat,
      HomeGamesShelf,
      GamesArcadePage,
      loadHomeGamesShowcase,
      supabase,
      crackPolicy,
    } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enI18n = i18next.createInstance();
    await enI18n.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson }, ar: { translation: arJson } },
    });
    const arI18n = i18next.createInstance();
    await arI18n.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: { ar: { translation: arJson }, en: { translation: enJson } },
    });

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const origChannel = supabase.channel;
    const origRemoveChannel = supabase.removeChannel;
    const prevAuth = globalThis.__PHASE10_CRACK_TEST_AUTH__;

    supabase.rpc = async (fn) => {
      if (fn === 'list_live_trivia_hosts') return { data: { sessions: [], my_room: null, my_broadcast: null }, error: null };
      if (fn === 'list_arcade_spin_lobby' || fn === 'list_arcade_race_lobby' || fn === 'list_arcade_ludo_lobby') {
        return { data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null }, error: null };
      }
      if (fn === 'get_games_arcade_leaderboard' || fn === 'get_active_room_games_summary') return { data: [], error: null };
      if (fn === 'get_crack_catalog') {
        return {
          data: {
            success: true,
            multipliers: [1, 3, 10],
            checkpoints: [6, 9],
            eggs: crackPolicy.CRACK_DEFAULT_EGGS,
            gifts: Object.values(crackPolicy.CRACK_GIFT_TIERS),
          },
          error: null,
        };
      }
      if (fn === 'get_user_bag') return { data: { success: true, items: [] }, error: null };
      return { data: null, error: null };
    };
    supabase.from = () => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: { coins: 9000 }, error: null }),
      single: async () => ({ data: { coins: 9000 }, error: null }),
      then: (cb) => cb({ data: [], count: 0, error: null }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => Promise.resolve('ok');
    globalThis.__PHASE10_CRACK_TEST_AUTH__ = {
      user: { id: 'u-arcade-crack', name: 'CrackTester' },
      session: { user: { id: 'u-arcade-crack' } },
      loading: false,
      isHydrating: false,
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      // 5a. GamesLobby visitor access (canModerate: false) with CrackGameIcon
      const selected = [];
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(GamesLobby, {
              open: true,
              canModerate: false,
              onClose: () => {},
              onSelectGame: (id) => selected.push(id),
            })
          )
        );
      });
      const crackLobbyBtn = host.querySelectorAll('button').find((b) => b.querySelector('[data-testid="crack-game-icon"]'));
      assert.ok(crackLobbyBtn, 'GamesLobby must show Crack! with CrackGameIcon for ordinary visitors (no modOnly)');
      await act(async () => { crackLobbyBtn.click(); });
      assert.deepEqual(selected, ['crack']);

      // 5b. RoomChat renders room-chat-crack-result with CrackGameIcon, Egg #12 vs #6 copy, Bag gift & omits playersCount
      const crackMessages = [
        {
          id: 'm-crack-6',
          type: 'spin_result',
          game_type: 'crack',
          winner_name: 'Huda',
          winner_coins: 1920,
          egg_order: 6,
          egg_group: 'bronze',
          total_players: 1,
          created_at: new Date().toISOString(),
        },
        {
          id: 'm-crack-12',
          type: 'spin_result',
          game_type: 'crack',
          winner_name: 'Khaled',
          winner_coins: 28800,
          egg_order: 12,
          egg_group: 'gold',
          gift_code: 'crack_golden_egg',
          gift_name: 'Golden Egg Relic',
          total_players: 1,
          created_at: new Date().toISOString(),
        },
      ];

      const renderRoomChat = (inst) =>
        renderToStaticMarkup(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(
              I18nextProvider,
              { i18n: inst },
              React.createElement(RoomChat, {
                chatScrollRef: { current: null },
                chatBottomRef: { current: null },
                visibleMessages: crackMessages,
                effectiveSeats: [],
                room: { id: 'r1', owner_user_id: 'u1', chat_disabled: false },
                user: { id: 'u2' },
                isJoinedToRoom: false,
                text: '',
                setText: () => {},
                sendText: () => {},
                openGiftPanelForAll: () => {},
                setShowEmojiPanel: () => {},
                setIsGlobalMsgMode: () => {},
                setShowTemplates: () => {},
                setGlobalMsgText: () => {},
              })
            )
          )
        );

      const chatEn = renderRoomChat(enI18n);
      assert.equal((chatEn.match(/data-testid="room-chat-crack-result"/g) || []).length, 2);
      assert.equal((chatEn.match(/data-testid="crack-game-icon"/g) || []).length, 2);
      assert.ok(chatEn.includes('cracked Egg #6 in Crack!'));
      assert.ok(chatEn.includes(enJson.s2.roomChat.wonCrackRoyal));
      assert.ok(chatEn.includes('Golden Egg Relic'));
      assert.ok(chatEn.includes('28,800'));
      assert.equal(chatEn.includes('players'), false, 'Crack chat card must omit playersCount');

      const chatAr = renderRoomChat(arI18n);
      assert.ok(chatAr.includes(arJson.s2.roomChat.wonCrackRoyal));
      assert.ok(chatAr.includes(arJson.s2.crackGame.gifts.crack_golden_egg));

      // 5c. GamesArcadePage 6-card hub -> open crack -> back to hub + deep link /games?game=crack
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-crack-hub', initialEntries: ['/games'] },
            React.createElement(I18nextProvider, { i18n: enI18n }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const grid = host.querySelector('[data-testid="arcade-games-grid"]');
      assert.ok(grid && grid.className.includes('sm:grid-cols-3'));
      for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
        assert.ok(grid.querySelector(`[data-testid="arcade-game-card-${g}"]`), `Arcade grid missing card ${g}`);
      }
      assert.ok(grid.querySelector('[data-testid="arcade-game-card-crack"] [data-testid="crack-game-icon"]'));

      await act(async () => { host.querySelector('[data-testid="arcade-game-card-crack"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-crack"]'));
      assert.ok(host.querySelector('[data-testid="arcade-game-themed-stage"][data-game="crack"]'));
      assert.ok(host.querySelector('[data-testid="crack-game-stage"]'));

      // Back to hub returns to 6 cards
      await act(async () => { host.querySelector('[data-testid="arcade-back-to-games"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      assert.ok(host.querySelector('[data-testid="arcade-games-grid"]'));

      // Deep link /games?game=crack opens standalone Crack stage directly
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-crack-deeplink', initialEntries: ['/games?game=crack'] },
            React.createElement(I18nextProvider, { i18n: enI18n }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-crack"]'));
      assert.ok(host.querySelector('[data-testid="arcade-game-themed-stage"][data-game="crack"]'));
      assert.ok(host.querySelector('[data-testid="crack-game-stage"]'));

      // 5d. HomeGamesShelf Crack! card links to /games?game=crack with CrackGameIcon
      const showcaseItems = await loadHomeGamesShowcase();
      const crackEntry = showcaseItems.find((x) => x.kind === 'game_entry' && x.game === 'crack');
      assert.ok(crackEntry, 'loadHomeGamesShowcase must emit crack entry');

      const shelfHtml = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(HomeGamesShelf, { items: showcaseItems, seed: 0 })
          )
        )
      );
      const crackCardMatch = shelfHtml.match(/<a[^>]*data-testid="home-games-card-game-crack"[^>]*>[\s\S]*?<\/a>/);
      assert.ok(crackCardMatch, 'HomeGamesShelf must render home-games-card-game-crack');
      assert.match(crackCardMatch[0], /href="\/games\?game=crack"/);
      assert.match(crackCardMatch[0], /data-testid="crack-game-icon"/);
      assert.match(crackCardMatch[0], /data-testid="home-games-cover-art-crack"/);

      // 5e. LiveRoomPage.jsx static contract check
      const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
      assert.match(liveRoomSrc, /const \[crackMinimized,\s*setCrackMinimized\] = useState\(false\);/);
      assert.match(liveRoomSrc, /const openCrackStage = useCallback\(\(\) => \{/);
      assert.match(liveRoomSrc, /spinStageExpanded = Boolean\([\s\S]*?\(showCrackGame && !crackMinimized\)/);
      assert.match(liveRoomSrc, /const handleCrackResultBroadcast = useCallback\(/);
      assert.match(liveRoomSrc, /evaluateCrackWinAnnouncements\(/);
      assert.match(liveRoomSrc, /if\s*\(gameId === 'crack'\)\s*openCrackStage\(\)/);
      assert.match(liveRoomSrc, /<CrackGame[\s\S]*?inlineStage=\{true\}[\s\S]*?standalone=\{false\}[\s\S]*?minimized=\{crackMinimized\}[\s\S]*?onCrackResult=\{handleCrackResultBroadcast\}/);

      // 5f. 21-locale i18n parity & placeholder check + non-English translations check in ar.json
      const enLeaves = flattenLeaves(enJson);
      const arLeaves = flattenLeaves(arJson);
      const requiredCrackKeys = [...enLeaves.keys()].filter(
        (k) =>
          k.startsWith('s2.crackGame.') ||
          k.startsWith('s2.roomChat.wonCrack') ||
          k.startsWith('phase10.arcade.crack') ||
          k === 'phase10.homeShelf.crackCardDesc'
      );
      assert.ok(requiredCrackKeys.length >= 79, `Expected >=79 Crack i18n leaves (got ${requiredCrackKeys.length})`);

      for (const loc of REQUIRED_LOCALES) {
        const locObj = JSON.parse(readRepoFile(`src/locales/${loc}.json`));
        const leaves = flattenLeaves(locObj);
        assert.equal(leaves.size, enLeaves.size, `${loc}.json leaf count (${leaves.size}) must match en.json (${enLeaves.size})`);
        for (const key of requiredCrackKeys) {
          assert.ok(leaves.has(key), `${loc}.json missing key ${key}`);
          const val = leaves.get(key);
          const enVal = enLeaves.get(key);
          assert.equal(typeof val, 'string', `${loc}.json ${key} must be string`);
          assert.ok(val.trim().length > 0, `${loc}.json ${key} must not be empty`);
          assert.deepEqual(
            extractPlaceholders(val),
            extractPlaceholders(enVal),
            `${loc}.json ${key} placeholder mismatch`
          );
        }
      }

      // Verify ar.json actually translates new Crack keys rather than copying English verbatim
      for (const key of requiredCrackKeys) {
        if (key === 'phase10.arcade.crackGameTitle') continue;
        assert.notEqual(
          arLeaves.get(key),
          enLeaves.get(key),
          `ar.json ${key} must be translated into Arabic rather than English copy`
        );
      }
    } finally {
      globalThis.__PHASE10_CRACK_TEST_AUTH__ = prevAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('6. Phase 10.24 — Standalone scroll & CTA elevation (CrackGame & SlotGame), get_games_top_champions SQL & #1-only HomeGamesShelf', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      initReactI18next,
      i18next,
      CrackGame,
      SlotGame,
      HomeGamesShelf,
      loadHomeGamesShowcase,
      supabase,
    } = bundle;

    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enI18n = i18next.createInstance();
    await enI18n.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson }, ar: { translation: arJson } },
    });
    const arI18n = i18next.createInstance();
    await arI18n.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: { ar: { translation: arJson }, en: { translation: enJson } },
    });

    // 6a. SQL Migration contract for get_games_top_champions
    const champSql = readRepoFile('supabase/migrations/20261123001000_phase10_24_game_champions_rpc.sql');
    assert.match(champSql, /CREATE OR REPLACE FUNCTION public\.get_games_top_champions\(\s*p_period text DEFAULT '7d'::text\s*\)/);
    assert.match(champSql, /SECURITY DEFINER/);
    assert.match(champSql, /SET search_path TO ''/);
    for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
      assert.ok(champSql.includes(`'${g}'::text AS game_key`), `get_games_top_champions must include game_key ${g}`);
    }
    assert.match(champSql, /WHERE r\.rnk = 1/);
    assert.match(champSql, /REVOKE ALL ON FUNCTION public\.get_games_top_champions\(text\) FROM PUBLIC;/);
    assert.match(champSql, /GRANT EXECUTE ON FUNCTION public\.get_games_top_champions\(text\) TO anon, authenticated;/);
    assert.match(champSql, /famo_competitions\.require_staff_policy\(\)/);
    assert.match(champSql, /NOTIFY pgrst, 'reload schema';/);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const collectEls = (node, out = []) => {
      if (!node) return out;
      if (node.nodeType === 1) out.push(node);
      for (const ch of node.childNodes || []) collectEls(ch, out);
      return out;
    };

    try {
      // Mock RPCs & Home queries
      let championsMode = 'primary';
      const rpcCalls = [];
      supabase.rpc = async (fn, params) => {
        rpcCalls.push({ fn, params });
        if (fn === 'get_crack_catalog') return { data: null, error: { message: 'use_fallback' } };
        if (fn === 'get_active_crack_session') return { data: null, error: null };
        if (fn === 'get_slot_catalog') return { data: null, error: { message: 'use_fallback' } };
        if (fn === 'get_user_bag') return { data: [], error: null };
        if (fn === 'get_games_top_champions') {
          if (championsMode === 'fallback_error') {
            return { data: null, error: { message: 'rpc_unavailable' } };
          }
          return {
            data: [
              { game_key: 'spin', rank: 1, user_id: 'u-s1', name: 'ChampSpin', coins_won: 12000, wins_count: 5 },
              { game_key: 'race', rank: 1, user_id: 'u-r1', name: 'ChampRace', coins_won: 18500, wins_count: 7 },
              { game_key: 'ludo', rank: 1, user_id: 'u-l1', name: 'ChampLudo', coins_won: 9400, wins_count: 4 },
              { game_key: 'trivia', rank: 1, user_id: 'u-t1', name: 'ChampTrivia', coins_won: 22100, wins_count: 9 },
              { game_key: 'slots', rank: 1, user_id: 'u-sl1', name: 'ChampSlots', coins_won: 44000, wins_count: 11 },
              { game_key: 'crack', rank: 1, user_id: 'u-c1', name: 'ChampCrack', coins_won: 61500, wins_count: 14 },
              { game_key: 'spin', rank: 2, user_id: 'u-s2', name: 'RunnerUpSpin', coins_won: 8000, wins_count: 3 },
            ],
            error: null,
          };
        }
        if (fn === 'get_games_arcade_leaderboard') {
          return {
            data: [
              { rank: 1, user_id: 'u-fb1', name: 'FallbackChamp', coins_won: 7700, wins_count: 2 },
              { rank: 2, user_id: 'u-fb2', name: 'FallbackSecond', coins_won: 4400, wins_count: 1 },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      };
      supabase.from = () => ({
        select: () => ({
          in: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
          eq: () => ({
            order: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
          }),
        }),
      });

      // 6b-1. CrackGame standalone omits scroll trap & places Start Cracking! before 12-Egg Journey preview
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(CrackGame, {
              key: 'crack-standalone-scroll',
              open: true,
              standalone: true,
              inlineStage: false,
              roomId: null,
              user: { id: 'u-arcade', name: 'ArcadePlayer' },
              userCoins: 5000,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const crackStandaloneStage = host.querySelector('[data-testid="crack-game-stage"]');
      assert.ok(crackStandaloneStage, 'Standalone CrackGame must render crack-game-stage');
      assert.ok(crackStandaloneStage.className.includes('overflow-x-hidden'));
      const crackStandaloneEls = collectEls(crackStandaloneStage);
      assert.equal(
        crackStandaloneEls.some((el) => String(el.className || '').includes('overflow-y-auto')),
        false,
        'Standalone CrackGame must NOT have overflow-y-auto scroll trap inside stage'
      );
      assert.equal(
        crackStandaloneEls.some((el) => String(el.className || '').includes('overscroll-contain')),
        false,
        'Standalone CrackGame must NOT have overscroll-contain trap inside stage'
      );

      const tierSelectEl = host.querySelector('[data-testid="crack-tier-select"]');
      const startBtnEl = host.querySelector('[data-testid="crack-start-btn"]');
      const journeyLabel = crackStandaloneEls.find(
        (el) => el.textContent && el.textContent.includes('12-Egg Journey') && !el.contains(startBtnEl)
      );
      assert.ok(tierSelectEl && startBtnEl && journeyLabel, 'Must render tier select, start btn, and 12-Egg Journey preview');
      const idxTier = crackStandaloneEls.indexOf(tierSelectEl);
      const idxStart = crackStandaloneEls.indexOf(startBtnEl);
      const idxJourney = crackStandaloneEls.indexOf(journeyLabel);
      assert.ok(idxTier >= 0 && idxStart > idxTier && idxJourney > idxStart, 'Start Cracking! button must appear directly below tier cards and before 12-Egg Journey preview');

      // 6b-2. CrackGame Voice Room inlineStage preserves internal scrolling
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(CrackGame, {
              key: 'crack-room-scroll',
              open: true,
              standalone: false,
              inlineStage: true,
              roomId: 'room-crack-scroll',
              user: { id: 'u-room', name: 'RoomPlayer' },
              userCoins: 5000,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const crackRoomEls = collectEls(host.querySelector('[data-testid="crack-game-stage"]'));
      assert.ok(
        crackRoomEls.some((el) => String(el.className || '').includes('overflow-y-auto') && String(el.className || '').includes('overscroll-contain')),
        'Voice Room inlineStage CrackGame must retain internal overflow-y-auto + overscroll-contain'
      );

      // 6b-3. SlotGame standalone omits scroll trap while Voice Room inlineStage retains internal scrolling
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(SlotGame, {
              key: 'slots-standalone-scroll',
              open: true,
              standalone: true,
              inlineStage: false,
              roomId: null,
              user: { id: 'u-arcade', name: 'ArcadePlayer' },
              userCoins: 5000,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const slotStandaloneStage = host.querySelector('[data-testid="slot-game-stage"]');
      assert.ok(slotStandaloneStage, 'Standalone SlotGame must render slot-game-stage');
      assert.ok(slotStandaloneStage.className.includes('overflow-x-hidden'));
      const slotStandaloneEls = collectEls(slotStandaloneStage);
      assert.equal(
        slotStandaloneEls.some((el) => String(el.className || '').includes('overflow-y-auto')),
        false,
        'Standalone SlotGame must NOT have overflow-y-auto trap inside stage'
      );
      assert.equal(
        slotStandaloneEls.some((el) => String(el.className || '').includes('overscroll-contain')),
        false,
        'Standalone SlotGame must NOT have overscroll-contain trap inside stage'
      );

      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(SlotGame, {
              key: 'slots-room-scroll',
              open: true,
              standalone: false,
              inlineStage: true,
              roomId: 'room-slot-scroll',
              user: { id: 'u-room', name: 'RoomPlayer' },
              userCoins: 5000,
              instantReveal: true,
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      const slotRoomEls = collectEls(host.querySelector('[data-testid="slot-game-stage"]'));
      assert.ok(
        slotRoomEls.some((el) => String(el.className || '').includes('overflow-y-auto') && String(el.className || '').includes('overscroll-contain')),
        'Voice Room inlineStage SlotGame must retain internal overflow-y-auto + overscroll-contain'
      );

      // 6c. loadHomeGamesShowcase + HomeGamesShelf #1-only per-game champions & direct game links
      rpcCalls.length = 0;
      const primaryItems = await loadHomeGamesShowcase();
      const topChampCall = rpcCalls.find((c) => c.fn === 'get_games_top_champions');
      assert.deepEqual(topChampCall?.params, { p_period: '7d' });

      const leaderItems = primaryItems.filter((x) => x.kind === 'leader');
      assert.equal(leaderItems.length, 6, 'loadHomeGamesShowcase must emit strictly the 6 #1 champions and drop rank != 1');
      assert.ok(leaderItems.every((x) => x.rank === 1));
      assert.equal(leaderItems.some((x) => x.name === 'RunnerUpSpin'), false);

      const renderShelf = (items, inst) =>
        renderToStaticMarkup(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(
              I18nextProvider,
              { i18n: inst },
              React.createElement(HomeGamesShelf, {
                items: [
                  ...items,
                  { kind: 'leader', rank: 2, game: 'race', user_id: 'u-direct-r2', name: 'DirectRank2Intruder', coins_won: 99999 },
                ],
                seed: 0,
              })
            )
          )
        );

      const enShelfHtml = renderShelf(primaryItems, enI18n);
      assert.equal(enShelfHtml.includes('DirectRank2Intruder'), false, 'HomeGamesShelf must filter out non-#1 leader cards');
      assert.equal(enShelfHtml.includes('/games?tab=leaderboard'), false, 'HomeGamesShelf must never link champion cards to /games?tab=leaderboard');

      const expectedEnChamps = [
        ['spin', 'ChampSpin', enJson.s2.gamesLobby.spinName],
        ['race', 'ChampRace', enJson.s2.gamesLobby.raceName],
        ['ludo', 'ChampLudo', enJson.s2.gamesLobby.ludoName],
        ['trivia', 'ChampTrivia', enJson.s2.gamesLobby.triviaName],
        ['slots', 'ChampSlots', enJson.s2.gamesLobby.slotsName],
        ['crack', 'ChampCrack', enJson.s2.gamesLobby.crackName],
      ];
      for (const [gameKey, champName, gameTitle] of expectedEnChamps) {
        const re = new RegExp(`<a[^>]*data-testid="home-games-card-leader-${gameKey}"[^>]*>[\\s\\S]*?<\\/a>`);
        const m = enShelfHtml.match(re);
        assert.ok(m, `Missing EN #1 champion card for ${gameKey}`);
        assert.ok(m[0].includes(`href="/games?game=${gameKey}"`), `${gameKey} champion card must link directly to /games?game=${gameKey}`);
        assert.ok(m[0].includes(`data-game="${gameKey}"`), `${gameKey} champion card must carry data-game="${gameKey}"`);
        assert.ok(m[0].includes('#1'), `${gameKey} champion card must show #1 badge`);
        assert.ok(m[0].includes('home-games-pill--game'), `${gameKey} champion card must show game pill`);
        assert.ok(m[0].includes(gameTitle), `${gameKey} champion card must display localized game title`);
        assert.ok(m[0].includes(champName), `${gameKey} champion card must display champion name ${champName}`);
      }

      // Arabic localized game titles on champion cards
      const arShelfHtml = renderShelf(primaryItems, arI18n);
      for (const [gameKey, , gameTitleAr] of [
        ['spin', 'ChampSpin', arJson.s2.gamesLobby.spinName],
        ['race', 'ChampRace', arJson.s2.gamesLobby.raceName],
        ['ludo', 'ChampLudo', arJson.s2.gamesLobby.ludoName],
        ['trivia', 'ChampTrivia', arJson.s2.gamesLobby.triviaName],
        ['slots', 'ChampSlots', arJson.s2.gamesLobby.slotsName],
        ['crack', 'ChampCrack', arJson.s2.gamesLobby.crackName],
      ]) {
        const re = new RegExp(`<a[^>]*data-testid="home-games-card-leader-${gameKey}"[^>]*>[\\s\\S]*?<\\/a>`);
        const m = arShelfHtml.match(re);
        assert.ok(m && m[0].includes(gameTitleAr), `Arabic champion card for ${gameKey} must show Arabic game title`);
      }

      // Fallback path when get_games_top_champions fails: calls get_games_arcade_leaderboard with p_limit: 1
      championsMode = 'fallback_error';
      rpcCalls.length = 0;
      const fallbackItems = await loadHomeGamesShowcase();
      const fbCall = rpcCalls.find((c) => c.fn === 'get_games_arcade_leaderboard');
      assert.deepEqual(fbCall?.params, { p_period: '7d', p_limit: 1 });
      const fbLeaders = fallbackItems.filter((x) => x.kind === 'leader');
      assert.equal(fbLeaders.length, 1);
      assert.equal(fbLeaders[0].name, 'FallbackChamp');
      assert.equal(fbLeaders[0].rank, 1);
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });
});

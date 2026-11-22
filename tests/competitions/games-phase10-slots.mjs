import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'phase10-slots-bundle.mjs');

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
    name: 'phase10-slots-env-shim',
    setup(b) {
      b.onResolve({ filter: /supabaseClient(\.js)?$/ }, () => ({
        path: 'phase10-slots-supa-shim',
        namespace: 'phase10-slots-supa-shim',
      }));
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-slots-lottie-shim',
      }));
      b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, (args) => ({
        path: args.path,
        namespace: 'phase10-slots-auth-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase10-slots-supa-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-slots-lottie-shim' }, () => ({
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
      b.onLoad({ filter: /.*/, namespace: 'phase10-slots-auth-shim' }, () => ({
        contents: `
          import React, { createContext, useContext } from 'react';
          const AuthContext = createContext({});
          export const useAuth = () => globalThis.__PHASE10_SLOTS_TEST_AUTH__ || useContext(AuthContext);
          export function AuthProvider({ children }) {
            return React.createElement(AuthContext.Provider, { value: globalThis.__PHASE10_SLOTS_TEST_AUTH__ || {} }, children);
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
    export * as slotPolicy from './src/lib/slotPolicy.js';
    export { default as SlotGameIcon } from './src/components/games/SlotGameIcon.jsx';
    export { default as SlotSymbolSvg } from './src/components/games/SlotSymbolSvg.jsx';
    export { default as SlotReelGrid, getSlotReelMotion } from './src/components/games/SlotReelGrid.jsx';
    export * as slotSoundEngine from './src/components/games/slotSoundEngine.js';
    export * as gameEventBanner from './src/lib/gameEventBanner.js';
    export { default as GiftActivityBanner } from './src/components/room/GiftActivityBanner.jsx';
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

describe('Phase 10.22 — Lucky Slots Economy Rebalance, Velocity Reels & Cross-Game Event Banners', { concurrency: 1 }, () => {
  test('1. SQL migration invariants, analytical + seeded Monte Carlo RTP proof, forbidden-pattern audit, boundary hygiene & 21-locale key/placeholder parity', () => {
    // 1a. Phase 10.21 + Phase 10.22 SQL migration invariants
    const migSql = readRepoFile('supabase/migrations/20261122150000_phase10_21_slots_4x4_solo_and_arcade.sql');
    assert.match(migSql, /ALTER TABLE public\.slot_spins\s+ALTER COLUMN room_id DROP NOT NULL/i);
    assert.match(migSql, /ALTER TABLE public\.slot_spins\s+ADD COLUMN IF NOT EXISTS grid jsonb/i);
    assert.match(migSql, /ALTER TABLE public\.slot_spins\s+ADD COLUMN IF NOT EXISTS winning_lines jsonb/i);
    assert.match(
      migSql,
      /REVOKE INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE,\s*REFERENCES,\s*TRIGGER\s+ON public\.slot_spins\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i
    );
    assert.match(
      migSql,
      /REVOKE INSERT\(%I\),\s*UPDATE\(%I\),\s*REFERENCES\(%I\)\s+ON public\.slot_spins\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i
    );

    const mig22Path = 'supabase/migrations/20261122160000_phase10_22_slots_economy_rebalance.sql';
    assert.equal(fs.existsSync(path.join(REPO_ROOT, mig22Path)), true, `${mig22Path} must exist`);
    const mig22Sql = readRepoFile(mig22Path);
    assert.match(mig22Sql, /\bBEGIN;/i);
    assert.match(mig22Sql, /SET LOCAL lock_timeout = '5s';/i);
    assert.match(mig22Sql, /NOTIFY pgrst,\s*'reload schema';/i);
    assert.match(mig22Sql, /\bCOMMIT;/i);

    const catalogMatch = mig22Sql.match(
      /CREATE OR REPLACE FUNCTION public\.get_slot_catalog\(\)[\s\S]*?\$function\$;/i
    );
    assert.ok(catalogMatch, 'Phase 10.22 get_slot_catalog() function must be defined');
    assert.match(catalogMatch[0], /IF\s+auth\.uid\(\)\s+IS NULL\s+THEN\s+RAISE EXCEPTION\s+'not_authorized'/i);
    assert.match(catalogMatch[0], /'bets',\s*jsonb_build_array\(\s*100,\s*500,\s*1000,\s*5000\s*\)/i);
    assert.match(catalogMatch[0], /'multipliers',\s*jsonb_build_object\(\s*'small_win',\s*2,\s*'big_win',\s*5,\s*'jackpot',\s*10\s*\)/i);
    assert.match(catalogMatch[0], /WHEN\s+'slot_lucky_charm'\s+THEN\s+100\b/i);
    assert.match(catalogMatch[0], /WHEN\s+'slot_magic_crown'\s+THEN\s+500\b/i);
    assert.match(catalogMatch[0], /WHEN\s+'slot_diamond_heart'\s+THEN\s+1000\b/i);
    assert.match(catalogMatch[0], /WHEN\s+'slot_legendary_trophy'\s+THEN\s+5000\b/i);
    assert.match(catalogMatch[0], /'gifts',\s*coalesce\(v_gifts/i);
    assert.match(
      mig22Sql,
      /REVOKE ALL ON FUNCTION public\.get_slot_catalog\(\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.get_slot_catalog\(\) TO authenticated;/i
    );
    assert.doesNotMatch(
      mig22Sql,
      /GRANT EXECUTE ON FUNCTION public\.get_slot_catalog\(\) TO (?:anon|PUBLIC)/i
    );

    const playMatch = mig22Sql.match(
      /CREATE OR REPLACE FUNCTION public\.play_slot_spin\(\s*p_user_id uuid,\s*p_room_id uuid,\s*p_bet_amount integer\s*\)[\s\S]*?\$function\$;/i
    );
    assert.ok(playMatch, 'Exact 3-arg play_slot_spin(p_user_id uuid, p_room_id uuid, p_bet_amount integer) must be defined');
    assert.doesNotMatch(mig22Sql, /play_slot_spin\([^)]*,[^)]*,[^)]*,/i, 'play_slot_spin must keep exact 3-arg signature');
    assert.match(
      playMatch[0],
      /IF\s+p_room_id\s+IS NOT NULL\s+AND\s+NOT\s+coalesce\(public\.room_voice_access\(p_room_id\),\s*false\)/i,
      'play_slot_spin must allow p_room_id IS NULL and check room_voice_access(p_room_id) when non-null'
    );
    assert.doesNotMatch(
      playMatch[0],
      /can_manage_live_room|owner_user_id|moderator|is_host/i,
      'play_slot_spin must NOT restrict visitors via host/moderator checks'
    );
    assert.match(
      playMatch[0],
      /INSERT INTO public\.slot_spins[\s\S]*?\bgrid,\s*winning_lines\b[\s\S]*?v_grid_json,\s*v_winning_lines/i,
      'play_slot_spin must insert grid and winning_lines into slot_spins'
    );
    assert.match(
      playMatch[0],
      /ELSIF\s+v_rand\s*<\s*v_jackpot_prob\s*\+\s*v_gift_prob\s*\+\s*0\.05\s+THEN/i,
      'play_slot_spin must use 0.05 big_win probability'
    );
    assert.match(
      playMatch[0],
      /ELSIF\s+v_rand\s*<\s*v_jackpot_prob\s*\+\s*v_gift_prob\s*\+\s*0\.05\s*\+\s*0\.21\s+THEN/i,
      'play_slot_spin must use 0.21 small_win probability'
    );
    assert.match(
      mig22Sql,
      /REVOKE ALL ON FUNCTION public\.play_slot_spin\(uuid,\s*uuid,\s*integer\) FROM PUBLIC,\s*anon;\s*GRANT EXECUTE ON FUNCTION public\.play_slot_spin\(uuid,\s*uuid,\s*integer\) TO authenticated;/i
    );
    assert.match(mig22Sql, /famo_competitions\.require_staff_policy\(\)/i);

    // Tier-matched Jackpot gifts & zero v_trophy_id fallthrough in gift_win for 100 / 500 / 1000
    const oddsSectionMatch = playMatch[0].match(/IF\s+p_bet_amount\s*=\s*100\s+THEN[\s\S]*?END IF;\s*v_rand\s*:=\s*random\(\);/i);
    assert.ok(oddsSectionMatch, 'Tier odds block must exist in play_slot_spin');
    const giftWinSectionMatch = playMatch[0].match(/ELSIF\s+v_rand\s*<\s*v_jackpot_prob\s*\+\s*v_gift_prob\s+THEN[\s\S]*?ELSIF\s+v_rand\s*<\s*v_jackpot_prob\s*\+\s*v_gift_prob\s*\+\s*0\.05\s+THEN/i);
    assert.ok(giftWinSectionMatch, 'gift_win branch must exist in play_slot_spin');

    const giftGemByVar = {
      v_charm_id: 1000,
      v_crown_id: 5000,
      v_diamond_id: 25000,
      v_trophy_id: 100000,
    };
    const expectedPrimaryJackpotVar = {
      100: 'v_charm_id',
      500: 'v_crown_id',
      1000: 'v_diamond_id',
      5000: 'v_trophy_id',
    };

    const bigWinProbMatch = playMatch[0].match(/v_jackpot_prob\s*\+\s*v_gift_prob\s*\+\s*(0\.\d+)\s+THEN/i);
    const smallWinProbMatch = playMatch[0].match(/v_jackpot_prob\s*\+\s*v_gift_prob\s*\+\s*0\.\d+\s*\+\s*(0\.\d+)\s+THEN/i);
    const bigWinProb = Number(bigWinProbMatch[1]);
    const smallWinProb = Number(smallWinProbMatch[1]);
    assert.equal(bigWinProb, 0.05);
    assert.equal(smallWinProb, 0.21);

    const jackpotMultMatch = playMatch[0].match(/v_result_type\s*:=\s*'jackpot'[\s\S]*?v_coins_won\s*:=\s*p_bet_amount\s*\*\s*(\d+)/i);
    const bigMultMatch = playMatch[0].match(/v_result_type\s*:=\s*'big_win'[\s\S]*?v_coins_won\s*:=\s*p_bet_amount\s*\*\s*(\d+)/i);
    const smallMultMatch = playMatch[0].match(/v_result_type\s*:=\s*'small_win'[\s\S]*?v_coins_won\s*:=\s*p_bet_amount\s*\*\s*(\d+)/i);
    const jackpotMult = Number(jackpotMultMatch[1]);
    const bigMult = Number(bigMultMatch[1]);
    const smallMult = Number(smallMultMatch[1]);
    assert.deepEqual([smallMult, bigMult, jackpotMult], [2, 5, 10]);

    // Parse gift_win branches per tier
    const tierConfigs = {};
    for (const bet of [100, 500, 1000, 5000]) {
      const oddsTierRegex = new RegExp(
        `(?:IF|ELSIF)\\s+p_bet_amount\\s*=\\s*${bet}\\s+THEN\\s+v_jackpot_prob\\s*:=\\s*(0\\.\\d+);[\\s\\S]*?v_jackpot_gift_id\\s*:=\\s*COALESCE\\(\\s*(v_[a-z_]+)\\b[\\s\\S]*?v_gift_prob\\s*:=\\s*(0\\.\\d+);`,
        'i'
      );
      const m = oddsSectionMatch[0].match(oddsTierRegex);
      assert.ok(m, `Missing odds definition for bet ${bet}`);
      const jackpotProb = Number(m[1]);
      const jackpotGiftVar = m[2];
      const giftProb = Number(m[3]);
      assert.equal(
        jackpotGiftVar,
        expectedPrimaryJackpotVar[bet],
        `Bet ${bet} jackpot primary gift must be ${expectedPrimaryJackpotVar[bet]}`
      );

      const giftBranchRegex = new RegExp(
        `(?:IF|ELSIF)\\s+p_bet_amount\\s*=\\s*${bet}\\s+THEN([\\s\\S]*?)(?=ELSIF\\s+p_bet_amount|END IF;\\s*v_win_row)`,
        'i'
      );
      const gm = giftWinSectionMatch[0].match(giftBranchRegex);
      assert.ok(gm, `Missing gift_win branch for bet ${bet}`);
      const branchSql = gm[1];

      if (bet !== 5000) {
        assert.doesNotMatch(
          branchSql,
          /\bv_trophy_id\b/,
          `Bet ${bet} gift_win must NEVER fall through into v_trophy_id`
        );
      }

      // Compute exact gift distribution from SQL branch
      const dist = [];
      if (bet === 100) {
        const directMatch = branchSql.match(/v_gift_id\s*:=\s*(v_[a-z_]+)\s*;/i);
        assert.ok(directMatch);
        dist.push({ prob: 1, gems: giftGemByVar[directMatch[1]] });
      } else {
        const condMatches = [...branchSql.matchAll(/(?:IF|ELSIF)\s+v_gift_rand\s*<\s*(0\.\d+)\s+THEN\s+v_gift_id\s*:=\s*COALESCE\(\s*(v_[a-z_]+)/gi)];
        const elseMatch = branchSql.match(/ELSE\s+v_gift_id\s*:=\s*COALESCE\(\s*(v_[a-z_]+)/i);
        assert.ok(condMatches.length >= 1 && elseMatch, `Bet ${bet} must have explicit v_gift_rand splits`);
        let prevThreshold = 0;
        for (const cm of condMatches) {
          const threshold = Number(cm[1]);
          dist.push({ prob: threshold - prevThreshold, gems: giftGemByVar[cm[2]] });
          prevThreshold = threshold;
        }
        dist.push({ prob: 1 - prevThreshold, gems: giftGemByVar[elseMatch[1]] });
      }

      const expectedGiftWinGems = dist.reduce((sum, item) => sum + item.prob * item.gems, 0);
      const jackpotGiftGems = giftGemByVar[jackpotGiftVar];
      const coinRtp = smallWinProb * smallMult + bigWinProb * bigMult + jackpotProb * jackpotMult;
      const giftRtpFace = (jackpotProb * jackpotGiftGems + giftProb * expectedGiftWinGems) / bet;
      const faceValueRtp = coinRtp + giftRtpFace;
      const recycle60Rtp = coinRtp + 0.60 * giftRtpFace;
      const recycle75Rtp = coinRtp + 0.75 * giftRtpFace;

      assert.ok(
        faceValueRtp >= 0.80 && faceValueRtp <= 0.855,
        `Bet ${bet} Face-Value RTP must be in [0.80, 0.855] (got ${(faceValueRtp * 100).toFixed(4)}%)`
      );
      assert.ok(
        recycle60Rtp < 0.80,
        `Bet ${bet} Recycle RTP @ 60% must be < 0.80 (got ${(recycle60Rtp * 100).toFixed(4)}%)`
      );
      assert.ok(
        recycle75Rtp < 0.82,
        `Bet ${bet} Recycle RTP @ 75% must be < 0.82 (got ${(recycle75Rtp * 100).toFixed(4)}%)`
      );

      tierConfigs[bet] = {
        jackpotProb,
        giftProb,
        jackpotGiftGems,
        dist,
        faceValueRtp,
        recycle60Rtp,
        recycle75Rtp,
      };
    }

    // Deterministic seeded Monte Carlo RTP verification across all 4 bet tiers
    let prngState = 0x1022CAFE >>> 0;
    const nextRand = () => {
      prngState = (prngState + 0x6D2B79F5) >>> 0;
      let z = prngState;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
    const MC_SPINS = 120000;
    for (const bet of [100, 500, 1000, 5000]) {
      const cfg = tierConfigs[bet];
      let totalValue = 0;
      for (let i = 0; i < MC_SPINS; i += 1) {
        const r = nextRand();
        const giftR = nextRand();
        if (r < cfg.jackpotProb) {
          totalValue += bet * jackpotMult + cfg.jackpotGiftGems;
        } else if (r < cfg.jackpotProb + cfg.giftProb) {
          let cum = 0;
          let pickedGems = cfg.dist[cfg.dist.length - 1].gems;
          for (const item of cfg.dist) {
            cum += item.prob;
            if (giftR < cum) {
              pickedGems = item.gems;
              break;
            }
          }
          totalValue += pickedGems;
        } else if (r < cfg.jackpotProb + cfg.giftProb + bigWinProb) {
          totalValue += bet * bigMult;
        } else if (r < cfg.jackpotProb + cfg.giftProb + bigWinProb + smallWinProb) {
          totalValue += bet * smallMult;
        }
      }
      const simFaceRtp = totalValue / (MC_SPINS * bet);
      assert.ok(
        Math.abs(simFaceRtp - cfg.faceValueRtp) < 0.015,
        `Bet ${bet} Monte Carlo RTP (${(simFaceRtp * 100).toFixed(2)}%) must match analytical (${(cfg.faceValueRtp * 100).toFixed(2)}%)`
      );
      assert.ok(
        simFaceRtp >= 0.79 && simFaceRtp <= 0.87,
        `Bet ${bet} Monte Carlo RTP (${(simFaceRtp * 100).toFixed(2)}%) out of expected sanity window`
      );
    }

    // Cross-file verification: min_bet & payJackpotReward match across SQL, SlotGame.jsx & en.json
    const slotGameSrc = readRepoFile('src/components/room/SlotGame.jsx');
    const enObj = JSON.parse(readRepoFile('src/locales/en.json'));
    const enLeaves = flattenLeaves(enObj);
    const expectedMinBetByCode = [
      ['slot_lucky_charm', 100, 1000],
      ['slot_magic_crown', 500, 5000],
      ['slot_diamond_heart', 1000, 25000],
      ['slot_legendary_trophy', 5000, 100000],
    ];
    for (const [code, minBet, gems] of expectedMinBetByCode) {
      assert.match(
        slotGameSrc,
        new RegExp(`code:\\s*'${code}'[^}]*gems_awarded:\\s*${gems}[^}]*min_bet:\\s*${minBet}`),
        `SlotGame.jsx FALLBACK_CATALOG_GIFTS must map ${code} to ${gems} gems and min_bet ${minBet}`
      );
    }
    assert.match(
      slotGameSrc,
      /s2\.slotGame\.payJackpotReward[\s\S]*?defaultValue:\s*'10× Bet \+ Tier Bag Gift'/,
      'SlotGame.jsx payJackpotReward defaultValue must match 10× Bet + Tier Bag Gift'
    );
    assert.equal(enLeaves.get('s2.slotGame.payJackpotReward'), '10× Bet + Tier Bag Gift');

    // 1b. Forbidden patterns across ALL new/rebuilt Slot files + GamesArcadePage Slots sections
    const slotFiles = [
      'src/lib/slotPolicy.js',
      'src/components/games/SlotGameIcon.jsx',
      'src/components/games/SlotSymbolSvg.jsx',
      'src/components/games/SlotReelGrid.jsx',
      'src/components/games/slotSoundEngine.js',
      'src/components/room/SlotGame.jsx',
    ];
    const forbiddenTokens = [
      'backdrop-blur',
      'blur-2xl',
      'blur-3xl',
      'animate-bounce',
      'filter: drop-shadow',
      '<filter',
    ];

    for (const relPath of slotFiles) {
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

    const arcadeSrc = readRepoFile('src/pages/GamesArcadePage.jsx');
    const slotCardIdx = arcadeSrc.indexOf('data-testid="arcade-game-card-slots"');
    const slotThemeIdx = arcadeSrc.indexOf('data-testid="arcade-theme-bg-slots"');
    const slotStageIdx = arcadeSrc.indexOf('data-game="slots"');
    assert.ok(slotCardIdx > 0 && slotThemeIdx > 0 && slotStageIdx > 0, 'GamesArcadePage must render Slots card, theme backdrop, and stage');
    const arcadeSlotSnippets = [
      arcadeSrc.slice(Math.max(0, slotCardIdx - 120), slotCardIdx + 2800),
      arcadeSrc.slice(Math.max(0, slotThemeIdx - 120), slotThemeIdx + 1200),
      arcadeSrc.slice(Math.max(0, slotStageIdx - 120), slotStageIdx + 1600),
    ];
    for (const snip of arcadeSlotSnippets) {
      const code = stripJsComments(snip);
      for (const tok of forbiddenTokens) {
        assert.equal(snip.includes(tok), false, `GamesArcadePage Slots section must NOT contain ${tok}`);
      }
      assert.doesNotMatch(code, /\bwindow\.alert\b/);
      assert.doesNotMatch(code, /\bwindow\.confirm\b/);
    }

    // 1c. Broadcast & LiveRoomPage boundary hygiene
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, 'src/pages/LiveBroadcastPage.jsx')),
      false,
      'LiveBroadcastPage.jsx does not exist; BroadcastPage.jsx is the broadcast entry'
    );
    for (const bcFile of ['src/pages/BroadcastPage.jsx', 'src/pages/BroadcastPageLegacy.jsx']) {
      const bcSrc = readRepoFile(bcFile);
      assert.doesNotMatch(bcSrc, /\bSlotGame\b|\bslotPolicy\b|\bSlotGameIcon\b/, `${bcFile} must have ZERO SlotGame imports`);
    }
    const broadcastDiff = execSync('git diff -- src/pages/BroadcastPage.jsx src/pages/BroadcastPageLegacy.jsx', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    assert.equal(broadcastDiff.trim(), '', 'Broadcast pages must have empty git diff');

    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    assert.match(liveRoomSrc, /const openSlotStage = useCallback\(\(\) => \{/);
    assert.match(liveRoomSrc, /const \[slotMinimized,\s*setSlotMinimized\] = useState\(false\);/);
    assert.match(liveRoomSrc, /\(showSlotGame && !slotMinimized\)/);
    assert.match(liveRoomSrc, /evaluateSlotWinAnnouncements\(/);
    assert.match(liveRoomSrc, /if\s*\(gameId\s*===\s*'slots'\)\s*openSlotStage\(\)/);
    assert.match(liveRoomSrc, /<SlotGame[\s\S]*?inlineStage=\{true\}[\s\S]*?standalone=\{false\}[\s\S]*?minimized=\{slotMinimized\}/);

    // 1d. 21-locale key parity, placeholder parity & canonical en.json copy
    const expectedEnCopy = {
      's2.slotGame.title': 'Lucky Slots',
      's2.slotGame.subtitle': 'Spin the 4×4 luxury reels & win coins or exclusive Bag gifts!',
      's2.slotGame.soloBadge': 'Solo 4×4',
      's2.slotGame.tabPlay': 'Play',
      's2.slotGame.tabPayTable': 'Pay Table',
      's2.slotGame.tabBag': 'Gift Bag',
      's2.slotGame.paylinesRule': '4 horizontal paylines across the 4×4 reels',
      's2.slotGame.payJackpotReward': '10× Bet + Tier Bag Gift',
      's2.slotGame.resultNoWin': 'Try Again',
      's2.slotGame.resultSmallWin': '✨ WIN!',
      's2.slotGame.resultBigWin': '🔥 BIG WIN!',
      's2.slotGame.resultGiftWin': '🎁 GIFT WIN!',
      's2.slotGame.resultJackpot': '🏆 JACKPOT!',
      's2.slotGame.notEnoughCoins': 'Not enough coins for this bet.',
      's2.slotGame.turboMode': 'Turbo',
      's2.slotGame.autoSpinOff': 'Auto',
      's2.slotGame.stopAutoSpin': 'Stop Auto',
      's2.slotGame.minimize': 'Minimize',
      's2.slotGame.restore': 'Restore',
      's2.slotGame.giftAddedToBag': '{{giftName}} added to your Bag!',
      's2.slotGame.gifts.slot_lucky_charm': 'Lucky Charm',
      's2.slotGame.gifts.slot_magic_crown': 'Magic Crown',
      's2.slotGame.gifts.slot_diamond_heart': 'Diamond Heart',
      's2.slotGame.gifts.slot_legendary_trophy': 'Legendary Trophy',
      's2.roomChat.wonSlotGame': 'won in Lucky Slots',
      's2.roomChat.wonSlotJackpot': 'hit the Lucky Slots JACKPOT',
      's2.roomChat.wonSlotGift': 'won a gift in Lucky Slots',
      's2.roomCore.wonVerb': 'won',
      's2.roomCore.inGamePreposition': 'in',
      's2.liveRoom.wonGameBanner': 'Won {{reward}} in {{gameName}}',
      's2.liveRoom.gameBannerSlots': '🎰 Lucky Slots',
      's2.liveRoom.gameBannerSpin': '🎡 Spin Wheel',
      's2.liveRoom.gameBannerRace': '🎲 Snakes & Ladders',
      's2.liveRoom.gameBannerLudo': '🎯 Ludo',
      's2.liveRoom.gameBannerLudo2v2': '🎯 Ludo 2v2',
      's2.liveRoom.gameBannerTrivia': '🧠 Dash Quiz',
      's2.liveRoom.ludoTeamBannerSubject': 'Team {{team}} ({{names}})',
      's2.liveRoom.eachWonAmount': '🪙 {{amount}} each',
      'phase10.arcade.slotsGameTitle': 'Lucky Slots 4×4',
      'phase10.arcade.slotsBadge': '4×4',
      'phase10.homeShelf.slotsCardDesc': 'Spin the 4×4 luxury reels & win coins or Bag gifts',
    };

    for (const [k, expectedVal] of Object.entries(expectedEnCopy)) {
      assert.equal(enLeaves.get(k), expectedVal, `en.json key ${k} must match English canonical copy`);
    }

    const phase1022BannerKeys = [
      's2.slotGame.payJackpotReward',
      's2.roomCore.wonVerb',
      's2.roomCore.inGamePreposition',
      's2.liveRoom.wonGameBanner',
      's2.liveRoom.gameBannerSlots',
      's2.liveRoom.gameBannerSpin',
      's2.liveRoom.gameBannerRace',
      's2.liveRoom.gameBannerLudo',
      's2.liveRoom.gameBannerLudo2v2',
      's2.liveRoom.gameBannerTrivia',
      's2.liveRoom.ludoTeamBannerSubject',
      's2.liveRoom.eachWonAmount',
    ];

    const requiredSlotKeys = [
      ...new Set([
        ...[...enLeaves.keys()].filter(
          (k) =>
            k.startsWith('s2.slotGame.') ||
            k.startsWith('phase10.arcade.slots') ||
            k === 's2.roomChat.wonSlotGame' ||
            k === 's2.roomChat.wonSlotJackpot' ||
            k === 's2.roomChat.wonSlotGift' ||
            k === 'phase10.homeShelf.slotsCardDesc'
        ),
        ...phase1022BannerKeys,
      ]),
    ];
    assert.ok(requiredSlotKeys.length >= 81, `Expected full set of Slot + Event Banner keys (got ${requiredSlotKeys.length})`);

    for (const loc of REQUIRED_LOCALES) {
      const locObj = JSON.parse(readRepoFile(`src/locales/${loc}.json`));
      const leaves = flattenLeaves(locObj);
      assert.equal(leaves.size, enLeaves.size, `${loc}.json leaf count (${leaves.size}) must match en.json (${enLeaves.size})`);
      for (const key of requiredSlotKeys) {
        assert.ok(leaves.has(key), `${loc}.json missing required Slot key ${key}`);
        const val = leaves.get(key);
        const enVal = enLeaves.get(key);
        assert.equal(typeof val, 'string', `${loc}.json key ${key} must be a string`);
        assert.ok(val.trim().length > 0, `${loc}.json key ${key} must not be empty`);
        assert.deepEqual(
          extractPlaceholders(val),
          extractPlaceholders(enVal),
          `${loc}.json key ${key} placeholders mismatch`
        );
      }
    }
  });

  test('2. slotPolicy.js unit & invariant tests (announcement thresholds, 4x4 paylines, normalization, EN/AR gift names, decorative grid)', async () => {
    const { slotPolicy, i18next } = bundle;
    const {
      evaluateSlotWinAnnouncements,
      detectRowMatchLines,
      normalizeSlotSymbol,
      resolveSlotGiftName,
      createDecorativeSlotGrid,
      SLOT_SYMBOL_KEYS,
    } = slotPolicy;

    // 2a. Announcement thresholds (strict > 5000 exclusive, >= 50000 global)
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'no_win', coinsWon: 0 }), {
      isWin: false,
      totalWinValue: 0,
      shouldPostChat: false,
      shouldTriggerBanner: false,
      isGlobalBanner: false,
    });
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'small_win', coinsWon: 200 }), {
      isWin: true,
      totalWinValue: 200,
      shouldPostChat: true,
      shouldTriggerBanner: false,
      isGlobalBanner: false,
    });
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'big_win', coinsWon: 5000 }), {
      isWin: true,
      totalWinValue: 5000,
      shouldPostChat: true,
      shouldTriggerBanner: false,
      isGlobalBanner: false,
    }, '5000 coins exact must NEVER trigger banner');
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'big_win', coinsWon: 5001 }), {
      isWin: true,
      totalWinValue: 5001,
      shouldPostChat: true,
      shouldTriggerBanner: true,
      isGlobalBanner: false,
    });
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'big_win', coinsWon: 10000 }), {
      isWin: true,
      totalWinValue: 10000,
      shouldPostChat: true,
      shouldTriggerBanner: true,
      isGlobalBanner: false,
    });
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'big_win', coinsWon: 25000 }), {
      isWin: true,
      totalWinValue: 25000,
      shouldPostChat: true,
      shouldTriggerBanner: true,
      isGlobalBanner: false,
    });
    assert.deepEqual(evaluateSlotWinAnnouncements({ resultType: 'jackpot', coinsWon: 50000 }), {
      isWin: true,
      totalWinValue: 50000,
      shouldPostChat: true,
      shouldTriggerBanner: true,
      isGlobalBanner: true,
    });

    // All 4 slot gifts
    assert.deepEqual(
      evaluateSlotWinAnnouncements({ resultType: 'gift_win', coinsWon: 0, giftId: 1, giftName: 'Lucky Charm', giftGems: 1000 }),
      { isWin: true, totalWinValue: 1000, shouldPostChat: true, shouldTriggerBanner: false, isGlobalBanner: false }
    );
    assert.deepEqual(
      evaluateSlotWinAnnouncements({ resultType: 'gift_win', coinsWon: 0, giftId: 2, giftName: 'Magic Crown', giftGems: 5000 }),
      { isWin: true, totalWinValue: 5000, shouldPostChat: true, shouldTriggerBanner: false, isGlobalBanner: false },
      'Magic Crown (5000 gems exact) must post chat and NOT trigger banner'
    );
    assert.deepEqual(
      evaluateSlotWinAnnouncements({ resultType: 'gift_win', coinsWon: 0, giftId: 3, giftName: 'Diamond Heart', giftGems: 25000 }),
      { isWin: true, totalWinValue: 25000, shouldPostChat: true, shouldTriggerBanner: true, isGlobalBanner: false }
    );
    assert.deepEqual(
      evaluateSlotWinAnnouncements({ resultType: 'gift_win', coinsWon: 0, giftId: 4, giftName: 'Legendary Trophy', giftGems: 100000 }),
      { isWin: true, totalWinValue: 100000, shouldPostChat: true, shouldTriggerBanner: true, isGlobalBanner: true }
    );
    assert.deepEqual(
      evaluateSlotWinAnnouncements({ resultType: 'jackpot', coinsWon: 50000, giftId: 4, giftName: 'Legendary Trophy', giftGems: 100000 }),
      { isWin: true, totalWinValue: 150000, shouldPostChat: true, shouldTriggerBanner: true, isGlobalBanner: true }
    );

    // 2b. detectRowMatchLines
    const sampleGrid = [
      ['cherry', 'cherry', 'cherry', 'lemon'],
      ['bell', 'grape', 'grape', 'grape'],
      ['diamond', 'diamond', 'diamond', 'diamond'],
      ['🍒', '🍋', '⭐', '🔔'],
    ];
    assert.deepEqual(detectRowMatchLines(sampleGrid), [
      { line_index: 0, symbol: 'cherry', match_count: 3, cells: [[0, 0], [0, 1], [0, 2]] },
      { line_index: 1, symbol: 'grape', match_count: 3, cells: [[1, 1], [1, 2], [1, 3]] },
      { line_index: 2, symbol: 'diamond', match_count: 4, cells: [[2, 0], [2, 1], [2, 2], [2, 3]] },
    ]);
    assert.deepEqual(detectRowMatchLines(null), []);

    // 2c. normalizeSlotSymbol
    assert.equal(normalizeSlotSymbol('cherry'), 'cherry');
    assert.equal(normalizeSlotSymbol('  TROPHY  '), 'trophy');
    assert.equal(normalizeSlotSymbol('🍒'), 'cherry');
    assert.equal(normalizeSlotSymbol('🍋'), 'lemon');
    assert.equal(normalizeSlotSymbol('🍇'), 'grape');
    assert.equal(normalizeSlotSymbol('⭐'), 'star');
    assert.equal(normalizeSlotSymbol('⭐️'), 'star');
    assert.equal(normalizeSlotSymbol('🔔'), 'bell');
    assert.equal(normalizeSlotSymbol('💎'), 'diamond');
    assert.equal(normalizeSlotSymbol('🏆'), 'trophy');
    assert.equal(normalizeSlotSymbol('🎰'), 'star');
    assert.equal(normalizeSlotSymbol(null), 'star');
    assert.equal(normalizeSlotSymbol('unknown_sym'), 'star');

    // 2d. resolveSlotGiftName in real en & ar i18next instances
    const enJson = JSON.parse(readRepoFile('src/locales/en.json'));
    const arJson = JSON.parse(readRepoFile('src/locales/ar.json'));
    const enI18n = i18next.createInstance();
    const arI18n = i18next.createInstance();
    await enI18n.init({ lng: 'en', resources: { en: { translation: enJson } } });
    await arI18n.init({ lng: 'ar', resources: { ar: { translation: arJson } } });

    const enT = enI18n.t.bind(enI18n);
    const arT = arI18n.t.bind(arI18n);

    assert.equal(resolveSlotGiftName(enT, 'slot_lucky_charm', 'Fallback'), 'Lucky Charm');
    assert.equal(resolveSlotGiftName(enT, 'slot_magic_crown', 'Fallback'), 'Magic Crown');
    assert.equal(resolveSlotGiftName(enT, 'slot_diamond_heart', 'Fallback'), 'Diamond Heart');
    assert.equal(resolveSlotGiftName(enT, 'slot_legendary_trophy', 'Fallback'), 'Legendary Trophy');

    assert.equal(resolveSlotGiftName(arT, 'slot_lucky_charm', 'Fallback'), arJson.s2.slotGame.gifts.slot_lucky_charm);
    assert.equal(resolveSlotGiftName(arT, 'slot_magic_crown', 'Fallback'), arJson.s2.slotGame.gifts.slot_magic_crown);
    assert.equal(resolveSlotGiftName(arT, 'slot_diamond_heart', 'Fallback'), arJson.s2.slotGame.gifts.slot_diamond_heart);
    assert.equal(resolveSlotGiftName(arT, 'slot_legendary_trophy', 'Fallback'), arJson.s2.slotGame.gifts.slot_legendary_trophy);
    assert.equal(resolveSlotGiftName(null, 'slot_lucky_charm', 'Lucky Charm'), 'Lucky Charm');

    // 2e. createDecorativeSlotGrid: 4x4 with 0 accidental matching rows
    const decoGrid = createDecorativeSlotGrid();
    assert.equal(decoGrid.length, 4);
    for (const row of decoGrid) {
      assert.equal(row.length, 4);
      for (const cell of row) {
        assert.ok(SLOT_SYMBOL_KEYS.includes(cell));
      }
    }
    assert.deepEqual(detectRowMatchLines(decoGrid), [], 'Decorative grid must have 0 accidental winning rows');
  });

  test('3. SlotGameIcon, SlotSymbolSvg (unique SVG IDs + zero filters) & slotSoundEngine singleton AudioContext/mute persistence', () => {
    const dom = installMiniDom();
    const { React, renderToStaticMarkup, SlotGameIcon, SlotSymbolSvg, slotSoundEngine } = bundle;

    try {
      // 3a. SlotGameIcon mounted twice -> unique gradient/clip IDs + live dot + zero filters
      const twoIconsHtml = renderToStaticMarkup(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(SlotGameIcon, { size: 48, live: false }),
          React.createElement(SlotGameIcon, { size: 64, live: true })
        )
      );
      const iconMatches = twoIconsHtml.match(/data-testid="slot-game-icon"/g) || [];
      assert.equal(iconMatches.length, 2, 'Two SlotGameIcon mounts must both render');
      assert.equal(twoIconsHtml.includes('<filter'), false);
      assert.equal(twoIconsHtml.includes('filter:'), false);
      assert.match(twoIconsHtml, /bg-emerald-400/, 'live=true must render emerald live dot');
      assert.match(twoIconsHtml, /ring-amber-400\/85/, 'live=true must render amber live ring');

      const iconIds = collectSvgDefIds(twoIconsHtml);
      assert.ok(iconIds.length >= 16, 'Expected gradient and clipPath IDs on both icons');
      assert.equal(new Set(iconIds).size, iconIds.length, 'Two SlotGameIcon mounts must have 100% unique SVG <defs> IDs');

      // 3b. SlotSymbolSvg all 7 canonical symbols + all 7 emojis + unique IDs + zero filter
      const symbolCases = [
        ['cherry', '🍒'],
        ['lemon', '🍋'],
        ['grape', '🍇'],
        ['star', '⭐'],
        ['bell', '🔔'],
        ['diamond', '💎'],
        ['trophy', '🏆'],
      ];
      for (const [key, emoji] of symbolCases) {
        const keyHtml = renderToStaticMarkup(React.createElement(SlotSymbolSvg, { symbol: key, size: 40 }));
        const emojiHtml = renderToStaticMarkup(React.createElement(SlotSymbolSvg, { symbol: emoji, size: 40 }));
        assert.match(keyHtml, new RegExp(`data-testid="slot-symbol-${key}"`));
        assert.match(emojiHtml, new RegExp(`data-testid="slot-symbol-${key}"`));
        assert.equal(keyHtml.includes('<filter'), false);
        assert.equal(keyHtml.includes('filter:'), false);
        assert.equal(emojiHtml.includes('filter:'), false);
      }

      const twoSymbolsHtml = renderToStaticMarkup(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(SlotSymbolSvg, { symbol: 'diamond' }),
          React.createElement(SlotSymbolSvg, { symbol: '💎' })
        )
      );
      const symIds = collectSvgDefIds(twoSymbolsHtml);
      assert.ok(symIds.length >= 4);
      assert.equal(new Set(symIds).size, symIds.length, 'Two SlotSymbolSvg mounts must have 100% unique gradient IDs');

      // 3c. slotSoundEngine headless safety (AudioContext undefined)
      slotSoundEngine.setSlotMuted(false);
      assert.equal(slotSoundEngine.getSlotMuted(), false);
      slotSoundEngine.playSpinStart();
      for (let c = 0; c < 4; c += 1) slotSoundEngine.playReelStop(c);
      slotSoundEngine.playAnticipation();
      slotSoundEngine.playSmallWin();
      slotSoundEngine.playBigWin();
      slotSoundEngine.playGiftWin();
      slotSoundEngine.playJackpot();
      slotSoundEngine.playNoWin();

      // 3d. slotSoundEngine with MockAudioContext + mute persistence + single AudioContext
      let ctxCount = 0;
      let oscCount = 0;
      const gainHistory = [];
      class MockAudioContext {
        constructor() {
          ctxCount += 1;
          this.state = 'suspended';
          this.currentTime = 2.0;
          this.destination = { node: 'dest' };
        }
        resume() {
          this.state = 'running';
          return Promise.resolve();
        }
        createGain() {
          return {
            gain: {
              setValueAtTime: (val) => gainHistory.push(val),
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

      assert.equal(slotSoundEngine.setSlotMuted(true), true);
      assert.equal(slotSoundEngine.getSlotMuted(), true);
      assert.equal(globalThis.localStorage.getItem('famo_slot_muted'), '1');
      slotSoundEngine.playSpinStart();
      slotSoundEngine.playReelStop(0);
      slotSoundEngine.playAnticipation();
      slotSoundEngine.playSmallWin();
      slotSoundEngine.playBigWin();
      slotSoundEngine.playGiftWin();
      slotSoundEngine.playJackpot();
      slotSoundEngine.playNoWin();
      assert.equal(oscCount, 0, 'Muted sound engine must synthesize 0 tones');

      assert.equal(slotSoundEngine.setSlotMuted(false), false);
      assert.equal(slotSoundEngine.getSlotMuted(), false);
      assert.equal(globalThis.localStorage.getItem('famo_slot_muted'), '0');
      slotSoundEngine.playSpinStart();
      for (let c = 0; c < 4; c += 1) slotSoundEngine.playReelStop(c);
      slotSoundEngine.playAnticipation();
      slotSoundEngine.playSmallWin();
      slotSoundEngine.playBigWin();
      slotSoundEngine.playGiftWin();
      slotSoundEngine.playJackpot();
      slotSoundEngine.playNoWin();

      assert.equal(ctxCount, 1, 'slotSoundEngine must reuse exactly 1 singleton AudioContext');
      assert.ok(oscCount >= 30, `Expected all sound functions to schedule oscillators (got ${oscCount})`);
      assert.ok(gainHistory.some((v) => v > 0.05 && v <= 0.25), 'Master gain must be configured cleanly');
    } finally {
      dom.restore();
    }
  });

  test('4. SlotReelGrid renders 4x4 grid, velocity-preserving normal/turbo timings & anticipation, decel attributes & settled paylines', async (t) => {
    const dom = installMiniDom();
    const { React, act, createRoot, SlotReelGrid, getSlotReelMotion } = bundle;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const antGrid = [
      ['cherry', 'cherry', 'cherry', 'lemon'],
      ['lemon', 'grape', 'star', 'bell'],
      ['bell', 'star', 'lemon', 'grape'],
      ['grape', 'lemon', 'bell', 'cherry'],
    ];
    const noAntGrid = [
      ['cherry', 'lemon', 'grape', 'star'],
      ['bell', 'diamond', 'trophy', 'cherry'],
      ['star', 'cherry', 'lemon', 'bell'],
      ['grape', 'bell', 'star', 'diamond'],
    ];
    const winningLines = [
      { line_index: 0, symbol: 'cherry', match_count: 3, cells: [[0, 0], [0, 1], [0, 2]] },
    ];

    try {
      // 4a. getSlotReelMotion velocity & passThrough invariants
      const normalNoAnt = getSlotReelMotion(false, false);
      const normalAnt = getSlotReelMotion(false, true);
      const turboNoAnt = getSlotReelMotion(true, false);
      const turboAnt = getSlotReelMotion(true, true);

      assert.deepEqual(normalNoAnt, { delays: [1400, 1950, 2500, 3150], passThroughCounts: [18, 27, 36, 46], loopDurationMs: 320 });
      assert.deepEqual(normalAnt, { delays: [1400, 1950, 2500, 3850], passThroughCounts: [18, 27, 36, 58], loopDurationMs: 320 });
      assert.deepEqual(turboNoAnt, { delays: [640, 900, 1160, 1460], passThroughCounts: [12, 18, 24, 31], loopDurationMs: 200 });
      assert.deepEqual(turboAnt, { delays: [640, 900, 1160, 1780], passThroughCounts: [12, 18, 24, 38], loopDurationMs: 200 });

      for (const [label, motion, minVel, maxVel] of [
        ['normal-no-ant', normalNoAnt, 15.0, 16.8],
        ['normal-ant', normalAnt, 15.0, 16.8],
        ['turbo-no-ant', turboNoAnt, 23.0, 25.5],
        ['turbo-ant', turboAnt, 23.0, 25.5],
      ]) {
        for (let c = 0; c < 4; c += 1) {
          if (c > 0) {
            assert.ok(
              motion.passThroughCounts[c] > motion.passThroughCounts[c - 1],
              `${label} col ${c} passThrough (${motion.passThroughCounts[c]}) must strictly exceed col ${c - 1} (${motion.passThroughCounts[c - 1]})`
            );
          }
          const vel = (motion.passThroughCounts[c] + 4) / (motion.delays[c] / 1000);
          assert.ok(
            vel >= minVel && vel <= maxVel,
            `${label} col ${c} velocity (${vel.toFixed(2)} cells/s) must be in [${minVel}, ${maxVel}]`
          );
        }
      }

      // 4b. Idle state renders 4x4 grid, 4 cols, 16 cells
      await act(async () => {
        root.render(React.createElement(SlotReelGrid, { grid: antGrid, phase: 'idle', spinId: 0 }));
      });
      const gridEl = host.querySelector('[data-testid="slot-reel-grid"]');
      assert.ok(gridEl);
      assert.equal(gridEl.getAttribute('data-rows'), '4');
      assert.equal(gridEl.getAttribute('data-cols'), '4');
      for (let c = 0; c < 4; c += 1) {
        const colEl = host.querySelector(`[data-testid="slot-reel-col-${c}"]`);
        assert.ok(colEl, `Missing slot-reel-col-${c}`);
        assert.equal(colEl.getAttribute('data-state'), 'idle');
      }
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          assert.ok(host.querySelector(`[data-testid="slot-cell-${r}-${c}"]`), `Missing slot-cell-${r}-${c}`);
        }
      }

      // 4c. Fake timers: Normal anticipation [1400, 1950, 2500, 3850]ms + rendered data-pass-through / data-duration-ms
      t.mock.timers.enable({ apis: ['setTimeout'] });
      let stopOrder = [];
      let allStoppedCalls = 0;

      const verifyDecelAttrs = (motion) => {
        for (let c = 0; c < 4; c += 1) {
          const colEl = host.querySelector(`[data-testid="slot-reel-col-${c}"]`);
          const decelStrip = colEl?.querySelector('[data-pass-through]');
          assert.ok(decelStrip, `Col ${c} must render decel strip with data-pass-through`);
          assert.equal(decelStrip.getAttribute('data-pass-through'), String(motion.passThroughCounts[c]));
          assert.equal(decelStrip.getAttribute('data-duration-ms'), String(motion.delays[c]));
        }
      };

      await act(async () => {
        root.render(
          React.createElement(SlotReelGrid, {
            grid: antGrid,
            phase: 'decelerating',
            spinId: 1,
            turbo: false,
            instantReveal: false,
            onColumnStop: (col, meta) => stopOrder.push({ col, anticipation: meta?.anticipation }),
            onAllStopped: () => { allStoppedCalls += 1; },
          })
        );
      });

      assert.equal(host.querySelector('[data-testid="slot-reel-col-0"]').getAttribute('data-state'), 'spinning');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-1"]').getAttribute('data-state'), 'spinning');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-2"]').getAttribute('data-state'), 'spinning');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'anticipation');
      verifyDecelAttrs(normalAnt);
      assert.equal(stopOrder.length, 0);

      await act(async () => { t.mock.timers.tick(1400); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0]);
      assert.equal(host.querySelector('[data-testid="slot-reel-col-0"]').getAttribute('data-state'), 'stopped');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'anticipation');

      await act(async () => { t.mock.timers.tick(550); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1]);
      assert.equal(host.querySelector('[data-testid="slot-reel-col-1"]').getAttribute('data-state'), 'stopped');

      await act(async () => { t.mock.timers.tick(550); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2]);
      assert.equal(host.querySelector('[data-testid="slot-reel-col-2"]').getAttribute('data-state'), 'stopped');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'anticipation');
      assert.equal(allStoppedCalls, 0);

      await act(async () => { t.mock.timers.tick(1349); });
      assert.equal(allStoppedCalls, 0, 'Anticipation col 3 must hold until 3850ms');
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'anticipation');

      await act(async () => { t.mock.timers.tick(1); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2, 3]);
      assert.ok(stopOrder.every((x) => x.anticipation === true));
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'stopped');
      assert.equal(allStoppedCalls, 1, 'onAllStopped must fire once col 3 stops');

      // 4d. Normal non-anticipation [1400, 1950, 2500, 3150]ms
      stopOrder = [];
      allStoppedCalls = 0;
      await act(async () => {
        root.render(
          React.createElement(SlotReelGrid, {
            grid: noAntGrid,
            phase: 'decelerating',
            spinId: 2,
            turbo: false,
            instantReveal: false,
            onColumnStop: (col, meta) => stopOrder.push({ col, anticipation: meta?.anticipation }),
            onAllStopped: () => { allStoppedCalls += 1; },
          })
        );
      });
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'spinning');
      verifyDecelAttrs(normalNoAnt);
      await act(async () => { t.mock.timers.tick(1400); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0]);
      await act(async () => { t.mock.timers.tick(550); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1]);
      await act(async () => { t.mock.timers.tick(550); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2]);
      await act(async () => { t.mock.timers.tick(649); });
      assert.equal(allStoppedCalls, 0, 'Normal col 3 must hold until 3150ms');
      await act(async () => { t.mock.timers.tick(1); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2, 3]);
      assert.ok(stopOrder.every((x) => x.anticipation === false));
      assert.equal(allStoppedCalls, 1);

      // 4e. Turbo non-anticipation [640, 900, 1160, 1460]ms
      stopOrder = [];
      allStoppedCalls = 0;
      await act(async () => {
        root.render(
          React.createElement(SlotReelGrid, {
            grid: noAntGrid,
            phase: 'decelerating',
            spinId: 3,
            turbo: true,
            instantReveal: false,
            onColumnStop: (col, meta) => stopOrder.push({ col, anticipation: meta?.anticipation }),
            onAllStopped: () => { allStoppedCalls += 1; },
          })
        );
      });
      verifyDecelAttrs(turboNoAnt);
      await act(async () => { t.mock.timers.tick(640); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0]);
      await act(async () => { t.mock.timers.tick(260); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1]);
      await act(async () => { t.mock.timers.tick(260); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2]);
      await act(async () => { t.mock.timers.tick(299); });
      assert.equal(allStoppedCalls, 0, 'Turbo non-ant col 3 must hold until 1460ms');
      await act(async () => { t.mock.timers.tick(1); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2, 3]);
      assert.equal(allStoppedCalls, 1);

      // 4f. Turbo anticipation [640, 900, 1160, 1780]ms
      stopOrder = [];
      allStoppedCalls = 0;
      await act(async () => {
        root.render(
          React.createElement(SlotReelGrid, {
            grid: antGrid,
            phase: 'decelerating',
            spinId: 4,
            turbo: true,
            instantReveal: false,
            onColumnStop: (col, meta) => stopOrder.push({ col, anticipation: meta?.anticipation }),
            onAllStopped: () => { allStoppedCalls += 1; },
          })
        );
      });
      assert.equal(host.querySelector('[data-testid="slot-reel-col-3"]').getAttribute('data-state'), 'anticipation');
      verifyDecelAttrs(turboAnt);
      await act(async () => { t.mock.timers.tick(1160); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2]);
      await act(async () => { t.mock.timers.tick(619); });
      assert.equal(allStoppedCalls, 0, 'Turbo anticipation col 3 must hold until 1780ms');
      await act(async () => { t.mock.timers.tick(1); });
      assert.deepEqual(stopOrder.map((x) => x.col), [0, 1, 2, 3]);
      assert.ok(stopOrder.every((x) => x.anticipation === true));
      assert.equal(allStoppedCalls, 1);

      t.mock.timers.reset();

      // 4g. Settled state -> SVG payline, winning cells data-winning="true", non-winning cells opacity-45
      await act(async () => {
        root.render(
          React.createElement(SlotReelGrid, {
            grid: antGrid,
            winningLines,
            phase: 'settled',
            spinId: 1,
          })
        );
      });

      assert.ok(host.querySelector('[data-testid="slot-payline-0"]'), 'Settled winning line must render SVG slot-payline-0');
      const winSet = new Set(['0-0', '0-1', '0-2']);
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          const cell = host.querySelector(`[data-testid="slot-cell-${r}-${c}"]`);
          const isWin = winSet.has(`${r}-${c}`);
          assert.equal(cell.getAttribute('data-winning'), isWin ? 'true' : 'false');
          assert.equal(
            cell.className.includes('opacity-45'),
            !isWin,
            `Cell ${r}-${c} opacity-45 must be ${!isWin}`
          );
        }
      }
    } finally {
      t.mock.timers.reset();
      await act(async () => { root.unmount(); });
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('5. SlotGame Voice Room inlineStage & Standalone Arcade flows (minimize/restore, tabs, spin lifecycle, errors without alert, turbo/auto-spin)', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      I18nextProvider,
      initReactI18next,
      i18next,
      SlotGame,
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
    const rpcCalls = [];
    let bagItemsState = [
      {
        id: 'bag-1',
        gift_code: 'slot_lucky_charm',
        gift_name: 'Lucky Charm',
        gift_icon: 'https://cdn.example.com/lucky_charm.png',
        gems_awarded: 1000,
        quantity: 2,
      },
    ];
    let nextSpinOutcome = null;

    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'get_slot_catalog') {
        return {
          data: {
            success: true,
            bets: [100, 500, 1000, 5000],
            grid_size: 4,
            paylines: 4,
            multipliers: { small_win: 2, big_win: 5, jackpot: 10 },
            gifts: [
              { id: 1, code: 'slot_lucky_charm', name_en: 'Lucky Charm', gems_awarded: 1000, min_bet: 100 },
              { id: 2, code: 'slot_magic_crown', name_en: 'Magic Crown', gems_awarded: 5000, min_bet: 500 },
              { id: 3, code: 'slot_diamond_heart', name_en: 'Diamond Heart', gems_awarded: 25000, min_bet: 1000 },
              { id: 4, code: 'slot_legendary_trophy', name_en: 'Legendary Trophy', gems_awarded: 100000, min_bet: 5000 },
            ],
          },
          error: null,
        };
      }
      if (fn === 'get_user_bag') {
        return {
          data: { success: true, items: bagItemsState },
          error: null,
        };
      }
      if (fn === 'play_slot_spin') {
        if (typeof nextSpinOutcome === 'function') {
          return nextSpinOutcome(params);
        }
        return nextSpinOutcome;
      }
      return { data: null, error: null };
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const lossGrid = [
      ['cherry', 'lemon', 'grape', 'star'],
      ['bell', 'diamond', 'trophy', 'cherry'],
      ['star', 'cherry', 'lemon', 'bell'],
      ['grape', 'bell', 'star', 'diamond'],
    ];
    const smallWinGrid = [
      ['lemon', 'grape', 'star', 'bell'],
      ['cherry', 'cherry', 'cherry', 'lemon'],
      ['bell', 'diamond', 'grape', 'star'],
      ['star', 'lemon', 'bell', 'grape'],
    ];
    const giftWinGrid = [
      ['cherry', 'lemon', 'grape', 'star'],
      ['bell', 'star', 'cherry', 'lemon'],
      ['diamond', 'diamond', 'diamond', 'diamond'],
      ['grape', 'bell', 'star', 'cherry'],
    ];

    try {
      const slotResults = [];
      let coinsUpdatedCount = 0;

      // 5a. Voice Room inlineStage render -> sheer translucent, minimize & restore
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SlotGame, {
              key: 'voice-room-slots',
              open: true,
              inlineStage: true,
              standalone: false,
              roomId: 'room-slot-1',
              user: { id: 'u-visitor', name: 'Visitor' },
              userCoins: 1000,
              instantReveal: true,
              onCoinsUpdated: () => { coinsUpdatedCount += 1; },
              onSlotResult: (res) => { slotResults.push(res); },
              onClose: () => {},
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const stage = host.querySelector('[data-testid="slot-game-stage"]');
      assert.ok(stage, 'slot-game-stage must render');
      assert.ok(stage.className.includes('bg-slate-950/[0.72]'), 'Voice room inlineStage must use sheer bg-slate-950/[0.72]');
      assert.equal(stage.className.includes('backdrop-blur'), false);
      assert.equal(stage.parentNode, host, 'inlineStage must NOT wrap in fullscreen dark backdrop div');

      // Minimize -> pill -> restore
      await act(async () => { host.querySelector('[data-testid="slot-minimize-btn"]').click(); });
      assert.equal(host.querySelector('[data-testid="slot-game-stage"]'), null);
      const pill = host.querySelector('[data-testid="slot-minimized-pill"]');
      assert.ok(pill, 'Clicking slot-minimize-btn must render slot-minimized-pill');
      assert.ok(pill.querySelector('[data-testid="slot-game-icon"]'));
      assert.ok(pill.textContent.includes((1000).toLocaleString()));

      await act(async () => { pill.click(); });
      assert.ok(host.querySelector('[data-testid="slot-game-stage"]'), 'Clicking pill must restore slot-game-stage');

      // 5b. Tab switching: Pay Table & Gift Bag
      await act(async () => { host.querySelector('[data-testid="slot-tab-paytable"]').click(); });
      const payView = host.querySelector('[data-testid="slot-paytable-view"]');
      assert.ok(payView);
      assert.ok(payView.textContent.includes('4 horizontal paylines across the 4×4 reels'));
      assert.ok(payView.textContent.includes('10× Bet + Tier Bag Gift'), 'Pay Table must show 10× Bet + Tier Bag Gift');
      for (const [giftName, gems, minBet] of [
        ['Lucky Charm', (1000).toLocaleString(), 100],
        ['Magic Crown', (5000).toLocaleString(), 500],
        ['Diamond Heart', (25000).toLocaleString(), 1000],
        ['Legendary Trophy', (100000).toLocaleString(), 5000],
      ]) {
        assert.ok(payView.textContent.includes(giftName), `Pay Table must show ${giftName}`);
        assert.ok(payView.textContent.includes(gems), `Pay Table must show ${gems} gems`);
        assert.ok(
          payView.textContent.includes(`Unlocked from 🪙 ${minBet.toLocaleString()}+`),
          `Pay Table must show tier unlock badge for ${giftName} (${minBet}+)`
        );
      }

      await act(async () => { host.querySelector('[data-testid="slot-tab-bag"]').click(); });
      const bagView = host.querySelector('[data-testid="slot-bag-view"]');
      assert.ok(bagView);
      assert.ok(bagView.textContent.includes('Lucky Charm'));
      assert.ok(bagView.textContent.includes('×2'));
      assert.ok(bagView.textContent.includes('1000 gems'));

      await act(async () => { host.querySelector('[data-testid="slot-tab-play"]').click(); });
      assert.ok(host.querySelector('[data-testid="slot-reel-grid"]'));

      // 5c. Loss (no_win): decrements wallet, updates stats, shows Try Again, does NOT call onSlotResult
      nextSpinOutcome = {
        data: {
          success: true,
          spin_id: 101,
          result_type: 'no_win',
          coins_won: 0,
          bet_amount: 100,
          wallet_coins: 900,
          grid: lossGrid,
          winning_lines: [],
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      assert.ok(host.querySelector('[data-testid="slot-game-stage"]').textContent.includes('900'));
      assert.ok(host.querySelector('[data-testid="slot-result-banner"]').textContent.includes('Try Again'));
      assert.equal(slotResults.length, 0, 'no_win must NOT call onSlotResult');
      assert.equal(coinsUpdatedCount, 1);

      // 5d. Small Win (small_win, 200): calls onSlotResult(coinsWon: 200) & renders SVG payline
      nextSpinOutcome = {
        data: {
          success: true,
          spin_id: 102,
          result_type: 'small_win',
          coins_won: 200,
          bet_amount: 100,
          wallet_coins: 1000,
          grid: smallWinGrid,
          winning_lines: [{ line_index: 1, symbol: 'cherry', match_count: 3, multiplier: 2, cells: [[1, 0], [1, 1], [1, 2]] }],
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      assert.equal(slotResults.length, 1);
      assert.equal(slotResults[0].resultType, 'small_win');
      assert.equal(slotResults[0].coinsWon, 200);
      assert.ok(host.querySelector('[data-testid="slot-payline-1"]'), 'Small win must render slot-payline-1 SVG');

      // 5e. Gift Win (gift_win with slot_diamond_heart): reloads get_user_bag, renders gift image & giftAddedToBag, emits onSlotResult
      const bagCallsBeforeGift = rpcCalls.filter((c) => c.fn === 'get_user_bag').length;
      bagItemsState = [
        ...bagItemsState,
        {
          id: 'bag-2',
          gift_code: 'slot_diamond_heart',
          gift_name: 'Diamond Heart',
          gift_icon: 'https://cdn.example.com/diamond_heart.png',
          gems_awarded: 25000,
          quantity: 1,
        },
      ];
      nextSpinOutcome = {
        data: {
          success: true,
          spin_id: 103,
          result_type: 'gift_win',
          coins_won: 0,
          bet_amount: 500,
          wallet_coins: 500,
          gift_id: 3,
          gift_code: 'slot_diamond_heart',
          gift_name: 'Diamond Heart',
          gift_icon: 'https://cdn.example.com/diamond_heart.png',
          gift_gems: 25000,
          grid: giftWinGrid,
          winning_lines: [{ line_index: 2, symbol: 'diamond', match_count: 4, multiplier: 0, cells: [[2, 0], [2, 1], [2, 2], [2, 3]] }],
        },
        error: null,
      };
      await act(async () => { host.querySelector('[data-testid="slot-bet-500"]').click(); });
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const bagCallsAfterGift = rpcCalls.filter((c) => c.fn === 'get_user_bag').length;
      assert.equal(bagCallsAfterGift, bagCallsBeforeGift + 1, 'Gift win must reload get_user_bag');
      const resultBanner = host.querySelector('[data-testid="slot-result-banner"]');
      assert.ok(resultBanner.textContent.includes('Diamond Heart added to your Bag!'));
      const giftImg = resultBanner.querySelector('img');
      assert.ok(giftImg && (giftImg.src || giftImg.getAttribute('src')) === 'https://cdn.example.com/diamond_heart.png');
      assert.equal(slotResults.length, 2);
      assert.equal(slotResults[1].resultType, 'gift_win');
      assert.equal(slotResults[1].giftCode, 'slot_diamond_heart');

      // 5f. Insufficient coins (5000 bet vs 500 balance) & RPC failure -> inline error banner, ZERO window.alert
      await act(async () => { host.querySelector('[data-testid="slot-bet-5000"]').click(); });
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      const errBannerLow = host.querySelector('[data-testid="slot-error-banner"]');
      assert.ok(errBannerLow && errBannerLow.textContent.includes('Not enough coins for this bet.'));

      await act(async () => { host.querySelector('[data-testid="slot-bet-100"]').click(); });
      nextSpinOutcome = { data: null, error: { message: 'room_access_denied' } };
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      const errBannerRpc = host.querySelector('[data-testid="slot-error-banner"]');
      assert.ok(errBannerRpc && errBannerRpc.textContent.includes('room_access_denied'));
      assert.equal(dom.getAlertCalls(), 0, 'Must NEVER call window.alert()');
      assert.equal(dom.getConfirmCalls(), 0, 'Must NEVER call window.confirm()');

      // 5g. Turbo & Auto-Spin toggles (auto-spin stops automatically on gift_win/jackpot and on error)
      const turboBtn = host.querySelector('[data-testid="slot-turbo-btn"]');
      assert.equal(turboBtn.getAttribute('aria-pressed'), 'false');
      await act(async () => { turboBtn.click(); });
      assert.equal(turboBtn.getAttribute('aria-pressed'), 'true');

      let autoIdx = 0;
      nextSpinOutcome = () => {
        autoIdx += 1;
        if (autoIdx === 1) {
          return {
            data: {
              success: true,
              spin_id: 201,
              result_type: 'small_win',
              coins_won: 200,
              bet_amount: 100,
              wallet_coins: 600,
              grid: smallWinGrid,
              winning_lines: [{ line_index: 1, symbol: 'cherry', match_count: 3, cells: [[1, 0], [1, 1], [1, 2]] }],
            },
            error: null,
          };
        }
        return {
          data: {
            success: true,
            spin_id: 202,
            result_type: 'jackpot',
            coins_won: 1000,
            bet_amount: 100,
            wallet_coins: 1500,
            gift_id: 4,
            gift_code: 'slot_legendary_trophy',
            gift_name: 'Legendary Trophy',
            gift_gems: 100000,
            grid: [['trophy', 'trophy', 'trophy', 'trophy'], ...lossGrid.slice(1)],
            winning_lines: [{ line_index: 0, symbol: 'trophy', match_count: 4, cells: [[0, 0], [0, 1], [0, 2], [0, 3]] }],
          },
          error: null,
        };
      };

      const autoBtn = host.querySelector('[data-testid="slot-autospin-btn"]');
      await act(async () => { autoBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
      assert.equal(autoIdx, 2, 'Auto-spin must continue after small_win and execute 2nd spin');
      assert.equal(autoBtn.getAttribute('aria-pressed'), 'false', 'Auto-spin must stop automatically upon hitting jackpot');

      // Auto-spin also stops automatically on gift_win
      nextSpinOutcome = {
        data: {
          success: true,
          spin_id: 203,
          result_type: 'gift_win',
          coins_won: 0,
          bet_amount: 100,
          wallet_coins: 1400,
          gift_id: 1,
          gift_code: 'slot_lucky_charm',
          gift_name: 'Lucky Charm',
          gift_icon: null,
          gift_gems: 1000,
          grid: giftWinGrid,
          winning_lines: [{ line_index: 2, symbol: 'diamond', match_count: 4, multiplier: 0, cells: [[2, 0], [2, 1], [2, 2], [2, 3]] }],
        },
        error: null,
      };
      await act(async () => { autoBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.equal(autoBtn.getAttribute('aria-pressed'), 'false', 'Auto-spin must stop automatically upon hitting gift_win');
      assert.ok(
        host.querySelector('[data-testid="slot-result-banner"] [data-testid="slot-symbol-diamond"]'),
        'Gift without image URL must render SlotSymbolSvg thumb fallback'
      );

      // Auto-spin also stops automatically on RPC error
      nextSpinOutcome = { data: null, error: { message: 'spin_failed_auto' } };
      await act(async () => { autoBtn.click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      assert.equal(autoBtn.getAttribute('aria-pressed'), 'false', 'Auto-spin must stop automatically on error');
      assert.ok(host.querySelector('[data-testid="slot-error-banner"]').textContent.includes('spin_failed_auto'));

      // 5h. Standalone Arcade mode (standalone: true, roomId: null) passes p_room_id: null
      rpcCalls.length = 0;
      let standaloneWalletUpdates = 0;
      nextSpinOutcome = {
        data: {
          success: true,
          spin_id: 301,
          result_type: 'small_win',
          coins_won: 200,
          bet_amount: 100,
          wallet_coins: 3100,
          grid: smallWinGrid,
          winning_lines: [{ line_index: 1, symbol: 'cherry', match_count: 3, cells: [[1, 0], [1, 1], [1, 2]] }],
        },
        error: null,
      };
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(SlotGame, {
              key: 'standalone-slots',
              open: true,
              standalone: true,
              inlineStage: false,
              roomId: null,
              user: { id: 'u-arcade', name: 'ArcadePlayer' },
              userCoins: 3000,
              instantReveal: true,
              onCoinsUpdated: () => { standaloneWalletUpdates += 1; },
            })
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });

      assert.equal(host.querySelector('[data-testid="slot-minimize-btn"]'), null, 'Standalone mode must not render Voice Room minimize button');
      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

      const standaloneSpinCall = rpcCalls.find((c) => c.fn === 'play_slot_spin');
      assert.ok(standaloneSpinCall);
      assert.equal(standaloneSpinCall.params.p_room_id, null, 'Standalone spin must pass p_room_id: null');
      assert.equal(standaloneSpinCall.params.p_bet_amount, 100);
      assert.equal(standaloneWalletUpdates, 1);
      assert.ok(host.querySelector('[data-testid="slot-game-stage"]').textContent.includes((3100).toLocaleString()));
    } finally {
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('6. GamesLobby (visitor access), RoomChat slot cards (EN/AR, no playersCount), GamesArcadePage (5th card + /games?game=slots) & HomeGamesShelf', async () => {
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
    const prevAuth = globalThis.__PHASE10_SLOTS_TEST_AUTH__;

    const rpcCalls = [];
    supabase.rpc = async (fn, params) => {
      rpcCalls.push({ fn, params });
      if (fn === 'list_live_trivia_hosts') {
        return { data: { sessions: [], my_room: null, my_broadcast: null }, error: null };
      }
      if (fn === 'list_arcade_spin_lobby' || fn === 'list_arcade_race_lobby' || fn === 'list_arcade_ludo_lobby') {
        return { data: { public_sessions: [], friends_sessions: [], my_invites: [], focused_session: null }, error: null };
      }
      if (fn === 'get_games_arcade_leaderboard') return { data: [], error: null };
      if (fn === 'get_active_room_games_summary') return { data: [], error: null };
      if (fn === 'get_slot_catalog') {
        return { data: { success: true, bets: [100, 500, 1000, 5000], gifts: [] }, error: null };
      }
      if (fn === 'get_user_bag') {
        return { data: { success: true, items: [] }, error: null };
      }
      if (fn === 'play_slot_spin') {
        return {
          data: {
            success: true,
            spin_id: 901,
            result_type: 'small_win',
            coins_won: 200,
            bet_amount: params.p_bet_amount,
            wallet_coins: 5100,
            grid: [
              ['cherry', 'cherry', 'cherry', 'lemon'],
              ['lemon', 'grape', 'star', 'bell'],
              ['bell', 'star', 'lemon', 'grape'],
              ['grape', 'lemon', 'bell', 'cherry'],
            ],
            winning_lines: [{ line_index: 0, symbol: 'cherry', match_count: 3, cells: [[0, 0], [0, 1], [0, 2]] }],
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
      limit() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: { coins: 5000 }, error: null }),
      single: async () => ({ data: { coins: 5000 }, error: null }),
      then: (cb) => cb({ data: [], count: 0, error: null }),
    });
    supabase.channel = () => ({
      on() { return this; },
      subscribe() { return this; },
      unsubscribe() { return Promise.resolve('ok'); },
    });
    supabase.removeChannel = () => Promise.resolve('ok');
    globalThis.__PHASE10_SLOTS_TEST_AUTH__ = {
      user: { id: 'u-arcade-1', name: 'Tester' },
      session: { user: { id: 'u-arcade-1' } },
      loading: false,
      isHydrating: false,
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      // 6a. GamesLobby renders SlotGameIcon without modOnly so visitors (canModerate: false) see & can click Slots
      const selectedGames = [];
      await act(async () => {
        root.render(
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(GamesLobby, {
              open: true,
              canModerate: false,
              onClose: () => {},
              onSelectGame: (id) => selectedGames.push(id),
            })
          )
        );
      });
      const buttons = host.querySelectorAll('button');
      const slotsBtn = buttons.find((b) => b.querySelector('[data-testid="slot-game-icon"]'));
      assert.ok(slotsBtn, 'Visitor (canModerate: false) must see Slots button with SlotGameIcon in GamesLobby');
      await act(async () => { slotsBtn.click(); });
      assert.deepEqual(selectedGames, ['slots']);

      // 6b. RoomChat renders room-chat-slot-result with SlotGameIcon, localized win messages, localized gift name, coin badge, and omits playersCount
      const slotChatMessages = [
        {
          id: 'm-slot-win',
          type: 'spin_result',
          game_type: 'slot',
          slot_result_type: 'small_win',
          winner_name: 'Nora',
          winner_coins: 200,
          total_players: 1,
          created_at: new Date().toISOString(),
        },
        {
          id: 'm-slot-gift',
          type: 'spin_result',
          game_type: 'slot',
          slot_result_type: 'gift_win',
          winner_name: 'Omar',
          winner_coins: 0,
          gift_code: 'slot_diamond_heart',
          gift_name: 'Diamond Heart',
          total_players: 1,
          created_at: new Date().toISOString(),
        },
        {
          id: 'm-slot-jackpot',
          type: 'spin_result',
          game_type: 'slot',
          slot_result_type: 'jackpot',
          winner_name: 'Layla',
          winner_coins: 50000,
          gift_code: 'slot_legendary_trophy',
          gift_name: 'Legendary Trophy',
          total_players: 1,
          created_at: new Date().toISOString(),
        },
      ];

      const renderRoomChatMarkup = (inst) =>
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
                visibleMessages: slotChatMessages,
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

      const chatHtmlEn = renderRoomChatMarkup(enI18n);
      assert.equal((chatHtmlEn.match(/data-testid="room-chat-slot-result"/g) || []).length, 3);
      assert.equal((chatHtmlEn.match(/data-testid="slot-game-icon"/g) || []).length, 3);
      assert.ok(chatHtmlEn.includes(enJson.s2.roomChat.wonSlotGame));
      assert.ok(chatHtmlEn.includes(enJson.s2.roomChat.wonSlotGift));
      assert.ok(chatHtmlEn.includes(enJson.s2.roomChat.wonSlotJackpot));
      assert.ok(chatHtmlEn.includes('Diamond Heart'));
      assert.ok(chatHtmlEn.includes('Legendary Trophy'));
      assert.ok(chatHtmlEn.includes('200'));
      assert.ok(chatHtmlEn.includes('50,000'));
      assert.equal(chatHtmlEn.includes('players'), false, 'Slot result chat card must omit playersCount');

      const chatHtmlAr = renderRoomChatMarkup(arI18n);
      assert.ok(chatHtmlAr.includes(arJson.s2.roomChat.wonSlotGift));
      assert.ok(chatHtmlAr.includes(arJson.s2.slotGame.gifts.slot_diamond_heart));
      assert.ok(chatHtmlAr.includes(arJson.s2.slotGame.gifts.slot_legendary_trophy));

      // Verify regular non-slot spin_result DOES include playersCount, confirming selective omission for slot
      const nonSlotChatHtml = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            I18nextProvider,
            { i18n: enI18n },
            React.createElement(RoomChat, {
              chatScrollRef: { current: null },
              chatBottomRef: { current: null },
              visibleMessages: [
                {
                  id: 'm-spin-win',
                  type: 'spin_result',
                  game_type: 'spin',
                  winner_name: 'Rami',
                  winner_coins: 1800,
                  total_players: 4,
                  created_at: new Date().toISOString(),
                },
              ],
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
      assert.ok(nonSlotChatHtml.includes('4'), 'Regular spin_result must still display total_players count');

      // 6c. GamesArcadePage renders 5th cover card arcade-game-card-slots -> click opens Slots stage
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-slots-hub', initialEntries: ['/games'] },
            React.createElement(I18nextProvider, { i18n: enI18n }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      const arcadeGrid = host.querySelector('[data-testid="arcade-games-grid"]');
      assert.ok(arcadeGrid && arcadeGrid.className.includes('sm:grid-cols-3'));
      for (const g of ['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']) {
        assert.ok(arcadeGrid.querySelector(`[data-testid="arcade-game-card-${g}"]`), `Arcade hub must render ${g} card`);
      }
      assert.ok(arcadeGrid.querySelector('[data-testid="arcade-game-card-slots"] [data-testid="slot-game-icon"]'));

      await act(async () => { host.querySelector('[data-testid="arcade-game-card-slots"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-slots"]'));
      assert.ok(host.querySelector('[data-testid="arcade-game-themed-stage"][data-game="slots"]'));
      assert.ok(host.querySelector('[data-testid="slot-game-stage"]'));

      // 6d. Deep link /games?game=slots opens directly into Slots stage & executes standalone spin
      rpcCalls.length = 0;
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: 'arcade-slots-deeplink', initialEntries: ['/games?game=slots'] },
            React.createElement(I18nextProvider, { i18n: enI18n }, React.createElement(GamesArcadePage))
          )
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });

      assert.ok(host.querySelector('[data-testid="arcade-theme-bg-slots"]'));
      assert.ok(host.querySelector('[data-testid="arcade-game-themed-stage"][data-game="slots"]'));
      assert.ok(host.querySelector('[data-testid="slot-game-stage"]'));

      await act(async () => { host.querySelector('[data-testid="slot-spin-btn"]').click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 35)); });
      const arcadeSpinRpc = rpcCalls.find((c) => c.fn === 'play_slot_spin');
      assert.ok(arcadeSpinRpc);
      assert.equal(arcadeSpinRpc.params.p_room_id, null);

      // 6e. HomeGamesShelf emits & renders home-games-card-game-slots linking to /games?game=slots + SlotGameIcon + cover art
      const showcaseItems = await loadHomeGamesShowcase();
      const slotsEntry = showcaseItems.find((x) => x.kind === 'game_entry' && x.game === 'slots');
      assert.ok(slotsEntry, 'loadHomeGamesShowcase must emit slots game_entry');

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
      const slotsCardMatch = shelfHtml.match(/<a[^>]*data-testid="home-games-card-game-slots"[^>]*>[\s\S]*?<\/a>/);
      assert.ok(slotsCardMatch, 'HomeGamesShelf must render home-games-card-game-slots');
      assert.match(slotsCardMatch[0], /href="\/games\?game=slots"/);
      assert.match(slotsCardMatch[0], /data-testid="slot-game-icon"/);
      assert.match(slotsCardMatch[0], /data-testid="home-games-cover-art-slots"/);
    } finally {
      globalThis.__PHASE10_SLOTS_TEST_AUTH__ = prevAuth;
      await act(async () => { root.unmount(); });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
      host.parentNode?.removeChild(host);
      dom.restore();
    }
  });

  test('7. Cross-Game Event Banner (EN & AR RTL), cross-language broadcast round-trip, regular gift preservation & LiveRoomPage wiring', async () => {
    const dom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      renderToStaticMarkup,
      I18nextProvider,
      initReactI18next,
      i18next,
      GiftActivityBanner,
      gameEventBanner,
    } = bundle;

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

    assert.equal(enI18n.dir(), 'ltr');
    assert.equal(arI18n.dir(), 'rtl');

    const enT = enI18n.t.bind(enI18n);
    const arT = arI18n.t.bind(arI18n);

    const renderBanner = (inst, largeGiftBanner, onLargeGiftBannerClick) =>
      renderToStaticMarkup(
        React.createElement(
          I18nextProvider,
          { i18n: inst },
          React.createElement(GiftActivityBanner, { largeGiftBanner, onLargeGiftBannerClick })
        )
      );

    const stripStyleTag = (html) =>
      html
        .replace(/<style>[\s\S]*?<\/style>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'");

    try {
      const fmt = (n) => Number(n).toLocaleString();

      // 7a. All 7 game-win variants + bag gift icon/no-icon + legacy fallback in BOTH EN & AR (RTL)
      const variants = [
        {
          id: 'slot-coins-only',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'slot',
              senderName: 'Mona',
              senderAvatar: 'https://cdn.example.com/mona.png',
              coinsWon: 25000,
              roomId: 'room-slot-25k',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Mona', reward: `🪙 ${fmt(25000)}`, game: '🎰 Lucky Slots' },
          expectedAr: { subject: 'Mona', reward: `🪙 ${fmt(25000)}`, game: arJson.s2.liveRoom.gameBannerSlots },
        },
        {
          id: 'slot-gift-with-icon',
          isGlobal: false,
          expectIconUrl: 'https://cdn.example.com/diamond_heart.png',
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'slot',
              senderName: 'Karim',
              senderAvatar: 'https://cdn.example.com/karim.png',
              coinsWon: 0,
              giftCode: 'slot_diamond_heart',
              giftName: 'Diamond Heart',
              giftIcon: 'https://cdn.example.com/diamond_heart.png',
              roomId: 'room-slot-gift',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Karim', reward: 'Diamond Heart', game: '🎰 Lucky Slots' },
          expectedAr: { subject: 'Karim', reward: arJson.s2.slotGame.gifts.slot_diamond_heart, game: arJson.s2.liveRoom.gameBannerSlots },
        },
        {
          id: 'slot-gift-no-icon',
          isGlobal: false,
          expectNoRewardImg: true,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'slot',
              senderName: 'Salma',
              senderAvatar: 'https://cdn.example.com/salma.png',
              coinsWon: 0,
              giftCode: 'slot_diamond_heart',
              giftName: 'Diamond Heart',
              giftIcon: null,
              roomId: 'room-slot-gift-noicon',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Salma', reward: '💎 Diamond Heart', game: '🎰 Lucky Slots' },
          expectedAr: { subject: 'Salma', reward: `💎 ${arJson.s2.slotGame.gifts.slot_diamond_heart}`, game: arJson.s2.liveRoom.gameBannerSlots },
        },
        {
          id: 'slot-jackpot-global',
          isGlobal: true,
          expectIconUrl: 'https://cdn.example.com/trophy.png',
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'slot',
              senderName: 'Layla',
              senderAvatar: 'https://cdn.example.com/layla.png',
              coinsWon: 50000,
              giftCode: 'slot_legendary_trophy',
              giftName: 'Legendary Trophy',
              giftIcon: 'https://cdn.example.com/trophy.png',
              roomId: 'room-slot-jp',
              isGlobal: true,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Layla', reward: `🪙 ${fmt(50000)} + Legendary Trophy`, game: '🎰 Lucky Slots' },
          expectedAr: { subject: 'Layla', reward: `🪙 ${fmt(50000)} + ${arJson.s2.slotGame.gifts.slot_legendary_trophy}`, game: arJson.s2.liveRoom.gameBannerSlots },
        },
        {
          id: 'spin-win',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'spin',
              senderName: 'Ziad',
              senderAvatar: 'https://cdn.example.com/ziad.png',
              coinsWon: 10000,
              roomId: 'room-spin',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Ziad', reward: `🪙 ${fmt(10000)}`, game: '🎡 Spin Wheel' },
          expectedAr: { subject: 'Ziad', reward: `🪙 ${fmt(10000)}`, game: arJson.s2.liveRoom.gameBannerSpin },
        },
        {
          id: 'race-win',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'race',
              senderName: 'Hana',
              senderAvatar: 'https://cdn.example.com/hana.png',
              coinsWon: 8000,
              roomId: 'room-race',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Hana', reward: `🪙 ${fmt(8000)}`, game: '🎲 Snakes & Ladders' },
          expectedAr: { subject: 'Hana', reward: `🪙 ${fmt(8000)}`, game: arJson.s2.liveRoom.gameBannerRace },
        },
        {
          id: 'ludo-solo-win',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'ludo',
              senderName: 'Youssef',
              senderAvatar: 'https://cdn.example.com/youssef.png',
              coinsWon: 12000,
              roomId: 'room-ludo',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Youssef', reward: `🪙 ${fmt(12000)}`, game: '🎯 Ludo' },
          expectedAr: { subject: 'Youssef', reward: `🪙 ${fmt(12000)}`, game: arJson.s2.liveRoom.gameBannerLudo },
        },
        {
          id: 'ludo-team-2v2',
          isGlobal: false,
          expectAvatars: ['https://cdn.example.com/ali.png', 'https://cdn.example.com/nora.png'],
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'ludo_team',
              senderName: 'Ali',
              senderAvatar: 'https://cdn.example.com/ali.png',
              coinsWon: 12000,
              teamWinner: 'A',
              teamWinnerNames: ['Ali', 'Nora'],
              teamWinnerAvatars: ['https://cdn.example.com/ali.png', 'https://cdn.example.com/nora.png'],
              perPlayerPrize: 12000,
              roomId: 'room-ludo-2v2',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Team A (Ali and Nora)', reward: `🪙 ${fmt(12000)} each`, game: '🎯 Ludo 2v2' },
          expectedAr: { subject: 'الفريق A (Ali وNora)', reward: `🪙 ${fmt(12000)} لكل لاعب`, game: arJson.s2.liveRoom.gameBannerLudo2v2 },
        },
        {
          id: 'trivia-win',
          isGlobal: false,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'trivia',
              senderName: 'Dina',
              senderAvatar: 'https://cdn.example.com/dina.png',
              coinsWon: 10000,
              roomId: 'room-trivia',
              isGlobal: false,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Dina', reward: `🪙 ${fmt(10000)}`, game: '🧠 Dash Quiz' },
          expectedAr: { subject: 'Dina', reward: `🪙 ${fmt(10000)}`, game: arJson.s2.liveRoom.gameBannerTrivia },
        },
        {
          id: 'crack-gold-egg-5',
          isGlobal: true,
          build: (t, lng) =>
            buildGameWinBanner({
              gameType: 'crack',
              senderName: 'Rami',
              senderAvatar: 'https://cdn.example.com/rami.png',
              coinsWon: 50000,
              eggGroup: 'gold',
              eggOrder: 5,
              roomId: 'room-crack',
              isGlobal: true,
              t,
              language: lng,
            }),
          expectedEn: { subject: 'Rami', reward: `🪙 ${fmt(50000)}`, game: '🥇 Crack! Egg #5' },
          expectedAr: { subject: 'Rami', reward: `🪙 ${fmt(50000)}`, game: '🥇 كسر البيضة! بيضة رقم 5' },
        },
        {
          id: 'legacy-fallback-10k',
          isGlobal: false,
          build: () => ({
            senderName: 'Tariq',
            senderAvatar: 'https://cdn.example.com/tariq.png',
            receiverName: `🪙 ${fmt(10000)}`,
            giftName: '🎡 Spin Wheel',
            receiverAvatar: null,
            isToAll: false,
            roomId: 'room-legacy',
            isGlobal: false,
          }),
          expectedEn: { subject: 'Tariq', reward: `🪙 ${fmt(10000)}`, game: '🎡 Spin Wheel' },
          expectedAr: { subject: 'Tariq', reward: `🪙 ${fmt(10000)}`, game: arJson.s2.liveRoom.gameBannerSpin },
        },
      ];

      for (const v of variants) {
        for (const [lang, inst, tFn, exp] of [
          ['en', enI18n, enT, v.expectedEn],
          ['ar', arI18n, arT, v.expectedAr],
        ]) {
          const banner = v.build(tFn, lang);
          assert.equal(isGameWinBanner(banner), true, `${v.id} (${lang}) must be detected as game_win`);

          const rawHtml = renderBanner(inst, banner, () => {});
          const bodyHtml = stripStyleTag(rawHtml);

          assert.match(bodyHtml, /data-banner-kind="game_win"/, `${v.id} (${lang}) must have data-banner-kind="game_win"`);
          assert.ok(bodyHtml.includes('style="height:44px"'), `${v.id} (${lang}) must preserve 44px banner height`);
          if (v.isGlobal) {
            assert.ok(bodyHtml.includes('from-amber-900/90'), `${v.id} (${lang}) global banner must use amber gradient`);
          } else {
            assert.ok(bodyHtml.includes('from-purple-900/80'), `${v.id} (${lang}) room banner must use purple gradient`);
          }

          if (lang === 'en') {
            assert.ok(bodyHtml.includes('dir="ltr"'), `${v.id} EN must set dir="ltr"`);
            assert.match(bodyHtml, /animation:bannerScroll\s+14s/, `${v.id} EN must use bannerScroll`);
            assert.doesNotMatch(bodyHtml, /\bsent\b/i, `${v.id} EN game_win must have ZERO "sent"`);
            assert.ok(bodyHtml.includes(`>${enJson.s2.roomCore.wonVerb}<`), `${v.id} EN must render "won"`);
            assert.ok(bodyHtml.includes(`>${enJson.s2.roomCore.inGamePreposition}<`), `${v.id} EN must render "in"`);
          } else {
            assert.ok(bodyHtml.includes('dir="rtl"'), `${v.id} AR must set dir="rtl"`);
            assert.match(bodyHtml, /animation:bannerScrollRtl\s+14s/, `${v.id} AR must use bannerScrollRtl`);
            assert.equal(bodyHtml.includes(arJson.s2.roomCore.sentVerb), false, `${v.id} AR game_win must have ZERO "أرسل"`);
            assert.ok(bodyHtml.includes(`>${arJson.s2.roomCore.wonVerb}<`), `${v.id} AR must render "فاز بـ"`);
            assert.ok(bodyHtml.includes(`>${arJson.s2.roomCore.inGamePreposition}<`), `${v.id} AR must render "في"`);
          }

          assert.equal(bodyHtml.includes('🎁'), false, `${v.id} (${lang}) game_win must have ZERO 🎁 emoji`);
          assert.equal(bodyHtml.includes('/default-avatar.svg'), false, `${v.id} (${lang}) game_win must have ZERO /default-avatar.svg when avatars provided`);
          assert.ok(bodyHtml.includes(exp.subject), `${v.id} (${lang}) missing subject "${exp.subject}"`);
          assert.ok(bodyHtml.includes(exp.reward), `${v.id} (${lang}) missing reward "${exp.reward}"`);
          assert.ok(bodyHtml.includes(exp.game), `${v.id} (${lang}) missing game "${exp.game}"`);

          if (v.expectIconUrl) {
            assert.ok(bodyHtml.includes(`src="${v.expectIconUrl}"`), `${v.id} (${lang}) must render reward icon ${v.expectIconUrl}`);
          }
          if (v.expectNoRewardImg) {
            const firstHalf = bodyHtml.split('✦')[0];
            const imgTags = firstHalf.match(/<img\b[^>]*>/g) || [];
            assert.equal(imgTags.length, 1, `${v.id} (${lang}) without icon URL must render only winner avatar, zero reward <img>`);
          }
          if (v.expectAvatars) {
            for (const av of v.expectAvatars) {
              assert.ok(bodyHtml.includes(`src="${av}"`), `${v.id} (${lang}) must render team avatar ${av}`);
            }
          }
        }
      }

      // Even when senderAvatar is null, /default-avatar.svg must NEVER appear on the reward side
      const noAvatarWin = buildGameWinBanner({
        gameType: 'slot',
        senderName: 'Guest',
        senderAvatar: null,
        coinsWon: 10000,
        roomId: 'r-noav',
        t: enT,
        language: 'en',
      });
      const noAvBody = stripStyleTag(renderBanner(enI18n, noAvatarWin)).split('✦')[0];
      const afterWonChunk = noAvBody.slice(noAvBody.indexOf('>won<'));
      assert.equal(afterWonChunk.includes('/default-avatar.svg'), false, 'Reward side must NEVER render /default-avatar.svg');

      // 7b. Cross-language broadcast round-trip: Arabic sender payload -> English receiver renders English labels
      const arSlotJackpot = buildGameWinBanner({
        gameType: 'slot',
        senderName: 'عمر',
        senderAvatar: 'https://cdn.example.com/omar.png',
        coinsWon: 50000,
        giftCode: 'slot_legendary_trophy',
        giftName: arJson.s2.slotGame.gifts.slot_legendary_trophy,
        giftIcon: 'https://cdn.example.com/trophy.png',
        roomId: 'room-ar-slot',
        isGlobal: true,
        t: arT,
        language: 'ar',
      });
      assert.ok(arSlotJackpot.gameLabel.includes(arJson.s2.liveRoom.gameBannerSlots));

      const wireSlot = JSON.parse(JSON.stringify(toGlobalBannerBroadcastPayload(arSlotJackpot)));
      const rxSlot = fromGlobalBannerBroadcastPayload(wireSlot);
      const rxSlotHtml = stripStyleTag(renderBanner(enI18n, rxSlot));
      const rxSlotVisibleText = rxSlotHtml.replace(/<[^>]+>/g, '');
      assert.ok(rxSlotVisibleText.includes('🎰 Lucky Slots'), 'Cross-lang round-trip must localize game label to English');
      assert.ok(rxSlotVisibleText.includes(`🪙 ${fmt(50000)} + Legendary Trophy`), 'Cross-lang round-trip must localize slot gift name to English');
      assert.equal(rxSlotVisibleText.includes(arJson.s2.liveRoom.gameBannerSlots), false, 'Must not leak sender Arabic game label into EN UI');
      assert.equal(rxSlotVisibleText.includes(arJson.s2.slotGame.gifts.slot_legendary_trophy), false, 'Must not leak sender Arabic gift name into EN UI');

      const arLudoTeam = buildGameWinBanner({
        gameType: 'ludo_team',
        senderName: 'Ali',
        coinsWon: 12000,
        teamWinner: 'A',
        teamWinnerNames: ['Ali', 'Nora'],
        teamWinnerAvatars: ['https://cdn.example.com/ali.png', 'https://cdn.example.com/nora.png'],
        perPlayerPrize: 12000,
        roomId: 'room-ar-ludo',
        t: arT,
        language: 'ar',
      });
      const wireLudo = JSON.parse(JSON.stringify(toGlobalBannerBroadcastPayload(arLudoTeam)));
      const rxLudo = fromGlobalBannerBroadcastPayload(wireLudo);
      const rxLudoHtml = stripStyleTag(renderBanner(enI18n, rxLudo));
      assert.ok(rxLudoHtml.includes('Team A (Ali and Nora)'));
      assert.ok(rxLudoHtml.includes(`🪙 ${fmt(12000)} each`));
      assert.ok(rxLudoHtml.includes('🎯 Ludo 2v2'));

      // 7c. Regular Paid Gift preservation (Sara -> Rose -> Omar & isToAll: true) in EN & AR
      const paidGiftDirect = {
        senderName: 'Sara',
        senderAvatar: 'https://cdn.example.com/sara.png',
        giftName: 'Rose',
        giftIcon: null,
        receiverName: 'Omar',
        receiverAvatar: 'https://cdn.example.com/omar.png',
        isToAll: false,
        roomId: 'room-gift-1',
        isGlobal: false,
      };
      const paidGiftAllGlobal = {
        senderName: 'Sara',
        senderAvatar: 'https://cdn.example.com/sara.png',
        giftName: 'Rose',
        giftIcon: 'https://cdn.example.com/rose.png',
        receiverName: 'Everyone',
        isToAll: true,
        roomId: 'room-gift-2',
        isGlobal: true,
      };

      assert.equal(isGameWinBanner(paidGiftDirect), false);
      assert.equal(isGameWinBanner(paidGiftAllGlobal), false);

      for (const [lang, inst] of [['en', enI18n], ['ar', arI18n]]) {
        const directBody = stripStyleTag(renderBanner(inst, paidGiftDirect));
        assert.match(directBody, /data-banner-kind="gift"/);
        assert.ok(directBody.includes('style="height:44px"'));
        assert.ok(directBody.includes('from-purple-900/80'));
        assert.ok(directBody.includes('Sara'));
        assert.ok(directBody.includes('Rose'));
        assert.ok(directBody.includes('Omar'));
        assert.ok(directBody.includes('src="https://cdn.example.com/omar.png"'));
        assert.ok(directBody.includes('🎁'), 'Paid gift without giftIcon must still render 🎁');
        assert.ok(directBody.includes(lang === 'en' ? `>${enJson.s2.roomCore.sentVerb}<` : `>${arJson.s2.roomCore.sentVerb}<`));
        assert.ok(directBody.includes(lang === 'en' ? `>${enJson.s2.roomCore.toPreposition}<` : `>${arJson.s2.roomCore.toPreposition}<`));

        const allBody = stripStyleTag(renderBanner(inst, paidGiftAllGlobal));
        assert.match(allBody, /data-banner-kind="gift"/);
        assert.ok(allBody.includes('from-amber-900/90'));
        assert.ok(allBody.includes('src="https://cdn.example.com/rose.png"'));
        assert.ok(allBody.includes('🌍'));
        assert.ok(allBody.includes(lang === 'en' ? enJson.s2.roomCore.everyone : arJson.s2.roomCore.everyone));
      }

      // 7d. formatBannerJumpMessage for game wins vs regular gift in EN & AR
      assert.equal(
        formatBannerJumpMessage(enT, rxSlot, 'en'),
        `Won 🪙 ${fmt(50000)} + Legendary Trophy in 🎰 Lucky Slots`
      );
      assert.equal(
        formatBannerJumpMessage(arT, rxSlot, 'ar'),
        `فاز بـ 🪙 ${fmt(50000)} + ${arJson.s2.slotGame.gifts.slot_legendary_trophy} في ${arJson.s2.liveRoom.gameBannerSlots}`
      );
      assert.equal(formatBannerJumpMessage(enT, paidGiftDirect, 'en'), 'Sent Rose');
      assert.equal(formatBannerJumpMessage(arT, paidGiftDirect, 'ar'), 'أرسل Rose');

      // 7e. Clickable interactive GiftActivityBanner mount
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = createRoot(host);
      const clicked = [];
      try {
        await act(async () => {
          root.render(
            React.createElement(
              I18nextProvider,
              { i18n: enI18n },
              React.createElement(GiftActivityBanner, {
                largeGiftBanner: rxSlot,
                onLargeGiftBannerClick: (b) => clicked.push(b),
              })
            )
          );
        });
        const btn = host.querySelector('button[data-banner-kind="game_win"]');
        assert.ok(btn, 'Mounted banner button must render');
        assert.equal(btn.getAttribute('data-game-type'), 'slot');
        await act(async () => { btn.click(); });
        assert.equal(clicked.length, 1);
        assert.equal(clicked[0].roomId, 'room-ar-slot');
      } finally {
        await act(async () => { root.unmount(); });
        host.parentNode?.removeChild(host);
      }

      // 7f. LiveRoomPage.jsx & LiveActivityBar.jsx source wiring check across all 6 games
      const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
      for (const expectedGameType of [
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*'spin'/,
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*'race'/,
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*teamMode\s*\?\s*'ludo_team'\s*:\s*'ludo'/,
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*'slot'/,
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*'crack'/,
        /buildGameWinBanner\(\{[\s\S]*?gameType:\s*'trivia'/,
      ]) {
        assert.match(liveRoomSrc, expectedGameType, `LiveRoomPage.jsx must route ${expectedGameType} via buildGameWinBanner`);
      }
      assert.match(
        liveRoomSrc,
        /onLargeGiftBannerClick=\{[\s\S]*?formatBannerJumpMessage\(t,\s*banner,\s*i18n\.language\)/,
        'LiveRoomPage.jsx onLargeGiftBannerClick must use formatBannerJumpMessage'
      );
      assert.match(
        liveRoomSrc,
        /enqueueLargeGiftBanner\(fromGlobalBannerBroadcastPayload\(payload\)\)/,
        'LiveRoomPage.jsx must normalize incoming global banners via fromGlobalBannerBroadcastPayload'
      );
      assert.doesNotMatch(
        liveRoomSrc,
        /receiverName:\s*['"`](?:🪙|🎁)/,
        'LiveRoomPage.jsx must not construct raw legacy coin/gift receiverName strings for game banners'
      );

      const liveActivitySrc = readRepoFile('src/components/broadcast/LiveActivityBar.jsx');
      assert.match(liveActivitySrc, /fromGlobalBannerBroadcastPayload/);
      assert.match(liveActivitySrc, /isGameWinBanner/);
      assert.match(liveActivitySrc, /resolveGameBannerParts/);
      assert.match(liveActivitySrc, /data-banner-kind="game_win"/);
      assert.match(liveActivitySrc, /<GiftActivityBanner\s+largeGiftBanner=\{banner\}/);
    } finally {
      dom.restore();
    }
  });
});

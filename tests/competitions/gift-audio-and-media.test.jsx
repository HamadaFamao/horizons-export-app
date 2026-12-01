import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import {
  resolveEffectiveMuted,
  GiftAudioProvider,
  useGiftAudio,
  GiftAudioControlPill,
} from '../../src/contexts/GiftAudioContext.jsx';
import {
  GIFT_SOUND_PRESETS,
  isTrustedSoundUrl,
  playGiftSound,
} from '../../src/lib/giftSoundEngine.js';
import {
  giftMediaKind,
  giftPresentation,
} from '../../src/lib/giftPresentation.js';
import {
  giftToFormState,
  buildGiftCreatePayload,
  buildGiftUpdatePatch,
  detectAnimationAssetType,
  detectSuggestedAlphaLayout,
} from '../../src/lib/adminGiftPayload.js';
import { GiftAsset } from '../../src/components/room/GiftPanel.jsx';
import { supabase } from '../../src/lib/supabaseClient.js';

let i18nReady = null;
function getTestI18n() {
  if (!i18nReady) {
    const inst = i18next.createInstance();
    i18nReady = inst
      .use(initReactI18next)
      .init({
        lng: 'en',
        fallbackLng: 'en',
        resources: { en: { translation: {} } },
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
    location: globalThis.location,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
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
      this.ownerDocument = null;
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
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? this.parentNode.childNodes[idx - 1] || null : null;
    }
    appendChild(child) {
      return this.insertBefore(child, null);
    }
    insertBefore(child, ref) {
      if (child.nodeType === 11) {
        const children = [...child.childNodes];
        for (const c of children) this.insertBefore(c, ref);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!ref) {
        this.childNodes.push(child);
      } else {
        const idx = this.childNodes.indexOf(ref);
        if (idx === -1) this.childNodes.push(child);
        else this.childNodes.splice(idx, 0, child);
      }
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      ev.currentTarget = this;
      for (const fn of [...(this._listeners.get(ev.type) || [])]) {
        fn(ev);
      }
      if (ev.bubbles && this.parentNode) {
        this.parentNode.dispatchEvent(ev);
      }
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
      this.currentTime = 0;
      this.videoWidth = 1080;
      this.videoHeight = 1920;
      this.naturalWidth = 512;
      this.naturalHeight = 512;
      this.classList = {
        add: (...names) => {
          const cur = new Set((this.className || '').split(/\s+/).filter(Boolean));
          for (const n of names) cur.add(n);
          this.className = [...cur].join(' ');
        },
        remove: (...names) => {
          const cur = new Set((this.className || '').split(/\s+/).filter(Boolean));
          for (const n of names) cur.delete(n);
          this.className = [...cur].join(' ');
        },
        toggle: (name, force) => {
          const cur = new Set((this.className || '').split(/\s+/).filter(Boolean));
          const has = cur.has(name);
          const next = force === undefined ? !has : Boolean(force);
          if (next) cur.add(name);
          else cur.delete(name);
          this.className = [...cur].join(' ');
          return next;
        },
        contains: (name) => (this.className || '').split(/\s+/).includes(name),
      };
    }
    get muted() {
      return this._muted;
    }
    set muted(v) {
      this._muted = Boolean(v);
    }
    get className() {
      return this.attributes.get('class') || '';
    }
    set className(v) {
      this.attributes.set('class', String(v));
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'muted') this._muted = true;
    }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'muted') this._muted = false;
    }
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 };
    }
    getBBox() {
      return { x: 0, y: 0, width: 512, height: 512 };
    }
    getTotalLength() {
      return 100;
    }
    getPointAtLength() {
      return { x: 0, y: 0 };
    }
    getContext() {
      return {
        clearRect() {},
        save() {},
        restore() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        fill() {},
        stroke() {},
        translate() {},
        scale() {},
        rotate() {},
        drawImage() {},
        fillRect() {},
        createLinearGradient() {
          return { addColorStop() {} };
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
        measureText() {
          return { width: 10 };
        },
      };
    }
    querySelectorAll(sel) {
      return this.queryBySelector(sel);
    }
    querySelector(sel) {
      return this.queryBySelector(sel)[0] || null;
    }
    queryBySelector(sel) {
      const out = [];
      const attrMatch = /^\[([^\]=]+)(?:="([^"]*)")?\]$/.exec(sel);
      const walk = (n) => {
        if (n.nodeType === 1) {
          if (attrMatch) {
            const [, attr, val] = attrMatch;
            if (val === undefined ? n.hasAttribute(attr) : n.getAttribute(attr) === val) {
              out.push(n);
            }
          } else if (sel.startsWith('.')) {
            const cls = sel.slice(1);
            if ((n.className || '').split(/\s+/).includes(cls)) out.push(n);
          } else if (n.tagName.toLowerCase() === sel.toLowerCase()) {
            out.push(n);
          }
        }
        for (const c of n.childNodes) walk(c);
      };
      for (const c of this.childNodes) walk(c);
      return out;
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
    load() {}
    animate() {
      return { cancel() {} };
    }
    focus() {}
    click() {
      this.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {} });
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
        const tn = new FakeNode(3, '#text');
        tn.nodeValue = String(v);
        tn.ownerDocument = this.ownerDocument;
        this.childNodes = [tn];
      }
    }
    get textContent() {
      return this.childNodes
        .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent))
        .join('');
    }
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
  doc.createElement = (tag) => {
    const el = new FakeElement(tag);
    el.ownerDocument = doc;
    return el;
  };
  doc.createElementNS = (ns, tag) => {
    const el = new FakeElement(tag, ns);
    el.ownerDocument = doc;
    return el;
  };
  doc.createTextNode = (t) => {
    const n = new FakeNode(3, '#text');
    n.nodeValue = String(t);
    n.ownerDocument = doc;
    return n;
  };
  doc.createComment = (t) => {
    const n = new FakeNode(8, '#comment');
    n.nodeValue = String(t);
    n.ownerDocument = doc;
    return n;
  };
  doc.createDocumentFragment = () => {
    const n = new FakeNode(11, '#document-fragment');
    n.ownerDocument = doc;
    return n;
  };
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.documentElement.querySelector(sel);
  doc.getElementsByTagName = (tag) => doc.documentElement.querySelectorAll(tag);
  doc.body.ownerDocument = doc;
  doc.head.ownerDocument = doc;
  doc.documentElement.ownerDocument = doc;
  doc.activeElement = doc.body;
  doc.defaultView = globalThis;

  class FakeIFrameElement extends FakeElement {}

  const gainLog = [];
  class FakeGainNode {
    constructor() {
      this.gain = {
        value: 0,
        setValueAtTime: (v) => {
          this.gain.value = v;
          gainLog.push(v);
        },
        linearRampToValueAtTime: (v) => {
          this.gain.value = v;
        },
        exponentialRampToValueAtTime: (v) => {
          this.gain.value = v;
        },
        cancelScheduledValues: () => {},
      };
    }
    connect() {}
    disconnect() {}
  }
  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1;
      this.destination = {};
      this.sampleRate = 44100;
    }
    createGain() {
      return new FakeGainNode();
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
    resume() {
      return Promise.resolve();
    }
  }

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeIFrameElement;
  globalThis.SVGElement = FakeElement;
  globalThis.Node = FakeNode;
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.AudioContext = FakeAudioContext;
  globalThis.location = { search: '', pathname: '/', href: 'http://localhost/', origin: 'http://localhost' };
  const mkStorage = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(String(k), String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear(),
    };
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

  return {
    doc,
    gainLog,
    restore() {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

function createMockSupabase(initialHostMuted = false) {
  let hostMutedState = initialHostMuted;
  const rpcCalls = [];
  const broadcastsSent = [];
  const channels = new Map();

  const origRpc = supabase.rpc;
  const origChannel = supabase.channel;
  const origRemoveChannel = supabase.removeChannel;

  supabase.rpc = async (fn, params) => {
    rpcCalls.push({ fn, params });
    if (fn === 'get_surface_gift_audio_muted') {
      return { data: { host_muted: hostMutedState }, error: null };
    }
    if (fn === 'set_surface_gift_audio_muted') {
      hostMutedState = Boolean(params?.p_muted);
      return {
        data: {
          success: true,
          surface: params?.p_surface,
          context_id: params?.p_context_id,
          host_muted: hostMutedState,
        },
        error: null,
      };
    }
    return { data: null, error: null };
  };

  supabase.channel = (name) => {
    const handlers = { broadcast: [], postgres_changes: [] };
    const ch = {
      name,
      on(type, filter, cb) {
        if (type === 'broadcast') handlers.broadcast.push({ filter, cb });
        if (type === 'postgres_changes') handlers.postgres_changes.push({ filter, cb });
        return ch;
      },
      subscribe() {
        return ch;
      },
      async send(msg) {
        broadcastsSent.push({ channel: name, msg });
        return 'ok';
      },
      emitBroadcast(event, payload) {
        for (const h of handlers.broadcast) {
          if (!h.filter?.event || h.filter.event === event) {
            h.cb({ payload });
          }
        }
      },
      emitPostgresChange(newRow) {
        for (const h of handlers.postgres_changes) {
          h.cb({ new: newRow });
        }
      },
    };
    channels.set(name, ch);
    return ch;
  };

  supabase.removeChannel = async (ch) => {
    if (ch?.name) channels.delete(ch.name);
    return 'ok';
  };

  return {
    rpcCalls,
    broadcastsSent,
    channels,
    restore() {
      supabase.rpc = origRpc;
      supabase.channel = origChannel;
      supabase.removeChannel = origRemoveChannel;
    },
  };
}

test('resolveEffectiveMuted implements exact host vs personal mute truth table', () => {
  assert.equal(resolveEffectiveMuted(false, null), false);
  assert.equal(resolveEffectiveMuted(true, null), true);
  assert.equal(resolveEffectiveMuted(true, 'unmuted'), false);
  assert.equal(resolveEffectiveMuted(false, 'muted'), true);
  assert.equal(resolveEffectiveMuted(true, 'muted'), true);
  assert.equal(resolveEffectiveMuted(false, 'unmuted'), false);
});

test('GiftAudioProvider & useGiftAudio remain SSR-safe outside browser', async () => {
  const testI18n = await getTestI18n();
  function Probe() {
    const ctx = useGiftAudio();
    return (
      <div
        data-effective={String(ctx.effectiveMuted)}
        data-host={String(ctx.hostMuted)}
        data-override={String(ctx.personalOverride)}
        data-is-host={String(ctx.isHost)}
      />
    );
  }
  const outsideHtml = renderToStaticMarkup(<Probe />);
  assert.match(outsideHtml, /data-effective="false"/);
  assert.match(outsideHtml, /data-host="false"/);
  assert.match(outsideHtml, /data-override="null"/);
  assert.match(outsideHtml, /data-is-host="false"/);

  const insideSsrHtml = renderToStaticMarkup(
    <I18nextProvider i18n={testI18n}>
      <GiftAudioProvider surface="room" contextId="00000000-0000-4000-8000-000000000001" isHost>
        <GiftAudioControlPill compact />
      </GiftAudioProvider>
    </I18nextProvider>
  );
  assert.match(insideSsrHtml, /data-surface="room"/);
  assert.match(insideSsrHtml, /data-muted="false"/);
});

test('isTrustedSoundUrl & playGiftSound SSR no-op validation', () => {
  assert.equal(isTrustedSoundUrl('/sounds/chime.mp3'), true);
  assert.equal(
    isTrustedSoundUrl('https://demo.supabase.co/storage/v1/object/public/gifts/sfx.mp3'),
    true
  );
  assert.equal(isTrustedSoundUrl('//evil.example/a.mp3'), false);
  assert.equal(isTrustedSoundUrl('/sounds/../secret.mp3'), false);
  assert.equal(isTrustedSoundUrl('https://evil.example/storage/v1/object/public/a.mp3'), false);
  assert.equal(isTrustedSoundUrl('http://demo.supabase.co/storage/v1/object/public/a.mp3'), false);
  assert.equal(GIFT_SOUND_PRESETS.includes('engine_rev'), true);
  assert.equal(GIFT_SOUND_PRESETS.includes('lion_roar'), true);

  const noop = playGiftSound('chime_soft', { muted: false });
  assert.equal(typeof noop.setMuted, 'function');
  assert.equal(typeof noop.stop, 'function');
  noop.setMuted(true);
  noop.stop();
});

test('Every file in public/gifts/lottie/*.json parses cleanly with valid Bodymovin fields', () => {
  const lottieDir = path.resolve('public/gifts/lottie');
  const files = fs.readdirSync(lottieDir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 37, `Expected >= 37 Lottie JSON files, got ${files.length}`);
  for (const file of files) {
    const raw = fs.readFileSync(path.join(lottieDir, file), 'utf8');
    const data = JSON.parse(raw);
    assert.equal(typeof data.v, 'string', `${file}: missing string v`);
    assert.ok(data.v.length > 0, `${file}: empty v`);
    assert.equal(typeof data.fr, 'number', `${file}: missing numeric fr`);
    assert.ok(data.fr > 0, `${file}: fr must be > 0`);
    assert.equal(typeof data.ip, 'number', `${file}: missing numeric ip`);
    assert.equal(typeof data.op, 'number', `${file}: missing numeric op`);
    assert.ok(data.op > data.ip, `${file}: op must be > ip`);
    assert.equal(typeof data.w, 'number', `${file}: missing numeric w`);
    assert.equal(typeof data.h, 'number', `${file}: missing numeric h`);
    assert.ok(data.w > 0 && data.h > 0, `${file}: dimensions must be > 0`);
    assert.ok(Array.isArray(data.layers) && data.layers.length > 0, `${file}: non-empty layers required`);
  }
});

test('giftPresentation clamps duration up to 10000ms and detects Lottie legacy media', () => {
  assert.equal(giftMediaKind('/gifts/lottie/famo-espresso.json', 'application/json'), 'legacy');
  assert.equal(giftMediaKind('/gifts/video/dragon.mp4', 'video/mp4'), 'video');
  assert.equal(
    giftPresentation({ animation_asset_url: '/a.mp4', animation_duration_ms: 8000 }).durationMs,
    8000
  );
  assert.equal(
    giftPresentation({ animation_asset_url: '/a.mp4', animation_duration_ms: 15000 }).durationMs,
    10000
  );
});

describe('Mounted DOM audio & media player verification', () => {
  let shim;
  let testI18n;
  let GiftPresentation;
  let VehicleEntranceOverlay;
  let safeVehicleMediaUrl;
  let vehicleMediaKind;

  before(async () => {
    shim = installDomShim();
    testI18n = await getTestI18n();
    ({ default: GiftPresentation } = await import('../../src/components/gifts/GiftPresentation.jsx'));
    ({
      default: VehicleEntranceOverlay,
      safeVehicleMediaUrl,
      vehicleMediaKind,
    } = await import('../../src/components/cosmetics/VehicleEntranceOverlay.jsx'));
  });

  after(() => {
    shim?.restore();
  });

  test('playGiftSound synthesizes Web Audio presets and zeroes master gain on setMuted(true) & stop()', () => {
    shim.gainLog.length = 0;
    const handle = playGiftSound('chime_soft', { muted: false, volume: 0.6 });
    assert.ok(shim.gainLog.includes(0.6), 'Expected initial gain to be 0.6');
    handle.setMuted(true);
    assert.equal(shim.gainLog.at(-1), 0, 'Expected gain to drop to 0 on setMuted(true)');
    handle.setMuted(false);
    assert.equal(shim.gainLog.at(-1), 0.6, 'Expected gain to restore to 0.6 on setMuted(false)');
    handle.stop();
    assert.equal(shim.gainLog.at(-1), 0, 'Expected gain to silence to 0 on stop()');
  });

  test('GiftAudioProvider lifecycle: host mute mutes viewers, viewer override is local only, host false->true resets viewer override', async () => {
    const mockSupa = createMockSupabase(false);
    const hostMount = shim.doc.createElement('div');
    const viewerMount = shim.doc.createElement('div');
    shim.doc.body.appendChild(hostMount);
    shim.doc.body.appendChild(viewerMount);

    let hostCtx = null;
    let viewerCtx = null;
    function Capture({ onCtx }) {
      const ctx = useGiftAudio();
      onCtx(ctx);
      return <GiftAudioControlPill compact />;
    }

    const hostRoot = createRoot(hostMount);
    const viewerRoot = createRoot(viewerMount);

    let mountedOk = false;
    try {
      await act(async () => {
        hostRoot.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="room" contextId="11111111-1111-4111-8111-111111111111" isHost userId="host-1">
              <Capture onCtx={(c) => { hostCtx = c; }} />
            </GiftAudioProvider>
          </I18nextProvider>
        );
        viewerRoot.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="room" contextId="11111111-1111-4111-8111-111111111111" isHost={false} userId="viewer-1">
              <Capture onCtx={(c) => { viewerCtx = c; }} />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      mountedOk = true;

      assert.equal(hostCtx.effectiveMuted, false);
      assert.equal(viewerCtx.effectiveMuted, false);

      // Viewer locally mutes while host is active (does NOT invoke host RPC)
      const rpcCountBeforeViewer = mockSupa.rpcCalls.filter((c) => c.fn === 'set_surface_gift_audio_muted').length;
      await act(async () => {
        viewerCtx.togglePersonalMute();
      });
      assert.equal(viewerCtx.personalOverride, 'muted');
      assert.equal(viewerCtx.effectiveMuted, true);
      assert.equal(hostCtx.effectiveMuted, false);
      assert.equal(
        mockSupa.rpcCalls.filter((c) => c.fn === 'set_surface_gift_audio_muted').length,
        rpcCountBeforeViewer
      );

      // Host mutes everyone via toggleHostMute()
      let toggled = false;
      await act(async () => {
        toggled = await hostCtx.toggleHostMute();
      });
      assert.equal(toggled, true);
      assert.equal(hostCtx.hostMuted, true);
      assert.equal(hostCtx.effectiveMuted, true);
      assert.equal(mockSupa.broadcastsSent.at(-1)?.msg?.event, 'gift_audio_state');
      assert.equal(mockSupa.broadcastsSent.at(-1)?.msg?.payload?.host_muted, true);

      // Deliver broadcast to viewer -> hostMuted false->true resets viewer's personalOverride and mutes viewer
      const roomChannel = mockSupa.channels.get('gift-audio:room:11111111-1111-4111-8111-111111111111');
      await act(async () => {
        roomChannel.emitBroadcast('gift_audio_state', {
          surface: 'room',
          context_id: '11111111-1111-4111-8111-111111111111',
          host_muted: true,
        });
      });
      assert.equal(viewerCtx.hostMuted, true);
      assert.equal(viewerCtx.personalOverride, null);
      assert.equal(viewerCtx.effectiveMuted, true);

      // Viewer unmutes locally only while host remains muted
      await act(async () => {
        viewerCtx.togglePersonalMute();
      });
      assert.equal(viewerCtx.hostMuted, true);
      assert.equal(viewerCtx.personalOverride, 'unmuted');
      assert.equal(viewerCtx.effectiveMuted, false);
      assert.equal(hostCtx.effectiveMuted, true);

      // Host unmutes -> clears viewer's 'unmuted' override back to null
      await act(async () => {
        roomChannel.emitPostgresChange({
          surface: 'room',
          context_id: '11111111-1111-4111-8111-111111111111',
          host_muted: false,
        });
      });
      assert.equal(viewerCtx.hostMuted, false);
      assert.equal(viewerCtx.personalOverride, null);
      assert.equal(viewerCtx.effectiveMuted, false);

      // Viewer mutes locally, then host goes false -> true again -> viewer override resets to null
      await act(async () => {
        viewerCtx.togglePersonalMute();
      });
      assert.equal(viewerCtx.personalOverride, 'muted');
      await act(async () => {
        roomChannel.emitBroadcast('gift_audio_state', {
          surface: 'room',
          context_id: '11111111-1111-4111-8111-111111111111',
          host_muted: true,
        });
      });
      assert.equal(viewerCtx.hostMuted, true);
      assert.equal(viewerCtx.personalOverride, null);
      assert.equal(viewerCtx.effectiveMuted, true);
    } finally {
      if (mountedOk) {
        await act(async () => {
          hostRoot.unmount();
          viewerRoot.unmount();
        });
      }
      hostMount.parentNode?.removeChild(hostMount);
      viewerMount.parentNode?.removeChild(viewerMount);
      mockSupa.restore();
    }
  });

  test('GiftPresentation respects effectiveMuted on <video>, applies screen blendMode by default, and renders LegacyGiftMedia for Lottie JSON', async () => {
    const mockSupa = createMockSupabase(false);
    const origFetch = globalThis.fetch;
    const fetchedUrls = [];
    globalThis.fetch = async (url) => {
      fetchedUrls.push(String(url));
      if (String(url).startsWith('/gifts/lottie/')) {
        const filePath = path.resolve('public' + String(url));
        const text = fs.readFileSync(filePath, 'utf8');
        return {
          ok: true,
          async json() {
            return JSON.parse(text);
          },
        };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const container = shim.doc.createElement('div');
    const mountNode = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mountNode);
    const root = createRoot(mountNode);

    let audioCtx = null;
    function Harness({ gift }) {
      audioCtx = useGiftAudio();
      return <GiftPresentation key={gift.id} gift={gift} surface="room" container={container} onComplete={() => {}} />;
    }

    let mountedOk = false;
    try {
      const videoGift = {
        id: 'g-vid-1',
        code: 'FAMO_ROYAL_PALACE',
        name_en: 'Royal Palace',
        animation_asset_url: 'https://demo.supabase.co/storage/v1/object/public/gifts/palace.mp4',
        animation_asset_type: 'video/mp4',
        animation_duration_ms: 8000,
      };

      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="room" contextId="22222222-2222-4222-8222-222222222222" isHost={false}>
              <Harness gift={videoGift} />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      mountedOk = true;

      const videoEl = container.querySelector('video');
      assert.ok(videoEl, 'Expected <video> inside GiftPresentation');
      assert.equal(audioCtx.effectiveMuted, false);
      assert.equal(videoEl.muted, false, 'Video must NOT be muted when effectiveMuted=false');
      assert.equal(videoEl.hasAttribute('muted'), false, 'Video must NOT carry muted attribute when effectiveMuted=false');
      assert.equal(videoEl.style.mixBlendMode, 'screen', 'Default video blend mode must be screen');

      await act(async () => {
        audioCtx.togglePersonalMute();
      });
      assert.equal(audioCtx.effectiveMuted, true);
      assert.equal(videoEl.muted, true, 'Video MUST be muted when effectiveMuted=true');

      const lottieGift = {
        id: 'g-lottie-1',
        code: 'FAMO_ESPRESSO',
        name_en: 'Arabic Coffee',
        animation_asset_url: '/gifts/lottie/famo-espresso.json',
        animation_asset_type: 'application/json',
        animation_duration_ms: 3500,
      };

      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="room" contextId="22222222-2222-4222-8222-222222222222" isHost={false}>
              <Harness gift={lottieGift} />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      assert.equal(container.querySelector('video'), null);
      assert.equal(container.querySelector('img'), null);
      assert.ok(
        fetchedUrls.includes('/gifts/lottie/famo-espresso.json'),
        'Expected LegacyGiftMedia to fetch /gifts/lottie/famo-espresso.json'
      );
      const lottieEl = container.querySelector('[data-lottie-player="true"]');
      assert.ok(lottieEl, 'Expected LegacyGiftMedia to render Lottie player');
      assert.equal(lottieEl.getAttribute('data-lottie-version'), '5.7.4');
      assert.ok(Number(lottieEl.getAttribute('data-lottie-layers')) > 0);
    } finally {
      if (mountedOk) {
        await act(async () => {
          root.unmount();
        });
      }
      container.parentNode?.removeChild(container);
      mountNode.parentNode?.removeChild(mountNode);
      globalThis.fetch = origFetch;
      mockSupa.restore();
    }
  });

  test('VehicleEntranceOverlay renders <video> for .mp4 style_meta.video_url & image_url respecting effectiveMuted and rejects untrusted URLs', async () => {
    assert.equal(safeVehicleMediaUrl('/accessories/vehicles/car.mp4'), '/accessories/vehicles/car.mp4');
    assert.equal(safeVehicleMediaUrl('/gifts/lottie/car.json'), '/gifts/lottie/car.json');
    assert.equal(
      safeVehicleMediaUrl('https://demo.supabase.co/storage/v1/object/public/vehicles/ferrari.mp4'),
      'https://demo.supabase.co/storage/v1/object/public/vehicles/ferrari.mp4'
    );
    assert.equal(safeVehicleMediaUrl('https://evil.invalid/payload.mp4'), '');
    assert.equal(safeVehicleMediaUrl('http://demo.supabase.co/storage/v1/object/public/x.mp4'), '');
    assert.equal(safeVehicleMediaUrl('//evil.invalid/x.mp4'), '');
    assert.equal(safeVehicleMediaUrl('/accessories/../secret.mp4'), '');
    assert.equal(safeVehicleMediaUrl('/gifts/a\\b.mp4'), '');
    assert.equal(vehicleMediaKind('/accessories/v.mp4'), 'video');
    assert.equal(vehicleMediaKind('/gifts/lottie/v.json'), 'legacy');
    assert.equal(vehicleMediaKind('/accessories/v.png'), 'image');

    const mockSupa = createMockSupabase(false);
    const container = shim.doc.createElement('div');
    const mountNode = shim.doc.createElement('div');
    shim.doc.body.appendChild(container);
    shim.doc.body.appendChild(mountNode);
    const root = createRoot(mountNode);

    let audioCtx = null;
    function Harness({ entrance }) {
      audioCtx = useGiftAudio();
      return <VehicleEntranceOverlay entrance={entrance} container={container} onComplete={() => {}} />;
    }

    let mountedOk = false;
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="broadcast" contextId="33333333-3333-4333-8333-333333333333" isHost={false}>
              <Harness
                entrance={{
                  key: 'veh-1',
                  user_name: 'Yousef',
                  name_en: 'Crimson Hypercar',
                  image_url: '/accessories/vehicles/crimson.png',
                  style_meta: {
                    video_url: 'https://demo.supabase.co/storage/v1/object/public/vehicles/crimson.mp4',
                    blend_mode: 'screen',
                  },
                }}
              />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      mountedOk = true;

      const v1 = container.querySelector('video');
      assert.ok(v1, 'Expected <video> when style_meta.video_url is .mp4');
      assert.equal(v1.getAttribute('src'), 'https://demo.supabase.co/storage/v1/object/public/vehicles/crimson.mp4');
      assert.equal(v1.muted, false);
      assert.equal(v1.style.mixBlendMode, 'screen');

      await act(async () => {
        audioCtx.togglePersonalMute();
      });
      assert.equal(v1.muted, true, 'Vehicle <video> must sync muted=true when effectiveMuted=true');

      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="broadcast" contextId="33333333-3333-4333-8333-333333333333" isHost={false}>
              <Harness
                entrance={{
                  key: 'veh-2',
                  user_name: 'Yousef',
                  name_en: 'Aurora Coupe',
                  image_url: '/accessories/vehicles/aurora.mp4',
                }}
              />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      const v2 = container.querySelector('video');
      assert.ok(v2, 'Expected <video> when entrance.image_url is .mp4');
      assert.equal(v2.getAttribute('src'), '/accessories/vehicles/aurora.mp4');

      await act(async () => {
        root.render(
          <I18nextProvider i18n={testI18n}>
            <GiftAudioProvider surface="broadcast" contextId="33333333-3333-4333-8333-333333333333" isHost={false}>
              <Harness
                entrance={{
                  key: 'veh-evil',
                  user_name: 'Mallory',
                  name_en: 'Untrusted Ride',
                  image_url: 'https://evil.invalid/malicious.png',
                  style_meta: {
                    video_url: 'https://evil.invalid/malicious.mp4',
                  },
                }}
              />
            </GiftAudioProvider>
          </I18nextProvider>
        );
      });
      assert.equal(container.querySelector('video'), null, 'Untrusted video_url must never render <video>');
      const renderedImgs = container.querySelectorAll('img');
      assert.equal(
        renderedImgs.some((img) => String(img.getAttribute('src') || '').includes('evil.invalid')),
        false,
        'Untrusted image_url must never render <img>'
      );
    } finally {
      if (mountedOk) {
        await act(async () => {
          root.unmount();
        });
      }
      container.parentNode?.removeChild(container);
      mountNode.parentNode?.removeChild(mountNode);
      mockSupa.restore();
    }
  });

  test('AdminGiftsPage media-only edits never mutate reward_level, gems_awarded, cost, or AR attach metadata', () => {
    const galaxy = {
      id: 125,
      code: 'FAMO_UNIVERSE_GALAXY',
      name_en: 'Famo Sovereign Galaxy',
      name_ar: 'مجرة فامو السيادية',
      category: 'general',
      is_vip_only: false,
      is_lucky: false,
      is_exclusive: false,
      bag_only: false,
      cost: 30000,
      gems_awarded: 30000,
      reward_level: 30,
      icon_url: '/gifts/phase8/universe-galaxy.svg',
      animation_asset_url: '/gifts/lottie/famo-universe-galaxy.json',
      animation_type: 'fullscreen',
      animation_asset_type: 'application/json',
      animation_duration_ms: 4500,
      effect_level: 'global',
      show_in_room_overlay: true,
      show_in_room_chat: true,
      show_in_global_ticker: true,
      overlay_image_url: null,
      ticker_image_url: null,
      sound_key: 'fanfare',
      is_room_gift_enabled: true,
      is_profile_gift_enabled: true,
      is_active: true,
      sort_order: 230,
      chat_unlock_hours: 0,
      metadata: {
        tier_group: 'grand',
        theme: 'royal',
        presentation: { blend_mode: 'screen' },
      },
    };

    // 1. Opening and saving unmodified produces empty diff
    const unchangedForm = giftToFormState(galaxy);
    assert.deepEqual(buildGiftUpdatePatch(galaxy, unchangedForm), {});

    // 2. Uploading only icon_url + .mp4 video only patches media + mime type
    const nextIcon = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/icons/test.png';
    const nextVideo = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/animations/phoenix.mp4';
    const mediaOnlyForm = {
      ...unchangedForm,
      icon_url: nextIcon,
      animation_asset_url: nextVideo,
      animation_asset_type: detectAnimationAssetType(nextVideo, 'video/mp4'),
    };
    const mediaPatch = buildGiftUpdatePatch(galaxy, mediaOnlyForm);
    assert.deepEqual(mediaPatch, {
      icon_url: nextIcon,
      animation_asset_url: nextVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.equal('reward_level' in mediaPatch, false);
    assert.equal('cost' in mediaPatch, false);
    assert.equal('gems_awarded' in mediaPatch, false);
    assert.equal('metadata' in mediaPatch, false);

    // 3. Editing reward_level back from 604 -> 30 persists 30 explicitly
    const brokenGalaxy = { ...galaxy, reward_level: 604 };
    const fixedForm = { ...giftToFormState(brokenGalaxy), reward_level: 30 };
    assert.deepEqual(buildGiftUpdatePatch(brokenGalaxy, fixedForm), { reward_level: 30 });

    // 4. Editing a Lucky gift never overwrites 10% gems_awarded (30) with cost (300)
    const luckyGift = { ...galaxy, id: 108, code: 'FAMO_LUCKY_CHEST', is_lucky: true, cost: 300, gems_awarded: 30, reward_level: 13 };
    const luckyPatch = buildGiftUpdatePatch(luckyGift, { ...giftToFormState(luckyGift), icon_url: nextIcon });
    assert.deepEqual(luckyPatch, { icon_url: nextIcon });
    assert.equal('gems_awarded' in luckyPatch, false);

    // 5. Editing AR gift preserves metadata.live_ar.attach and durationMs
    const arGift = {
      ...galaxy,
      id: 134,
      code: 'AR_SHOULDER_DRAGON',
      cost: 1500,
      gems_awarded: 1500,
      reward_level: 20,
      is_profile_gift_enabled: false,
      animation_duration_ms: 10000,
      metadata: {
        tier_group: 'live_ar',
        live_ar: { enabled: true, preset: 'shoulder_dragon', durationMs: 10000, attach: 'shoulder' },
      },
    };
    const arForm = giftToFormState(arGift);
    const arPatch = buildGiftUpdatePatch(arGift, { ...arForm, animation_asset_url: nextVideo, animation_asset_type: 'video/mp4' });
    assert.deepEqual(arPatch, { animation_asset_url: nextVideo, animation_asset_type: 'video/mp4' });

    const arCreated = buildGiftCreatePayload(arForm);
    assert.equal(arCreated.metadata.live_ar.attach, 'shoulder');
    assert.equal(arCreated.reward_level, 20);
  });

  test('AdminGiftsPage Bag gifts allow cost=0 media-only edits while preserving paid gift cost>0 rules', () => {
    const slotRose = {
      id: 6,
      code: 'slot_rose',
      name_en: 'Golden Rose',
      name_ar: 'وردة ذهبية',
      category: 'slot',
      is_vip_only: false,
      is_lucky: false,
      is_exclusive: false,
      bag_only: true,
      cost: 0,
      gems_awarded: 10,
      reward_level: 0,
      icon_url: 'https://cdn.singlesdate.online/slots/rose.png',
      animation_asset_url: null,
      animation_type: 'floating',
      animation_asset_type: 'css',
      animation_duration_ms: 3000,
      effect_level: 'small',
      show_in_room_overlay: true,
      show_in_room_chat: true,
      show_in_global_ticker: false,
      overlay_image_url: null,
      ticker_image_url: null,
      sound_key: null,
      is_room_gift_enabled: false,
      is_profile_gift_enabled: false,
      is_active: true,
      sort_order: 0,
      chat_unlock_hours: 0,
      metadata: {},
    };

    const form = giftToFormState(slotRose);
    assert.deepEqual(buildGiftUpdatePatch(slotRose, form), {});

    const nextIcon = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/icons/golden_rose.png';
    const nextVideo = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/animations/golden_rose.mp4';
    const mediaPatch = buildGiftUpdatePatch(slotRose, {
      ...form,
      icon_url: nextIcon,
      animation_asset_url: nextVideo,
      animation_asset_type: detectAnimationAssetType(nextVideo, 'video/mp4'),
    });
    assert.deepEqual(mediaPatch, {
      icon_url: nextIcon,
      animation_asset_url: nextVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.equal('cost' in mediaPatch, false);
    assert.equal('gems_awarded' in mediaPatch, false);
    assert.equal('reward_level' in mediaPatch, false);
    assert.equal('bag_only' in mediaPatch, false);
    assert.equal('category' in mediaPatch, false);
    assert.equal('metadata' in mediaPatch, false);

    // Explicitly setting Bag gift cost back to 0 is allowed
    const bagZeroPatch = buildGiftUpdatePatch(
      { ...slotRose, cost: 50 },
      { ...form, cost: 0 }
    );
    assert.deepEqual(bagZeroPatch, { cost: 0 });

    // Create payload keeps cost=0 & reward_level=0 for Bag gifts, while regular gifts clamp to >=1
    const bagCreated = buildGiftCreatePayload({
      code: 'slot_custom_test',
      name_en: 'Bag Test',
      category: 'slot',
      bag_only: true,
      cost: 0,
      gems_awarded: 25,
      reward_level: 0,
    });
    assert.equal(bagCreated.cost, 0);
    assert.equal(bagCreated.gems_awarded, 25);
    assert.equal(bagCreated.reward_level, 0);

    const paidCreated = buildGiftCreatePayload({
      code: 'paid_test',
      name_en: 'Paid Test',
      category: 'general',
      bag_only: false,
      cost: 0,
    });
    assert.equal(paidCreated.cost, 1);

    const paidZeroPatch = buildGiftUpdatePatch(
      { id: 99, code: 'paid_test', name_en: 'Paid Test', category: 'general', bag_only: false, cost: 50 },
      { code: 'paid_test', name_en: 'Paid Test', category: 'general', bag_only: false, cost: 0 }
    );
    assert.deepEqual(paidZeroPatch, { cost: 1 });

    // Source & migration contract assertions
    const adminGiftsSrc = fs.readFileSync(path.resolve('src/pages/AdminGiftsPage.jsx'), 'utf8');
    assert.match(adminGiftsSrc, /const isBagGift = isBagGiftRecord\(form\) \|\| isBagGiftRecord\(selectedGift\);/);
    assert.match(adminGiftsSrc, /min=\{isBagGift \? 0 : 1\}/);
    assert.doesNotMatch(adminGiftsSrc, /id="cost"[\s\S]{0,80}min="1"/);

    const migrationPath = path.resolve(
      'supabase/migrations/20261120223500_phase10_14_bag_gift_zero_cost_check.sql'
    );
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    assert.match(migrationSql, /gift_catalog_cost_positive_chk/);
    assert.match(migrationSql, /bag_only, false\) = true OR category = 'slot'.*cost >= 0/s);
    assert.match(migrationSql, /bag_only, false\) = false AND COALESCE\(category, 'general'\) <> 'slot'.*cost > 0/s);
  });

  test('detectSuggestedAlphaLayout, gift alpha_layout payload helpers, media-only invariants, and admin UI alpha format contracts', () => {
    // 1. detectSuggestedAlphaLayout filename/URL pattern matching
    assert.equal(detectSuggestedAlphaLayout('lion-rgb-alpha.mp4'), 'sbs_rgb_alpha');
    assert.equal(detectSuggestedAlphaLayout('https://cdn.example.com/gifts/dragon_rgb_alpha.webm?v=2'), 'sbs_rgb_alpha');
    assert.equal(detectSuggestedAlphaLayout('rgb-alpha.mp4'), 'sbs_rgb_alpha');
    assert.equal(detectSuggestedAlphaLayout('rgb_alpha.webm#t=0'), 'sbs_rgb_alpha');
    assert.equal(detectSuggestedAlphaLayout('/gifts/video/phantom-rgbalpha.mp4'), 'sbs_rgb_alpha');
    assert.equal(detectSuggestedAlphaLayout('https://cdn.example.com/gifts/dragon.mp4'), 'none');
    assert.equal(detectSuggestedAlphaLayout('dragon-rgb-alpha.png'), 'none');
    assert.equal(detectSuggestedAlphaLayout(''), 'none');
    assert.equal(detectSuggestedAlphaLayout(null), 'none');

    // 2. giftToFormState normalizes alpha_layout from metadata.presentation.alpha_layout or video_alpha_layout
    const metaAlphaGift = {
      id: 201,
      code: 'ALPHA_LION',
      name_en: 'Alpha Lion',
      cost: 1200,
      gems_awarded: 1200,
      reward_level: 28,
      animation_duration_ms: 9000,
      metadata: {
        tier_group: 'live_ar',
        presentation: { blend_mode: 'normal', alpha_layout: 'sbs_rgb_alpha' },
        live_ar: { enabled: true, preset: 'royal_crown', durationMs: 9000, attach: 'head' },
      },
    };
    assert.equal(giftToFormState(metaAlphaGift).alpha_layout, 'sbs_rgb_alpha');
    assert.equal(giftToFormState(metaAlphaGift).blend_mode, 'normal');

    const columnAlphaGift = {
      id: 202,
      code: 'ALPHA_COL',
      name_en: 'Alpha Col',
      cost: 500,
      gems_awarded: 500,
      reward_level: 15,
      video_alpha_layout: 'sbs_rgb_alpha',
      metadata: { tier_group: 'medium' },
    };
    assert.equal(giftToFormState(columnAlphaGift).alpha_layout, 'sbs_rgb_alpha');
    assert.equal(giftToFormState({ id: 203, code: 'PLAIN', name_en: 'Plain', cost: 10 }).alpha_layout, 'none');

    // 3. buildGiftCreatePayload sets or omits alpha_layout cleanly
    const createdSbs = buildGiftCreatePayload({
      code: 'SBS_NEW',
      name_en: 'SBS New',
      cost: 100,
      blend_mode: 'normal',
      alpha_layout: 'sbs_rgb_alpha',
    });
    assert.equal(createdSbs.metadata.presentation.alpha_layout, 'sbs_rgb_alpha');
    assert.equal(createdSbs.metadata.presentation.blend_mode, 'normal');

    const createdNone = buildGiftCreatePayload({
      code: 'PLAIN_NEW',
      name_en: 'Plain New',
      cost: 100,
      alpha_layout: 'none',
      existingMetadata: { presentation: { blend_mode: 'screen', alpha_layout: 'sbs_rgb_alpha' } },
    });
    assert.equal('alpha_layout' in createdNone.metadata.presentation, false);

    // 4. buildGiftUpdatePatch: unmodified alpha gift & media-only edit invariants
    const metaAlphaForm = giftToFormState(metaAlphaGift);
    assert.deepEqual(buildGiftUpdatePatch(metaAlphaGift, metaAlphaForm), {});

    const columnAlphaForm = giftToFormState(columnAlphaGift);
    assert.deepEqual(buildGiftUpdatePatch(columnAlphaGift, columnAlphaForm), {});

    const nextSbsVideo = 'https://demo.supabase.co/storage/v1/object/public/Gifts/animations/lion-rgb-alpha.mp4';
    const mediaOnlyMetaPatch = buildGiftUpdatePatch(metaAlphaGift, {
      ...metaAlphaForm,
      animation_asset_url: nextSbsVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.deepEqual(mediaOnlyMetaPatch, {
      animation_asset_url: nextSbsVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.equal('metadata' in mediaOnlyMetaPatch, false);
    assert.equal('cost' in mediaOnlyMetaPatch, false);
    assert.equal('gems_awarded' in mediaOnlyMetaPatch, false);
    assert.equal('reward_level' in mediaOnlyMetaPatch, false);

    const mediaOnlyColumnPatch = buildGiftUpdatePatch(columnAlphaGift, {
      ...columnAlphaForm,
      animation_asset_url: nextSbsVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.deepEqual(mediaOnlyColumnPatch, {
      animation_asset_url: nextSbsVideo,
      animation_asset_type: 'video/mp4',
    });
    assert.equal('metadata' in mediaOnlyColumnPatch, false);

    // Enabling sbs_rgb_alpha on a gift updates metadata.presentation without touching economy or live_ar
    const enabledPatch = buildGiftUpdatePatch(
      { ...metaAlphaGift, metadata: { tier_group: 'live_ar', live_ar: metaAlphaGift.metadata.live_ar } },
      {
        ...giftToFormState({ ...metaAlphaGift, metadata: { tier_group: 'live_ar', live_ar: metaAlphaGift.metadata.live_ar } }),
        alpha_layout: 'sbs_rgb_alpha',
        blend_mode: 'normal',
      }
    );
    assert.equal(enabledPatch.metadata.presentation.alpha_layout, 'sbs_rgb_alpha');
    assert.equal(enabledPatch.metadata.presentation.blend_mode, 'normal');
    assert.equal(enabledPatch.metadata.live_ar.attach, 'head');
    assert.equal('cost' in enabledPatch, false);
    assert.equal('gems_awarded' in enabledPatch, false);
    assert.equal('reward_level' in enabledPatch, false);

    // Switching alpha_layout back to 'none' deletes metadata.presentation.alpha_layout
    const disabledPatch = buildGiftUpdatePatch(metaAlphaGift, {
      ...metaAlphaForm,
      alpha_layout: 'none',
    });
    assert.equal('alpha_layout' in disabledPatch.metadata.presentation, false);
    assert.equal(disabledPatch.metadata.live_ar.attach, 'head');

    // 5. Static assertions that AdminGiftsPage.jsx & AdminPremiumIds.jsx expose sbs_rgb_alpha & auto-detection
    const adminGiftsSrc = fs.readFileSync(path.resolve('src/pages/AdminGiftsPage.jsx'), 'utf8');
    assert.match(adminGiftsSrc, /sbs_rgb_alpha/);
    assert.match(adminGiftsSrc, /detectSuggestedAlphaLayout/);
    assert.match(adminGiftsSrc, /alpha_layout:\s*'none'/);
    assert.match(adminGiftsSrc, /buildPreviewGift[\s\S]*alpha_layout/);

    const adminPremiumIdsSrc = fs.readFileSync(path.resolve('src/pages/admin/AdminPremiumIds.jsx'), 'utf8');
    assert.match(adminPremiumIdsSrc, /sbs_rgb_alpha/);
    assert.match(adminPremiumIdsSrc, /detectSuggestedAlphaLayout/);
    assert.match(adminPremiumIdsSrc, /alpha_layout:\s*'none'/);
    assert.match(adminPremiumIdsSrc, /buildVehicleStyleMeta[\s\S]*alpha_layout/);
  });

  test('GiftAsset suppresses raw <video> for sbs_rgb_alpha and *-rgb-alpha.mp4 while preserving non-alpha <video>, and AdminGiftsPage renders RGB + Alpha badge', () => {
    // 1. Explicit alphaLayout="sbs_rgb_alpha" with static fallbackUrl renders <img> and never <video>
    const explicitWithFallbackHtml = renderToStaticMarkup(
      <GiftAsset
        url="https://cdn.example.com/gifts/lion.mp4"
        fallbackUrl="https://cdn.example.com/gifts/lion.png"
        alt="Royal Lion"
        className="w-full h-full object-contain"
        alphaLayout="sbs_rgb_alpha"
      />
    );
    assert.doesNotMatch(explicitWithFallbackHtml, /<video\b/i);
    assert.match(explicitWithFallbackHtml, /<img\b/i);
    assert.match(explicitWithFallbackHtml, /src="https:\/\/cdn\.example\.com\/gifts\/lion\.png"/);
    assert.match(explicitWithFallbackHtml, /alt="Royal Lion"/);

    // 2. Auto-detected *-rgb-alpha.mp4 with no non-video fallbackUrl renders 🎁 gift icon and never <video>
    const autoDetectedNoFallbackHtml = renderToStaticMarkup(
      <GiftAsset
        url="https://cdn.example.com/gifts/dragon-rgb-alpha.mp4"
        fallbackUrl="https://cdn.example.com/gifts/dragon-rgb-alpha.mp4"
        alt="Alpha Dragon"
        className="w-full h-full object-contain"
      />
    );
    assert.doesNotMatch(autoDetectedNoFallbackHtml, /<video\b/i);
    assert.doesNotMatch(autoDetectedNoFallbackHtml, /<img\b/i);
    assert.match(autoDetectedNoFallbackHtml, /aria-label="Alpha Dragon"/);
    assert.match(autoDetectedNoFallbackHtml, /🎁/);

    // 3. Auto-detected *-rgb-alpha.mp4 with omitted fallbackUrl also renders 🎁 and never <video>
    const autoDetectedOmittedFallbackHtml = renderToStaticMarkup(
      <GiftAsset
        url="https://cdn.example.com/gifts/phoenix-rgb-alpha.mp4"
        alt="Alpha Phoenix"
        className="w-10 h-10 object-contain"
      />
    );
    assert.doesNotMatch(autoDetectedOmittedFallbackHtml, /<video\b/i);
    assert.match(autoDetectedOmittedFallbackHtml, /🎁/);

    // 4. Non-alpha legacy .mp4 keeps rendering <video>
    const legacyVideoHtml = renderToStaticMarkup(
      <GiftAsset
        url="https://cdn.example.com/gifts/rose.mp4"
        fallbackUrl="https://cdn.example.com/gifts/rose.png"
        alt="Classic Rose"
        className="w-full h-full object-contain"
        alphaLayout="none"
      />
    );
    assert.match(legacyVideoHtml, /<video\b/i);
    assert.match(legacyVideoHtml, /src="https:\/\/cdn\.example\.com\/gifts\/rose\.mp4"/);

    // 5. GiftPanel.jsx lazy-loads LegacyGiftMedia inside Suspense and passes resolveVideoAlphaLayout
    const giftPanelSrc = fs.readFileSync(path.resolve('src/components/room/GiftPanel.jsx'), 'utf8');
    assert.match(giftPanelSrc, /const LegacyGiftMedia = lazy\(\(\) => import\('@\/components\/gifts\/LegacyGiftMedia'\)\)/);
    assert.match(giftPanelSrc, /<Suspense fallback=\{null\}>[\s\S]*<LegacyGiftMedia/);
    assert.match(giftPanelSrc, /alphaLayout=\{resolveVideoAlphaLayout\(gift\)\}/);
    assert.match(giftPanelSrc, /alphaLayout=\{resolveVideoAlphaLayout\(selectedGift\)\}/);

    // 6. AdminGiftsPage.jsx includes the ✨ RGB + Alpha pill badge in the gifts table
    const adminGiftsSrc = fs.readFileSync(path.resolve('src/pages/AdminGiftsPage.jsx'), 'utf8');
    assert.match(
      adminGiftsSrc,
      /resolveVideoAlphaLayout\(gift\)\s*===\s*'sbs_rgb_alpha'[\s\S]{0,160}bg-emerald-100 text-emerald-800 px-2 py-0\.5 rounded-full text-\[10px\] font-bold[\s\S]{0,80}✨ RGB \+ Alpha/
    );
    assert.match(adminGiftsSrc, /data-testid="admin-gift-repeat-sound"/);

    // 7. Admin repeat_sound defaults & metadata preservation
    const slipper = {
      id: 140,
      code: 'FAMO_FLYING_SLIPPER',
      name_en: 'Flying Slipper',
      cost: 1,
      gems_awarded: 1,
      reward_level: 1,
      metadata: { tier_group: 'small', presentation: { blend_mode: 'screen' } },
    };
    const galaxy = {
      id: 125,
      code: 'FAMO_UNIVERSE_GALAXY',
      name_en: 'Famo Sovereign Galaxy',
      cost: 30000,
      gems_awarded: 30000,
      reward_level: 30,
      icon_url: 'https://cdn.example.com/galaxy.webp',
      metadata: { tier_group: 'grand', presentation: { blend_mode: 'normal', alpha_layout: 'sbs_rgb_alpha' } },
    };
    assert.equal(giftToFormState(slipper).repeat_sound, true);
    assert.equal(giftToFormState(galaxy).repeat_sound, false);
    assert.deepEqual(buildGiftUpdatePatch(galaxy, giftToFormState(galaxy)), {});
    const galaxyWithRepeat = buildGiftUpdatePatch(galaxy, { ...giftToFormState(galaxy), repeat_sound: true });
    assert.deepEqual(galaxyWithRepeat, {
      metadata: {
        tier_group: 'grand',
        presentation: { blend_mode: 'normal', alpha_layout: 'sbs_rgb_alpha', repeat_sound: true },
      },
    });
    assert.equal('reward_level' in galaxyWithRepeat, false);
    assert.equal('cost' in galaxyWithRepeat, false);
    assert.equal('icon_url' in galaxyWithRepeat, false);
  });
});

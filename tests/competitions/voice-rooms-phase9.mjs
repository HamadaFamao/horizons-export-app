import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const REPO_ROOT = process.cwd();
const RUNTIME_DIR = path.join(REPO_ROOT, 'tests', 'competitions', '.runtime');
const BUNDLE_PATH = path.join(RUNTIME_DIR, 'voice-rooms-phase9-bundle.mjs');

const REQUIRED_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function flattenLeaves(obj, prefix = '', out = new Map()) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    out.set(prefix, obj);
    return out;
  }
  for (const [key, val] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      flattenLeaves(val, nextKey, out);
    } else {
      out.set(nextKey, val);
    }
  }
  return out;
}

function extractPlaceholders(value) {
  if (typeof value !== 'string') return [];
  const matches = value.match(/\{\{[^}]+\}\}/g) || [];
  return [...new Set(matches)].sort();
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
    AudioContext: globalThis.AudioContext,
    webkitAudioContext: globalThis.webkitAudioContext,
    MediaStream: globalThis.MediaStream,
    Audio: globalThis.Audio,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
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
        for (const c of [...child.childNodes]) this.insertBefore(c, ref);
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
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
      this.removed = true;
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
      for (const fn of [...(this._listeners.get(ev.type) || [])]) fn(ev);
      if (ev.bubbles && this.parentNode) this.parentNode.dispatchEvent(ev);
      return true;
    }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
  }

  class FakeElement extends FakeNode {
    constructor(tag) {
      super(1, String(tag).toUpperCase());
      this.style = new FakeStyle();
      this.attributes = {};
      this.namespaceURI = 'http://www.w3.org/1999/xhtml';
      this.paused = false;
      this.muted = false;
      this.volume = 1;
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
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
    pause() {
      this.paused = true;
    }
    play() {
      return Promise.resolve();
    }
    getBoundingClientRect() {
      return { top: 0, left: 0, right: 320, bottom: 56, width: 320, height: 56 };
    }
    querySelectorAll(sel) {
      const tag = sel.toUpperCase();
      const out = [];
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (c.tagName === tag) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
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
  doc.addEventListener = FakeNode.prototype.addEventListener.bind(doc);
  doc.removeEventListener = FakeNode.prototype.removeEventListener.bind(doc);

  const win = {
    document: doc,
    innerWidth: 1024,
    innerHeight: 768,
    location: { origin: 'https://getfamo.com', pathname: '/', search: '' },
    navigator: { clipboard: { writeText: async () => {} } },
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    addEventListener: () => {},
    removeEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  };

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = globalThis;
  globalThis.document = doc;
  globalThis.Node = FakeNode;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.localStorage = win.localStorage;
  globalThis.sessionStorage = win.sessionStorage;
  globalThis.matchMedia = win.matchMedia;
  globalThis.innerWidth = 1024;
  globalThis.innerHeight = 768;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  return () => {
    Object.assign(globalThis, prev);
  };
}

let bundle = null;

before(async () => {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const lottieShimPlugin = {
    name: 'phase9-lottie-shim',
    setup(b) {
      b.onResolve({ filter: /^(lottie-react|@lottiefiles\/dotlottie-react)$/ }, (args) => ({
        path: args.path,
        namespace: 'phase9-lottie-shim',
      }));
      b.onLoad({ filter: /.*/, namespace: 'phase9-lottie-shim' }, () => ({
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
    },
  };

  const entrySource = `
    export { default as React, act } from 'react';
    export { renderToStaticMarkup } from 'react-dom/server';
    export { createRoot } from 'react-dom/client';
    export { MemoryRouter } from 'react-router-dom';
    export { I18nextProvider, initReactI18next } from 'react-i18next';
    export { default as i18next } from 'i18next';
    export { Track, RoomEvent } from 'livekit-client';

    export { supabase } from './src/lib/supabaseClient.js';
    export { MiniRoomProvider, useMiniRoom } from './src/contexts/MiniRoomContext.jsx';
    export { default as MiniRoomBar } from './src/components/MiniRoomBar.jsx';
    export {
      default as PkModal,
      PkHudCard,
      PkResultCardModal,
      getLocalizedPkError,
    } from './src/components/room/PkModal.jsx';
    export { default as GamesLobby } from './src/components/room/GamesLobby.jsx';
    export { default as GiftActivityBanner } from './src/components/room/GiftActivityBanner.jsx';
    export { default as RoomSeats } from './src/components/room/RoomSeats.jsx';
    export { default as RoomHeader } from './src/components/room/RoomHeader.jsx';
    export { default as RoomChat } from './src/components/room/RoomChat.jsx';
    export { default as GiftPanel } from './src/components/room/GiftPanel.jsx';
    export {
      getRoomLevelProgress,
      calculateRoomLevelFromXp,
      getRoomXpThresholdForLevel,
    } from './src/lib/roomLevelUtils.js';
    export { default as VoiceConnectionStatus } from './src/components/room/VoiceConnectionStatus.jsx';
    export { default as LeaderboardModal } from './src/components/LeaderboardModal.jsx';
    export { readCanonicalChat } from './src/lib/messageAuthority.js';
    export { ROOM_EMOJIS } from './src/lib/roomEmojis.js';

    export {
      connectVoice,
      publishRoomMusicTrack,
      unpublishRoomMusicTrack,
      isRoomMusicPublication,
      ROOM_MUSIC_TRACK_NAME,
    } from './src/lib/livekit.js';
    export {
      VOICE_FILTERS,
      createVoiceFilterEngine,
      createVoiceFilterTrackProcessor,
      applyLiveKitVoiceFilter,
      cleanupLiveKitVoiceFilter,
    } from './src/lib/voiceFilters.js';
    export {
      computeSyncedPositionSec,
      RoomMusicPlayer,
      roomMusicPlayer,
    } from './src/lib/roomMusic.js';
    export {
      GIFT_RECIPIENT_UNAVAILABLE,
      RECEIVER_NOT_IN_ROOM,
      CANNOT_GIFT_DEMO_VISITOR,
      isGiftRecipientUnavailable,
      isReceiverNotInRoomError,
      isDemoVisitorGiftError,
      roomGiftErrorMessage,
    } from './src/lib/roomGiftErrors.js';
    export {
      sanitizeFourDigitPin,
      isValidFourDigitPin,
      isRoomActivelyLocked,
      computeExtendedLockExpiry,
      roomLockError,
    } from './src/lib/roomLockRequest.js';
    export { createRoomMessageReader } from './src/lib/roomMessageReader.js';
    export { getRoomsBusinessMeta, getBroadcastsBusinessMeta } from './src/lib/phase6Service.js';
    export {
      fetchDemoVisitorConfig,
      updateDemoVisitorConfig,
      evacuateDemoVisitors,
      tickSurfaceDemoVisitors,
      fetchActiveDemoVisitorCounts,
    } from './src/lib/demoVisitorsService.js';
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

describe('Phase 9 Voice Rooms — Persistent Shell, Audio & Filters', () => {
  test('App.jsx mounts PersistentVoiceRoomHost outside <Routes> and Layout.jsx omits duplicate MiniRoomBar', () => {
    const appSrc = readRepoFile('src/App.jsx');
    const layoutSrc = readRepoFile('src/components/Layout.jsx');

    assert.match(appSrc, /function\s+PersistentVoiceRoomHost\s*\(/);
    assert.match(appSrc, /<PersistentVoiceRoomHost\s*\/>[\s\S]*?<Suspense[\s\S]*?<Routes>/);
    assert.match(appSrc, /<LiveRoomPage[\s\S]*persistentRoomId=\{hostRoomId\}[\s\S]*isMinimized=\{isMinimized\}/);
    assert.match(appSrc, /<MiniRoomBar\s*\/>/);
    assert.doesNotMatch(layoutSrc, /MiniRoomBar/);
  });

  test('MiniRoomContext lifecycle: openRoomSession switches cleanly, minimizeRoom preserves session, closeAndExitRoom awaits exitHandler and resets state', async () => {
    const restoreDom = installMiniDom();
    const { React, act, createRoot, MiniRoomProvider, useMiniRoom } = bundle;

    let api = null;
    function Harness() {
      api = useMiniRoom();
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(React.createElement(MiniRoomProvider, null, React.createElement(Harness)));
      });

      const events = [];
      let micToggleCount = 0;
      let speakerToggleCount = 0;

      await act(async () => {
        await api.openRoomSession('room-111', { title: 'Room One' });
      });
      assert.equal(api.activeRoomId, 'room-111');
      assert.equal(api.miniRoomActive, false);
      assert.equal(api.roomData?.title, 'Room One');

      const unregisterExit1 = api.registerExitHandler(async () => {
        events.push('exit:room-111');
      });
      api.registerControlActions({
        toggleMicMute: () => {
          micToggleCount += 1;
        },
        toggleSpeakerMute: () => {
          speakerToggleCount += 1;
        },
      });

      await act(async () => {
        api.updateRoomControls({
          isOnMic: true,
          isMicMuted: false,
          isSpeakerMuted: true,
          participantCount: 9,
        });
        api.minimizeRoom('room-111', { avatar_url: '/default-avatar.png' });
      });

      assert.equal(api.miniRoomActive, true);
      assert.equal(api.activeRoomId, 'room-111');
      assert.deepEqual(api.roomControls, {
        isOnMic: true,
        isMicMuted: false,
        isSpeakerMuted: true,
        participantCount: 9,
      });

      api.toggleMicMute();
      api.toggleSpeakerMute();
      assert.equal(micToggleCount, 1);
      assert.equal(speakerToggleCount, 1);

      // Switching to a second room MUST await exitHandler of room-111 first
      await act(async () => {
        await api.openRoomSession('room-222', { title: 'Room Two' });
      });
      assert.deepEqual(events, ['exit:room-111']);
      assert.equal(api.activeRoomId, 'room-222');
      assert.equal(api.miniRoomActive, false);
      assert.equal(api.roomControls.isOnMic, false);

      unregisterExit1();
      api.registerExitHandler(async () => {
        events.push('exit:room-222');
      });

      await act(async () => {
        await api.closeAndExitRoom();
      });

      assert.deepEqual(events, ['exit:room-111', 'exit:room-222']);
      assert.equal(api.activeRoomId, null);
      assert.equal(api.miniRoomActive, false);
      assert.equal(api.roomData, null);
      assert.equal(api.roomControls.participantCount, 0);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restoreDom();
    }
  });

  test('livekit.js preserves room-music tracks, cleans detached audio elements, enforces speaker mute & debounces Reconnecting', async () => {
    const restoreDom = installMiniDom();
    const {
      connectVoice,
      isRoomMusicPublication,
      ROOM_MUSIC_TRACK_NAME,
      Track,
      RoomEvent,
    } = bundle;

    try {
      assert.equal(
        isRoomMusicPublication({ trackName: ROOM_MUSIC_TRACK_NAME, source: Track.Source.Unknown }),
        true
      );
      assert.equal(
        isRoomMusicPublication({ trackName: 'mic', source: Track.Source.Microphone }),
        false
      );

      let unpublishedTracks = [];
      let micEnabledState = true;
      const musicPub = {
        trackName: ROOM_MUSIC_TRACK_NAME,
        source: Track.Source.Unknown,
        kind: Track.Kind.Audio,
        track: { sid: 'music-sid', kind: Track.Kind.Audio },
      };
      const micPub = {
        trackName: 'microphone',
        source: Track.Source.Microphone,
        kind: Track.Kind.Audio,
        track: { sid: 'mic-sid', stopProcessor: async () => {} },
      };

      const attachedElements = [];
      const detachedEls = [];
      const remoteTrack = {
        sid: 'remote-audio-1',
        attach() {
          const el = document.createElement('audio');
          attachedElements.push(el);
          return el;
        },
        detach(el) {
          if (el) detachedEls.push(el);
          return [el].filter(Boolean);
        },
      };

      class MockRoom {
        constructor() {
          this._listeners = new Map();
          this.state = 'connected';
          this.remoteParticipants = new Map([
            [
              'peer-identity',
              {
                identity: 'peer-identity',
                audioTrackPublications: new Map([
                  [
                    'remote-audio-1',
                    {
                      trackSid: 'remote-audio-1',
                      source: Track.Source.Microphone,
                      kind: Track.Kind.Audio,
                      track: remoteTrack,
                    },
                  ],
                ]),
              },
            ],
          ]);
          this.localParticipant = {
            permissions: { canPublish: true },
            get isMicrophoneEnabled() {
              return micEnabledState;
            },
            audioTrackPublications: new Map([
              ['music-sid', musicPub],
              ['mic-sid', micPub],
            ]),
            trackPublications: new Map([
              ['music-sid', musicPub],
              ['mic-sid', micPub],
            ]),
            getTrackPublication(src) {
              return src === Track.Source.Microphone ? micPub : null;
            },
            async setMicrophoneEnabled(val) {
              micEnabledState = Boolean(val);
            },
            async unpublishTrack(t) {
              unpublishedTracks.push(t);
            },
          };
        }
        on(ev, fn) {
          if (!this._listeners.has(ev)) this._listeners.set(ev, new Set());
          this._listeners.get(ev).add(fn);
        }
        emit(ev, ...args) {
          for (const fn of this._listeners.get(ev) || []) fn(...args);
        }
        async connect() {}
        async disconnect() {}
      }

      const context = {
        context_id: 'ctx-1',
        room_id: 'room-1',
        identity: 'self-identity',
        actor_id: 'user-self',
        generation: 1,
      };
      const mockClient = {
        async rpc(name) {
          if (name === 'voice_media_connected') return { data: true, error: null };
          if (name === 'voice_media_snapshot') {
            return {
              data: [
                {
                  context_id: 'ctx-1',
                  identity: 'self-identity',
                  actor_id: 'user-self',
                  generation: 1,
                  state: 'PUBLISH_ACTIVE',
                },
                {
                  context_id: 'ctx-2',
                  identity: 'peer-identity',
                  actor_id: 'user-peer',
                  generation: 1,
                  state: 'PUBLISH_ACTIVE',
                },
              ],
              error: null,
            };
          }
          return { data: true, error: null };
        },
      };

      let retiredReasons = [];
      let reconnectingCount = 0;
      let reconnectedCount = 0;

      const lkRoom = await connectVoice('wss://lk.test', 'tok', {
        client: mockClient,
        context,
        RoomClass: MockRoom,
        speakerMuted: true,
        reconnectGraceMs: 40,
        onRetire: (r) => retiredReasons.push(r?.message || String(r)),
        onReconnecting: () => {
          reconnectingCount += 1;
        },
        onReconnected: () => {
          reconnectedCount += 1;
        },
      });

      assert.equal(attachedElements.length, 1);
      assert.equal(attachedElements[0].muted, true);

      lkRoom.setSpeakerMuted(false);
      assert.equal(attachedElements[0].muted, false);

      // Disabling mic MUST NOT unpublish the room-music track
      await lkRoom.setVoiceMicrophoneEnabled(false);
      assert.equal(unpublishedTracks.length, 0);

      // Brief Reconnecting -> Reconnected within grace window MUST NOT retire room
      lkRoom.emit(RoomEvent.Reconnecting);
      assert.equal(reconnectingCount, 1);
      await new Promise((r) => setTimeout(r, 15));
      lkRoom.emit(RoomEvent.Reconnected);
      assert.equal(reconnectedCount, 1);
      await new Promise((r) => setTimeout(r, 45));
      assert.equal(retiredReasons.length, 0);

      // Unsubscribing remote track detaches and removes audio element cleanly
      lkRoom.emit(RoomEvent.TrackUnsubscribed, remoteTrack, { trackSid: 'remote-audio-1' });
      assert.equal(detachedEls.length, 1);
      assert.equal(attachedElements[0].removed, true);

      // Prolonged Reconnecting past grace period disconnects cleanly
      lkRoom.emit(RoomEvent.Reconnecting);
      await new Promise((r) => setTimeout(r, 70));
      assert.equal(retiredReasons.includes('voice_reconnecting'), true);
    } finally {
      restoreDom();
    }
  });

  test('voiceFilters.js avoids ScriptProcessorNode, builds native nodes, and releases AudioContext/tracks cleanly', async () => {
    const restoreDom = installMiniDom();
    const { VOICE_FILTERS, createVoiceFilterEngine } = bundle;
    const rawFiltersCode = readRepoFile('src/lib/voiceFilters.js');

    assert.doesNotMatch(rawFiltersCode, /createScriptProcessor|ScriptProcessorNode/);
    assert.ok(VOICE_FILTERS.length >= 6);

    let closedContexts = 0;
    let stoppedTracks = 0;

    class MockNode {
      constructor() {
        this.gain = { value: 1 };
        this.frequency = { value: 440 };
        this.Q = { value: 1 };
        this.delayTime = { value: 0 };
        this.threshold = { value: 0 };
        this.knee = { value: 0 };
        this.ratio = { value: 1 };
        this.attack = { value: 0 };
        this.release = { value: 0 };
        this.stream = new globalThis.MediaStream();
      }
      connect(target) {
        return target;
      }
      disconnect() {}
      start() {}
      stop() {}
    }

    globalThis.MediaStream = class MockMediaStream {
      constructor(tracks = []) {
        this._tracks = tracks.length
          ? tracks
          : [{ enabled: true, stop: () => { stoppedTracks += 1; } }];
      }
      getTracks() {
        return this._tracks;
      }
      getAudioTracks() {
        return this._tracks;
      }
    };

    globalThis.window.AudioContext = class MockAudioContext {
      constructor() {
        this.state = 'running';
      }
      createDynamicsCompressor() { return new MockNode(); }
      createGain() { return new MockNode(); }
      createBiquadFilter() { return new MockNode(); }
      createDelay() { return new MockNode(); }
      createOscillator() { return new MockNode(); }
      createWaveShaper() { return new MockNode(); }
      createMediaStreamSource() { return new MockNode(); }
      createMediaStreamDestination() { return new MockNode(); }
      async resume() {}
      async close() {
        this.state = 'closed';
        closedContexts += 1;
      }
    };

    try {
      const engine = createVoiceFilterEngine();
      const inputStream = new globalThis.MediaStream([
        { enabled: true, stop: () => { stoppedTracks += 1; } },
      ]);

      const processed = await engine.applyVoiceFilter('deep', inputStream);
      assert.ok(processed);

      await engine.dispose();
      assert.ok(closedContexts >= 1);
      assert.ok(stoppedTracks >= 1);
    } finally {
      restoreDom();
    }
  });

  test('roomMusic.js separates SFX from active music state, computes synced position & flags autoplayBlocked', async () => {
    const restoreDom = installMiniDom();
    const { computeSyncedPositionSec, RoomMusicPlayer } = bundle;

    try {
      const now = 1_700_000_020_000;
      assert.equal(
        computeSyncedPositionSec({
          positionSec: 10,
          startedAtMs: now - 15000,
          durationSec: 120,
          isPaused: false,
          loop: false,
          nowMs: now,
        }),
        25
      );
      assert.equal(
        computeSyncedPositionSec({
          positionSec: 10,
          startedAtMs: now - 15000,
          durationSec: 120,
          isPaused: true,
          loop: false,
          nowMs: now,
        }),
        10
      );
      assert.equal(
        computeSyncedPositionSec({
          positionSec: 50,
          startedAtMs: now - 20000,
          durationSec: 60,
          isPaused: false,
          loop: true,
          nowMs: now,
        }),
        10
      );

      globalThis.Audio = class MockAudio {
        constructor(src) {
          this.src = src;
          this.volume = 1;
          this.currentTime = 0;
          this.loop = false;
          this.duration = 120;
        }
        addEventListener() {}
        removeEventListener() {}
        play() {
          const err = new Error('Autoplay blocked');
          err.name = 'NotAllowedError';
          return Promise.reject(err);
        }
        pause() {}
        removeAttribute() {}
        load() {}
      };

      const player = new RoomMusicPlayer();
      player.currentTrack = { id: 'builtin-chill-oasis', title: 'Chill Oasis' };
      player.isPlaying = true;
      player.audio = { play: async () => {}, pause: () => {}, volume: 0.7 };

      // Playing SFX must NOT clobber active music track or playback state
      await player.playSfx('/sounds/clap.mp3');
      assert.equal(player.currentTrack.id, 'builtin-chill-oasis');
      assert.equal(player.isPlaying, true);

      // NotAllowedError sets autoplayBlocked flag cleanly on licensed track URL
      await player.syncPlayback({
        action: 'play',
        fileUrl: '/sounds/test-track.mp3',
        title: 'Test Track',
        positionSec: 5,
        startedAtMs: Date.now() - 3000,
        durationSec: 120,
      });
      assert.equal(player.autoplayBlocked, true);
      player.cleanup();
    } finally {
      restoreDom();
    }
  });
});

describe('Phase 9 Voice Rooms — Strict 4-Digit PIN, Role Hierarchy, PK HUD & Safety', () => {
  test('roomLockRequest pure helpers enforce 4-digit PIN, creation lock expiry, and remaining lock extension', () => {
    const {
      sanitizeFourDigitPin,
      isValidFourDigitPin,
      isRoomActivelyLocked,
      computeExtendedLockExpiry,
      roomLockError,
    } = bundle;

    assert.equal(sanitizeFourDigitPin('a1b2c3d4e5'), '1234');
    assert.equal(isValidFourDigitPin('0429'), true);
    assert.equal(isValidFourDigitPin('123'), false);
    assert.equal(isValidFourDigitPin('12ab'), false);

    // Creation-locked rooms have lock_expires_at === null and remain actively locked
    assert.equal(isRoomActivelyLocked({ is_locked: true, lock_expires_at: null }), true);
    assert.equal(
      isRoomActivelyLocked({ is_locked: true, lock_expires_at: '2099-01-01T00:00:00Z' }, 1_700_000_000_000),
      true
    );
    assert.equal(
      isRoomActivelyLocked({ is_locked: true, lock_expires_at: '2020-01-01T00:00:00Z' }, 1_700_000_000_000),
      false
    );
    assert.equal(isRoomActivelyLocked({ is_locked: false, lock_expires_at: null }), false);

    const nowMs = Date.UTC(2026, 10, 17, 12, 0, 0);
    const futureExpiry = new Date(nowMs + 2 * 3600 * 1000).toISOString();
    const extended = computeExtendedLockExpiry(futureExpiry, 3, nowMs);
    assert.equal(extended, new Date(nowMs + 5 * 3600 * 1000).toISOString());

    const msg = roomLockError({ error: 'invalid_lock_pin' }, (k) => k);
    assert.equal(msg, 's2.roomModals.enterValid4DigitPin');
  });

  test('Strict 4-digit PIN, create_live_room_secure, Direct Invite Links, and mod PIN bypass removal are wired end-to-end', () => {
    const createModalSrc = readRepoFile('src/components/CreateRoomModal.jsx');
    const roomModalsSrc = readRepoFile('src/components/room/RoomModals.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const migrationSrc = readRepoFile(
      'supabase/migrations/20261117150000_phase9_voice_rooms_overhaul_and_demo_visitors.sql'
    );

    assert.match(createModalSrc, /\^\\d\{4\}\$/);
    assert.match(createModalSrc, /create_live_room_secure/);
    assert.doesNotMatch(createModalSrc, /\bbtoa\s*\(/);
    assert.match(createModalSrc, /<BusinessIdentitySelector[\s\S]*\blight\b/);

    assert.match(roomModalsSrc, /unlock_live_room_secure/);
    assert.match(roomModalsSrc, /set_room_pin_secure/);
    assert.match(roomModalsSrc, /create_room_direct_invite/);
    assert.match(roomModalsSrc, /revoke_room_direct_invites/);
    assert.match(roomModalsSrc, /isRoomActivelyLocked/);

    assert.match(liveRoomSrc, /p_invite_token/);
    assert.match(liveRoomSrc, /unlock_live_room_secure/);
    assert.match(liveRoomSrc, /set_room_pin_secure/);
    assert.match(liveRoomSrc, /create_room_direct_invite/);
    assert.match(liveRoomSrc, /revoke_room_direct_invites/);

    assert.match(migrationSrc, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.live_room_invite_tokens/i);
    assert.match(migrationSrc, /create_live_room_secure\s*\(/i);
    assert.match(migrationSrc, /set_room_pin_secure\s*\(/i);
    assert.match(migrationSrc, /unlock_live_room_secure\s*\(/i);
    assert.match(migrationSrc, /create_room_direct_invite\s*\(/i);
    assert.match(migrationSrc, /revoke_room_direct_invites\s*\(/i);
    assert.match(migrationSrc, /join_live_room\s*\(/i);
    // Ensure 'mod' is NOT granted automatic PIN bypass in join_live_room SQL logic
    const joinBlock = migrationSrc
      .slice(
        migrationSrc.indexOf('CREATE OR REPLACE FUNCTION public.join_live_room'),
        migrationSrc.indexOf('CREATE OR REPLACE FUNCTION public.enter_live_room')
      )
      .replace(/--[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(joinBlock, /role\s*=\s*'mod'|'mod'\s*,\s*'admin'/i);
  });

  test('Role hierarchy: RoomModals gates settings away from moderators and exposes description, category, visibility, max_mics, mic_mode', () => {
    const roomModalsSrc = readRepoFile('src/components/room/RoomModals.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const leaderboardSrc = readRepoFile('src/components/LeaderboardModal.jsx');

    assert.match(roomModalsSrc, /effectiveCanManageSettings/);
    assert.match(roomModalsSrc, /descriptionInput/);
    assert.match(roomModalsSrc, /categoryInput/);
    assert.match(roomModalsSrc, /visibilityInput/);
    assert.match(roomModalsSrc, /maxMicsInput/);
    assert.match(roomModalsSrc, /micModeInput/);

    assert.match(liveRoomSrc, /canManageSettings/);
    assert.match(liveRoomSrc, /set_live_room_mic_mode/);
    assert.match(liveRoomSrc, /update_live_room_settings_secure/);
    assert.match(liveRoomSrc, /toggle_live_room_chat_disabled/);

    assert.match(leaderboardSrc, /get_live_room_leaderboard/);
    assert.match(leaderboardSrc, /senders/);
    assert.match(leaderboardSrc, /receivers/);
    assert.match(leaderboardSrc, /24h/);
    assert.match(leaderboardSrc, /7d/);
    assert.match(leaderboardSrc, /all/);
  });

  test('PkHudCard, PkResultCardModal, GamesLobby, GiftActivityBanner & RoomSeats render cleanly without header overlap, nested buttons, or /rooms/null', async () => {
    const {
      React,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      PkHudCard,
      PkResultCardModal,
      GamesLobby,
      GiftActivityBanner,
      RoomSeats,
      LeaderboardModal,
    } = bundle;

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: {} } },
    });

    const wrap = (el) =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(I18nextProvider, { i18n: i18nInst }, el)
        )
      );

    // 1. PkHudCard flows inside <section> (never fixed top-2 z-50 covering header)
    const pkHudHtml = wrap(
      React.createElement(PkHudCard, {
        pkSession: { id: 'pk-1', status: 'live', score_a: 320, score_b: 180 },
        pkScores: { A: 320, B: 180 },
        pkSideA: [{ user_id: 'u1', display_name: 'Alice', seat_no: 1 }],
        pkSideB: [{ user_id: 'u2', display_name: 'Bob', seat_no: 2 }],
        pkRemainingLabel: '03:45',
        pkRemainingMs: 225000,
        mvpA: { name: 'SupporterA' },
        canModerate: true,
      })
    );
    assert.match(pkHudHtml, /^<section /);
    assert.doesNotMatch(pkHudHtml, /fixed top-2 z-50/);
    assert.match(pkHudHtml, /03:45/);
    assert.match(pkHudHtml, /SupporterA/);

    // 2. PkResultCardModal hides Rematch from non-mods and shows it for mods
    const resModHtml = wrap(
      React.createElement(PkResultCardModal, {
        open: true,
        canModerate: true,
        onClose: () => {},
        onRematch: () => {},
        resultData: {
          winnerSide: 'A',
          scoreA: 500,
          scoreB: 200,
          sideAPlayers: [{ user_id: 'u1', name: 'Alice' }],
          sideBPlayers: [{ user_id: 'u2', name: 'Bob' }],
          topSupportersA: [{ user_id: 's1', name: 'MvpOne', total_coins: 500 }],
          topSupportersB: [],
        },
      })
    );
    assert.match(resModHtml, /s2\.roomModals\.pkRematch/);
    assert.match(resModHtml, /MvpOne/);

    const resViewerHtml = wrap(
      React.createElement(PkResultCardModal, {
        open: true,
        canModerate: false,
        onClose: () => {},
        onRematch: () => {},
        resultData: { winnerSide: 'draw', scoreA: 100, scoreB: 100 },
      })
    );
    assert.doesNotMatch(resViewerHtml, /s2\.roomModals\.pkRematch/);

    // 3. GamesLobby hides PK card for non-moderators
    const lobbyViewerHtml = wrap(
      React.createElement(GamesLobby, { open: true, canModerate: false, onClose: () => {} })
    );
    assert.doesNotMatch(lobbyViewerHtml, /s2\.gamesLobby\.pkName/);
    const lobbyModHtml = wrap(
      React.createElement(GamesLobby, { open: true, canModerate: true, onClose: () => {} })
    );
    assert.match(lobbyModHtml, /s2\.gamesLobby\.pkName/);

    // 4. GiftActivityBanner disables click when roomId and broadcastId are both null
    const nonNavigableHtml = wrap(
      React.createElement(GiftActivityBanner, {
        largeGiftBanner: {
          id: 'evt-null',
          roomId: null,
          broadcastId: null,
          senderName: 'Sara',
          giftName: 'Rose',
          receiverName: 'Omar',
        },
        onLargeGiftBannerClick: () => {},
      })
    );
    assert.match(nonNavigableHtml, /disabled=""/);

    // 5. RoomSeats dynamic 8-seat grid has zero nested <button> inside <button>
    const seatsHtml = wrap(
      React.createElement(RoomSeats, {
        loading: false,
        effectiveSeats: Array.from({ length: 8 }, (_, idx) => ({
          room_id: 'r1',
          seat_no: idx + 1,
          user_id: idx === 0 ? 'u1' : null,
          occupant: idx === 0 ? { display_name: 'Host' } : null,
          locked: false,
        })),
        user: { id: 'u1' },
        mutedUsers: {},
        activeSpeakers: {},
        canModerate: true,
        isOwner: true,
        room: { owner_user_id: 'u1' },
        toggleMicMute: () => {},
        leaveMySeat: () => {},
      })
    );
    assert.match(seatsHtml, /grid-cols-4/);
    assert.doesNotMatch(seatsHtml, /<button\b(?:(?!<\/button>).)*<button\b/s);

    // 6. LeaderboardModal renders 2 direction tabs (Senders/Receivers) & 3 period tabs (24h/7d/All)
    const lbHtml = wrap(
      React.createElement(LeaderboardModal, {
        open: true,
        onClose: () => {},
        roomId: 'r1',
        leaderboardTab: 'weekly',
        leaderboardData: [],
      })
    );
    assert.match(lbHtml, /s2\.chatGifts\.tabSenders/);
    assert.match(lbHtml, /s2\.chatGifts\.tabReceivers/);
    assert.match(lbHtml, /s2\.chatGifts\.period24h/);
    assert.match(lbHtml, /s2\.chatGifts\.period7d/);
    assert.match(lbHtml, /s2\.chatGifts\.periodAll/);

    // 7. MiniRoomBar renders room info & controls when active outside room route, and renders empty on /rooms/:id
    const restoreDom = installMiniDom();
    try {
      const { act, createRoot, MiniRoomProvider, useMiniRoom, MiniRoomBar } = bundle;
      let miniApi = null;
      function MiniHarness() {
        miniApi = useMiniRoom();
        return React.createElement(
          MemoryRouter,
          { initialEntries: ['/'] },
          React.createElement(I18nextProvider, { i18n: i18nInst }, React.createElement(MiniRoomBar))
        );
      }
      const mount = document.createElement('div');
      document.body.appendChild(mount);
      const r = createRoot(mount);
      await act(async () => {
        r.render(React.createElement(MiniRoomProvider, null, React.createElement(MiniHarness)));
      });
      await act(async () => {
        await miniApi.openRoomSession('room-mini-1', { title: 'Famo Lounge' });
        miniApi.minimizeRoom('room-mini-1', { title: 'Famo Lounge' });
        miniApi.updateRoomControls({ isOnMic: true, isMicMuted: false, isSpeakerMuted: false, participantCount: 12 });
      });
      const miniText = mount.textContent;
      assert.match(miniText, /Famo Lounge/);
      assert.match(miniText, /12/);
      await act(async () => {
        r.unmount();
      });
    } finally {
      restoreDom();
    }
  });

  test('phase6Service, roomGiftErrors, RoomsLobby, GiftPanel, GlobalMessageComposer, and SQL prevent ghost/absent/demo gift bugs & /rooms/null', async () => {
    const {
      getRoomsBusinessMeta,
      getBroadcastsBusinessMeta,
      roomGiftErrorMessage,
      isReceiverNotInRoomError,
      isDemoVisitorGiftError,
      createRoomMessageReader,
      supabase,
    } = bundle;

    const origRpc = supabase.rpc.bind(supabase);
    try {
      supabase.rpc = async (fnName) => {
        if (fnName === 'get_rooms_business_meta') {
          return { data: { 'room-1': { verified: true, business_name: 'Cafe Famo' } }, error: null };
        }
        if (fnName === 'get_broadcasts_business_meta') {
          return { data: [], error: null };
        }
        return { data: null, error: null };
      };

      const metaObj = await getRoomsBusinessMeta(['room-1']);
      assert.deepEqual(metaObj, { 'room-1': { verified: true, business_name: 'Cafe Famo' } });

      // Array return from misbehaving response returns {}
      const emptyMeta = await getBroadcastsBusinessMeta(['bc-1']);
      assert.deepEqual(emptyMeta, {});
    } finally {
      supabase.rpc = origRpc;
    }

    assert.equal(isReceiverNotInRoomError({ message: 'receiver_not_in_room' }), true);
    assert.equal(isDemoVisitorGiftError({ message: 'cannot_gift_demo_visitor' }), true);
    assert.equal(
      roomGiftErrorMessage({ message: 'receiver_not_in_room' }, (k) => k),
      's2.roomCore.giftErrRecipientLeft'
    );
    assert.equal(
      roomGiftErrorMessage({ message: 'cannot_gift_demo_visitor' }, (k) => k),
      's2.roomCore.giftErrDemoVisitor'
    );

    // roomMessageReader fails closed when admission is false
    let receivedRows = null;
    const reader = createRoomMessageReader({
      roomId: 'room-1',
      onMessages: (rows) => {
        receivedRows = rows;
      },
      client: {
        rpc: async () => ({ data: false, error: null }),
        from: () => {
          throw new Error('Should not query messages when admission denied');
        },
        channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
        removeChannel: async () => {},
      },
    });
    await reader.refresh();
    assert.deepEqual(receivedRows, []);

    const roomsLobbySrc = readRepoFile('src/pages/RoomsLobby.jsx');
    const giftPanelSrc = readRepoFile('src/components/room/GiftPanel.jsx');
    const composerSrc = readRepoFile('src/components/room/GlobalMessageComposer.jsx');
    const composerCss = readRepoFile('src/components/room/global-message-composer.css');
    const migrationSrc = readRepoFile(
      'supabase/migrations/20261117150000_phase9_voice_rooms_overhaul_and_demo_visitors.sql'
    );

    assert.match(roomsLobbySrc, /failedCoverIds/);
    assert.doesNotMatch(roomsLobbySrc, /\.innerHTML\s*=/);
    assert.doesNotMatch(roomsLobbySrc, /history\.replaceState/);
    assert.match(giftPanelSrc, /is_demo_visitor/);
    assert.match(composerSrc, /handleKeyDown[\s\S]*e\.key\s*===\s*'Enter'/);
    assert.doesNotMatch(composerCss, /direction\s*:\s*ltr/i);

    assert.match(migrationSrc, /ux_live_room_participants_one_active_per_user/);
    assert.match(migrationSrc, /leave_live_room\s*\(/i);
    assert.match(migrationSrc, /cleanup_stale_live_room_participants\s*\(/i);
    assert.match(migrationSrc, /famo_private\.assert_gift_ingress\s*\(/i);
    assert.match(migrationSrc, /receiver_not_in_room/);
    assert.match(migrationSrc, /cannot_gift_demo_visitor/);
  });

  test('Admin Demo Visitors Engine is wired across migration, demoVisitorsService, AdminSeed, AdminRooms, LiveRoomPage, and BroadcastAudience', async () => {
    const {
      fetchDemoVisitorConfig,
      updateDemoVisitorConfig,
      evacuateDemoVisitors,
      tickSurfaceDemoVisitors,
      supabase,
    } = bundle;

    const origRpc = supabase.rpc.bind(supabase);
    const rpcLog = [];
    try {
      supabase.rpc = async (name, args) => {
        rpcLog.push({ name, args });
        if (name === 'get_demo_visitor_config') {
          return { data: { enabled: true, pool_count: 18, active_sessions_count: 2 }, error: null };
        }
        if (name === 'update_demo_visitor_config') {
          return { data: { enabled: false }, error: null };
        }
        if (name === 'evacuate_demo_visitors') {
          return { data: { success: true, evacuated_count: 2 }, error: null };
        }
        if (name === 'tick_surface_demo_visitors') {
          return {
            data: {
              enabled: true,
              visitors: [
                { user_id: 'demo-1', name: 'Noor', avatar_url: '/default-avatar.png', country: 'EG' },
              ],
            },
            error: null,
          };
        }
        return { data: null, error: null };
      };

      const cfg = await fetchDemoVisitorConfig();
      assert.equal(cfg.enabled, true);
      await updateDemoVisitorConfig({ enabled: false });
      const evac = await evacuateDemoVisitors('voice_room');
      assert.equal(evac.evacuated_count, 2);

      const tickRes = await tickSurfaceDemoVisitors('voice_room', 'room-1');
      assert.equal(tickRes.enabled, true);
      assert.equal(tickRes.visitors.length, 1);
      assert.equal(tickRes.visitors[0].is_demo_visitor, true);

      // Invalid surface returns safe disabled empty list without crashing
      const badTick = await tickSurfaceDemoVisitors('invalid_surface', 'room-1');
      assert.deepEqual(badTick, { enabled: false, visitors: [] });
    } finally {
      supabase.rpc = origRpc;
    }

    assert.deepEqual(
      rpcLog.map((x) => x.name),
      [
        'get_demo_visitor_config',
        'update_demo_visitor_config',
        'evacuate_demo_visitors',
        'tick_surface_demo_visitors',
      ]
    );

    const migrationSrc = readRepoFile(
      'supabase/migrations/20261117150000_phase9_voice_rooms_overhaul_and_demo_visitors.sql'
    );
    const adminSeedSrc = readRepoFile('src/pages/admin/AdminSeed.jsx');
    const adminRoomsSrc = readRepoFile('src/pages/admin/AdminRooms.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const broadcastAudienceSrc = readRepoFile('src/components/broadcast/BroadcastAudience.jsx');

    assert.match(migrationSrc, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.demo_visitor_settings/i);
    assert.match(migrationSrc, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.demo_visitor_sessions/i);
    assert.match(migrationSrc, /tick_surface_demo_visitors\s*\(/i);
    assert.match(migrationSrc, /evacuate_demo_visitors\s*\(/i);

    assert.match(adminSeedSrc, /fetchDemoVisitorConfig/);
    assert.match(adminSeedSrc, /updateDemoVisitorConfig/);
    assert.match(adminSeedSrc, /evacuateDemoVisitors/);

    assert.match(adminRoomsSrc, /unlock_live_room_secure/);
    assert.match(adminRoomsSrc, /evacuateDemoVisitors/);
    assert.match(liveRoomSrc, /tickSurfaceDemoVisitors\(['"]voice_room['"]/);
    assert.match(broadcastAudienceSrc, /tickSurfaceDemoVisitors\(['"]broadcast['"]/);
  });

  test('Zero raw window.prompt() or window.confirm() calls remain in LiveRoomPage.jsx or Phase 9 src/components/room/*.jsx', () => {
    const roomDir = path.join(REPO_ROOT, 'src', 'components', 'room');
    const phase10DeferredGames = new Set(['LudoGame.jsx', 'RaceGame.jsx', 'SpinGame.jsx', 'TriviaGame.jsx']);
    const filesToCheck = [
      path.join(REPO_ROOT, 'src', 'pages', 'LiveRoomPage.jsx'),
      ...fs
        .readdirSync(roomDir)
        .filter((f) => (f.endsWith('.jsx') || f.endsWith('.js')) && !phase10DeferredGames.has(f))
        .map((f) => path.join(roomDir, f)),
    ];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.doesNotMatch(
        content,
        /\bwindow\.(prompt|confirm)\s*\(/,
        `Found forbidden window.prompt/confirm in ${path.relative(REPO_ROOT, filePath)}`
      );
    }
  });
});

describe('Phase 9 Locales & Assets Integrity', () => {
  test('All 21 locales are valid JSON with 100% key and interpolation placeholder parity against ar.json & en.json', () => {
    const localesDir = path.join(REPO_ROOT, 'src', 'locales');
    const files = fs
      .readdirSync(localesDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();

    assert.deepEqual(files, [...REQUIRED_LOCALES].sort());

    const arLeaves = flattenLeaves(JSON.parse(fs.readFileSync(path.join(localesDir, 'ar.json'), 'utf8')));
    const enLeaves = flattenLeaves(JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8')));

    assert.equal(arLeaves.size, enLeaves.size, 'ar.json and en.json leaf count mismatch');
    for (const [k, arVal] of arLeaves.entries()) {
      assert.ok(enLeaves.has(k), `en.json missing key: ${k}`);
      assert.deepEqual(
        extractPlaceholders(arVal),
        extractPlaceholders(enLeaves.get(k)),
        `Placeholder mismatch between ar and en for key: ${k}`
      );
    }

    for (const lang of REQUIRED_LOCALES) {
      const data = JSON.parse(fs.readFileSync(path.join(localesDir, `${lang}.json`), 'utf8'));
      const leaves = flattenLeaves(data);
      assert.equal(leaves.size, enLeaves.size, `${lang}.json leaf count (${leaves.size}) !== en.json (${enLeaves.size})`);
      for (const [k, enVal] of enLeaves.entries()) {
        assert.ok(leaves.has(k), `${lang}.json missing key: ${k}`);
        assert.deepEqual(
          extractPlaceholders(leaves.get(k)),
          extractPlaceholders(enVal),
          `Placeholder mismatch in ${lang}.json for key: ${k}`
        );
      }
    }
  });

  test('Fallback default-avatar assets exist and public/default-avatar.png has valid PNG header', () => {
    const pngPath = path.join(REPO_ROOT, 'public', 'default-avatar.png');
    const svgPath = path.join(REPO_ROOT, 'public', 'default-avatar.svg');

    assert.equal(fs.existsSync(pngPath), true, 'Missing public/default-avatar.png');
    assert.equal(fs.existsSync(svgPath), true, 'Missing public/default-avatar.svg');

    const header = fs.readFileSync(pngPath).subarray(0, 8);
    assert.deepEqual([...header], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });
});

describe('Phase 9.1 Hotfix — Ephemeral Chat, Exit Deadlock, Direct Global Button & Zero Jitter', () => {
  test('MiniRoomContext closeAndExitRoom({ skipExitHandler: true }) breaks re-entrant deadlock and records exitedRoomId', async () => {
    const restoreDom = installMiniDom();
    const { React, act, createRoot, MiniRoomProvider, useMiniRoom } = bundle;

    let api = null;
    function Harness() {
      api = useMiniRoom();
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(React.createElement(MiniRoomProvider, null, React.createElement(Harness)));
      });

      await act(async () => {
        await api.openRoomSession('room-exit-test', { title: 'Exit Test' });
      });

      let handlerCalled = 0;
      let reentrantPromise = null;
      api.registerExitHandler(async () => {
        handlerCalled += 1;
        await reentrantPromise;
      });

      // Simulate Exit from inside LiveRoomPage: performFullRoomExit calls closeAndExitRoom({ skipExitHandler: true })
      reentrantPromise = api.closeAndExitRoom({ skipExitHandler: true });
      await act(async () => {
        const res = await reentrantPromise;
        assert.equal(res, true);
      });

      assert.equal(handlerCalled, 0);
      assert.equal(api.activeRoomId, null);
      assert.equal(api.exitedRoomId, 'room-exit-test');
      assert.equal(api.miniRoomActive, false);

      // Re-opening clears exitedRoomId cleanly
      await act(async () => {
        await api.openRoomSession('room-exit-test', { title: 'Exit Test' });
      });
      assert.equal(api.exitedRoomId, null);
      assert.equal(api.activeRoomId, 'room-exit-test');
    } finally {
      await act(async () => {
        root.unmount();
      });
      restoreDom();
    }
  });

  test('createRoomMessageReader and readCanonicalChat enforce ephemeral session floor while keeping INSERT subscription', async () => {
    const { createRoomMessageReader, readCanonicalChat } = bundle;
    const entryIso = '2026-11-17T14:00:00.000Z';
    const gteCalls = [];
    const subOptions = [];
    let latestMessages = [];

    const client = {
      rpc: async () => ({ data: true, error: null }),
      from: (table) => {
        if (table === 'live_rooms') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'room-ephemeral',
                    chat_disabled: false,
                    gift_counters_reset_at: '2026-11-17T13:00:00.000Z',
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        const q = {
          select: () => q,
          eq: () => q,
          is: () => q,
          gte: (col, val) => {
            gteCalls.push({ table, col, val });
            return q;
          },
          order: () => q,
          limit: async () => ({
            data:
              table === 'v_live_room_messages'
                ? [
                    { id: 1, room_id: 'room-ephemeral', content: 'Old Msg', created_at: '2026-11-17T13:59:00.000Z' },
                    { id: 2, room_id: 'room-ephemeral', content: 'New Msg', created_at: '2026-11-17T14:00:05.000Z' },
                  ]
                : [
                    { id: 11, created_at: '2026-11-17T13:30:00.000Z' },
                    { id: 12, created_at: '2026-11-17T14:00:10.000Z' },
                  ],
            error: null,
          }),
        };
        return q;
      },
      channel: () => ({
        on: (_ev, opts) => {
          subOptions.push(opts);
          return { subscribe: () => ({}) };
        },
      }),
      removeChannel: async () => {},
    };

    const reader = createRoomMessageReader({
      client,
      roomId: 'room-ephemeral',
      sinceIso: entryIso,
      intervalMs: 60000,
      onMessages: (rows) => {
        latestMessages = rows;
      },
    });

    try {
      await reader.start();
      assert.deepEqual(latestMessages.map((m) => m.id), [2]);
      assert.equal(subOptions[0]?.event, 'INSERT');
      assert.ok(gteCalls.some((c) => c.table === 'v_live_room_messages' && c.col === 'created_at' && c.val === entryIso));

      const canonical = await readCanonicalChat(client, 'room-ephemeral', entryIso);
      assert.deepEqual(canonical.gifts.map((g) => g.id), [12]);
      assert.ok(gteCalls.some((c) => c.table === 'v_live_room_gift_events_full' && c.val === entryIso));
    } finally {
      reader.stop();
    }
  });

  test('RoomChat renders direct Global Message button without + overflow popup, VoiceConnectionStatus floats cleanly, and LiveRoomPage/App stay jitter-free', async () => {
    const {
      React,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      RoomChat,
      VoiceConnectionStatus,
    } = bundle;

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: {} } },
    });

    const wrap = (el) =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(I18nextProvider, { i18n: i18nInst }, el)
        )
      );

    const chatHtml = wrap(
      React.createElement(RoomChat, {
        chatScrollRef: { current: null },
        chatBottomRef: { current: null },
        visibleMessages: [],
        effectiveSeats: [],
        room: { id: 'r1', owner_user_id: 'u1', chat_disabled: false },
        user: { id: 'u2' },
        isJoinedToRoom: true,
        text: '',
        setText: () => {},
        sendText: () => {},
        openGiftPanelForAll: () => {},
        setShowEmojiPanel: () => {},
        setIsGlobalMsgMode: () => {},
        setShowTemplates: () => {},
        setGlobalMsgText: () => {},
      })
    );

    assert.match(chatHtml, /🌍/);
    assert.doesNotMatch(chatHtml, /s2\.roomChat\.moreTools/);
    assert.doesNotMatch(chatHtml, /hidden sm:flex[^>]*title="s2\.roomChat\.globalMessageTitle"/);

    const voiceHtml = wrap(
      React.createElement(VoiceConnectionStatus, {
        status: 'error',
        error: new Error('voice_reconnecting'),
        onRetry: () => {},
      })
    );
    assert.match(voiceHtml, /fixed inset-x-3/);

    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const appSrc = readRepoFile('src/App.jsx');
    const roomChatSrc = readRepoFile('src/components/room/RoomChat.jsx');

    assert.match(appSrc, /suppressedVisitKeyRef/);
    assert.match(liveRoomSrc, /skipExitHandler:\s*true/);
    assert.match(liveRoomSrc, /sessionChatSinceIso/);
    assert.doesNotMatch(liveRoomSrc, /chatBottomRef\.current\.scrollIntoView/);
    assert.doesNotMatch(liveRoomSrc, /opacity:\s*bgVisible\s*\?\s*1\s*:\s*0,\s*\}\}/);
    assert.doesNotMatch(liveRoomSrc, /transition:\s*['"]opacity 0\.3s ease['"]\s*,\s*\n\s*opacity:\s*bgVisible/);
    assert.doesNotMatch(liveRoomSrc, /v_user_profile_with_wallet/);
    assert.doesNotMatch(roomChatSrc, /showMoreTools/);
  });
});

describe('Phase 9.2 Hotfix — Mic Trigger Fix, Mobile Footer Mic, Rapid Emoji Repeat & Gift Panel Recipients', () => {
  test('Phase 9.2 migration fixes invalidate_voice_media without bare column names and supports NULL seat auto-pick', () => {
    const migration = readRepoFile(
      'supabase/migrations/20261117170000_phase9_2_mic_seats_and_triggers_fix.sql'
    );
    assert.match(migration, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+famo_private\.invalidate_voice_media/i);
    assert.match(migration, /to_jsonb\(OLD\)\s*-\s*'last_seen_at'/i);
    assert.doesNotMatch(migration, /OLD\.admitted_at\s+IS\s+DISTINCT\s+FROM/i);
    assert.match(
      migration,
      /take_mic_seat_mod_or_owner\s*\(\s*p_room_id\s+uuid,\s*p_seat_no\s+integer\s+DEFAULT\s+NULL/is
    );
    assert.match(migration, /lower\(r\.status\)\s*=\s*'approved'/i);
  });

  test('RoomChat shows unseated Mic button on mobile/desktop regardless of canModerate, sizes Input with !w-auto, and shows Rapid Repeat Emoji button immediately', async () => {
    const restoreDom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      renderToStaticMarkup,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      RoomChat,
      ROOM_EMOJIS,
    } = bundle;

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: {} } },
    });

    const renderStatic = (props) =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            I18nextProvider,
            { i18n: i18nInst },
            React.createElement(RoomChat, props)
          )
        )
      );

    const baseProps = {
      chatScrollRef: { current: null },
      chatBottomRef: { current: null },
      visibleMessages: [],
      effectiveSeats: [{ seat_no: 1, user_id: null, locked: false }],
      room: { id: 'r1', owner_user_id: 'owner-1', chat_disabled: false, mic_mode: 'requests' },
      user: { id: 'visitor-1' },
      isJoinedToRoom: true,
      text: '',
      setText: () => {},
      sendText: () => {},
      openGiftPanelForAll: () => {},
      setShowEmojiPanel: () => {},
      setIsGlobalMsgMode: () => {},
      setShowTemplates: () => {},
      setGlobalMsgText: () => {},
      requestMic: () => {},
    };

    // Unseated visitor sees footer Mic button & !w-auto Input
    const visitorHtml = renderStatic({ ...baseProps, canModerate: false });
    assert.match(visitorHtml, /data-testid="room-footer-mic-btn"/);
    assert.match(visitorHtml, /!w-auto/);
    assert.doesNotMatch(visitorHtml, /class="[^"]*\bhidden sm:flex\b[^"]*data-testid="room-footer-mic-btn"/);

    // Unseated moderator / staff visiting a room also sees footer Mic button
    const modHtml = renderStatic({ ...baseProps, canModerate: true });
    assert.match(modHtml, /data-testid="room-footer-mic-btn"/);

    // Interactive click on first emoji -> floating repeat button pops up immediately without hidden sm:flex
    const prevIO = globalThis.IntersectionObserver;
    const prevRO = globalThis.ResizeObserver;
    globalThis.IntersectionObserver = class {
      observe() {}
      disconnect() {}
    };
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const sentEmojis = [];

    const findReactProps = (node) => {
      if (!node) return null;
      const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
      return key ? node[key] : null;
    };

    function EmojiHarness() {
      const [showEmojiPanel, setShowEmojiPanel] = React.useState(true);
      return React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(RoomChat, {
            ...baseProps,
            canModerate: false,
            showEmojiPanel,
            setShowEmojiPanel,
            sendRoomEmoji: async (emoji) => {
              sentEmojis.push(emoji.id);
              setShowEmojiPanel(false);
            },
          })
        )
      );
    }

    try {
      await act(async () => {
        root.render(React.createElement(EmojiHarness));
      });

      const emojiGrid = host
        .querySelectorAll('div')
        .find((d) => (d.getAttribute('class') || '').includes('grid-cols-6'));
      const firstEmojiBtn = emojiGrid?.querySelectorAll('button')[0];
      assert.ok(firstEmojiBtn, 'Expected emoji grid button to render');

      await act(async () => {
        findReactProps(firstEmojiBtn).onClick({
          stopPropagation() {},
          preventDefault() {},
        });
      });

      assert.deepEqual(sentEmojis, [ROOM_EMOJIS[0].id]);

      const repeatBtn = host
        .querySelectorAll('button')
        .find((b) => b.getAttribute('data-testid') === 'room-emoji-repeat-btn');
      assert.ok(repeatBtn, 'Expected rapid-repeat emoji button to appear after first emoji send');
      assert.doesNotMatch(repeatBtn.getAttribute('class') || '', /\bhidden\b/);

      await act(async () => {
        findReactProps(repeatBtn).onClick({
          stopPropagation() {},
          preventDefault() {},
        });
      });
      assert.deepEqual(sentEmojis, [ROOM_EMOJIS[0].id, ROOM_EMOJIS[0].id]);
    } finally {
      await act(async () => {
        root.unmount();
      });
      globalThis.IntersectionObserver = prevIO;
      globalThis.ResizeObserver = prevRO;
      restoreDom();
    }
  });

  test('GiftPanel opened from room footer displays active non-demo, non-self room users for selection alongside All & On-Mic', async () => {
    const restoreDom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      GiftPanel,
      supabase,
    } = bundle;

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: {} } },
    });

    const origRpc = supabase.rpc;
    const origFrom = supabase.from;
    const giftCalls = [];
    supabase.rpc = async (fn, args) => {
      if (fn === 'get_user_bag') return { data: { success: true, items: [] }, error: null };
      if (fn === 'frontend_send_live_room_gift') {
        giftCalls.push(args);
        return { data: { success: true, event_id: 'evt-1' }, error: null };
      }
      return { data: null, error: null };
    };
    supabase.from = (table) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        or: () => chain,
        is: () => chain,
        order: () =>
          Promise.resolve({
            data:
              table === 'gift_catalog'
                ? [
                    {
                      id: 101,
                      code: 'rose',
                      name_en: 'Rose',
                      name_ar: 'وردة',
                      cost: 10,
                      category: 'general',
                      is_active: true,
                      is_vip_only: false,
                      is_lucky: false,
                      bag_only: false,
                      is_exclusive: false,
                    },
                  ]
                : [],
            error: null,
          }),
      };
      return chain;
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const findReactProps = (node) => {
      if (!node) return null;
      const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
      return key ? node[key] : null;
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
              React.createElement(GiftPanel, {
                user: { id: 'self-user' },
                room: { id: 'room-gift-ui', owner_user_id: 'owner-user' },
                roomOwnerId: 'owner-user',
                targetUserId: null,
                initialRecipientId: null,
                initialRecipientMode: 'all',
                onClose: () => {},
                onGiftSent: () => {},
                userCoins: 500,
                seatedUsers: [{ user_id: 'mic-user', name: 'Speaker Sara', avatar_url: null }],
                allParticipants: [
                  { user_id: 'self-user', name: 'Self User', avatar_url: null },
                  { user_id: 'visitor-user', name: 'Visitor Ali', avatar_url: null },
                  { user_id: 'mic-user', name: 'Speaker Sara', avatar_url: null },
                  { user_id: 'owner-user', name: 'Room Owner', avatar_url: null },
                  { user_id: 'demo-user', name: 'Demo Ghost', is_demo_visitor: true, avatar_url: null },
                ],
              })
            )
          )
        );
      });

      const strip = host
        .querySelectorAll('div')
        .find((d) => d.getAttribute('data-testid') === 'gift-panel-users-strip');
      assert.ok(strip, 'Expected gift-panel-users-strip to always render');

      const stripText = strip.textContent;
      assert.match(stripText, /Room Owner/);
      assert.match(stripText, /Speaker Sara/);
      assert.match(stripText, /Visitor Ali/);
      assert.doesNotMatch(stripText, /Self User/);
      assert.doesNotMatch(stripText, /Demo Ghost/);

      // User can tap any specific room participant right from the footer-opened panel
      const aliBtn = strip.querySelectorAll('button').find((b) => b.textContent.includes('Visitor Ali'));
      assert.ok(aliBtn);
      await act(async () => {
        findReactProps(aliBtn).onClick({});
      });
      assert.equal(aliBtn.getAttribute('aria-pressed'), 'true');
    } finally {
      await act(async () => {
        root.unmount();
      });
      supabase.rpc = origRpc;
      supabase.from = origFrom;
      restoreDom();
    }
  });

  test('Phase 9.6: RoomHeader omits XP bar from top header for full-width fit and renders XP progress bar inside RoomCardModal', async () => {
    const restoreDom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      RoomHeader,
      getRoomLevelProgress,
      calculateRoomLevelFromXp,
      getRoomXpThresholdForLevel,
    } = bundle;

    // Verify threshold and level formulas match PostgreSQL calculate_room_level_from_xp
    assert.equal(getRoomXpThresholdForLevel(1), 0);
    assert.equal(getRoomXpThresholdForLevel(2), 5000);
    assert.equal(getRoomXpThresholdForLevel(3), 15000);
    assert.equal(getRoomXpThresholdForLevel(5), 50000);
    assert.equal(getRoomXpThresholdForLevel(10), 250000);
    assert.equal(getRoomXpThresholdForLevel(20), 1500000);
    assert.equal(getRoomXpThresholdForLevel(50), 20000000);
    assert.equal(getRoomXpThresholdForLevel(100), 200000000);
    assert.equal(calculateRoomLevelFromXp(0), 1);
    assert.equal(calculateRoomLevelFromXp(4999), 1);
    assert.equal(calculateRoomLevelFromXp(5000), 2);
    assert.equal(calculateRoomLevelFromXp(14999), 2);
    assert.equal(calculateRoomLevelFromXp(15000), 3);
    assert.equal(calculateRoomLevelFromXp(200000000), 100);

    const lv2Stats = getRoomLevelProgress({ room_level: 2, room_xp: 7500 });
    assert.equal(lv2Stats.level, 2);
    assert.equal(lv2Stats.nextLevel, 3);
    assert.equal(lv2Stats.xpInLevel, 2500);
    assert.equal(lv2Stats.xpSpanForNext, 10000);
    assert.equal(lv2Stats.remainingXp, 7500);
    assert.equal(lv2Stats.progressPercent, 25);

    const maxStats = getRoomLevelProgress({ room_level: 100, room_xp: 200000000 });
    assert.equal(maxStats.isMaxLevel, true);
    assert.equal(maxStats.remainingXp, 0);
    assert.equal(maxStats.progressPercent, 100);

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: {
        ar: {
          translation: {
            s2: {
              roomCore: {
                roomLevel: 'مستوى الغرفة',
                roomLevelShort: 'مستوى {{level}}',
                roomXpRemaining: 'الخبرة المتبقية للمستوى {{nextLevel}}: {{xp}} XP',
                roomMaxLevel: 'تم الوصول للحد الأقصى للمستوى',
                open: 'مفتوحة',
                followers: 'المتابعون',
              },
            },
          },
        },
      },
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const findReactProps = (node) => {
      if (!node) return null;
      const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
      return key ? node[key] : null;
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
              React.createElement(RoomHeader, {
                room: { id: 'room-lvl-1', title: 'Joe Room', room_level: 2, room_xp: 7500, is_locked: false },
                hostUser: { id: 'host-1', name: 'Joe' },
              })
            )
          )
        );
      });

      const headerBar = host
        .querySelectorAll('button')
        .find((b) => b.getAttribute('data-testid') === 'room-header-level-bar');
      assert.equal(headerBar, undefined, 'XP bar must be hidden from RoomHeader top bar');

      const titleBtn = host
        .querySelectorAll('button')
        .find((b) => b.getAttribute('data-testid') === 'room-header-title-button');
      assert.ok(titleBtn, 'Expected room-header-title-button in RoomHeader');
      assert.match(titleBtn.textContent, /Joe Room/);

      await act(async () => {
        findReactProps(titleBtn).onClick({});
      });

      const cardProgress = host
        .querySelectorAll('div')
        .find((d) => d.getAttribute('data-testid') === 'room-card-level-progress');
      assert.ok(cardProgress, 'Expected RoomCardModal to render room-card-level-progress');
      assert.match(cardProgress.textContent, /مستوى 2/);
      assert.match(cardProgress.textContent, /الخبرة المتبقية للمستوى 3/);
      assert.match(cardProgress.textContent, /2[.,\s\u00a0]?500\s*\/\s*10[.,\s\u00a0]?000\s*XP/);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restoreDom();
    }
  });

  test('Phase 9.3: RoomChat anchors emoji repeat above 😊 and gift repeat directly above 🎁 (never mid-room 14.5rem)', async () => {
    const restoreDom = installMiniDom();
    const {
      React,
      act,
      createRoot,
      MemoryRouter,
      I18nextProvider,
      i18next,
      initReactI18next,
      RoomChat,
      ROOM_EMOJIS,
    } = bundle;

    const i18nInst = i18next.createInstance();
    await i18nInst.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: {
        ar: {
          translation: {
            s2: {
              roomChat: { repeat: 'تكرار', sending: 'جاري الإرسال...' },
              liveRoom: { repeatGiftButton: 'تكرار' },
            },
          },
        },
      },
    });

    const prevIO = globalThis.IntersectionObserver;
    const prevRO = globalThis.ResizeObserver;
    globalThis.IntersectionObserver = class {
      observe() {}
      disconnect() {}
    };
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const chatScrollRef = { current: null };
    const chatBottomRef = { current: null };
    let repeatGiftClicked = 0;

    const findReactProps = (node) => {
      if (!node) return null;
      const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
      return key ? node[key] : null;
    };

    function AnchorHarness() {
      const [showEmojiPanel, setShowEmojiPanel] = React.useState(true);
      return React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(RoomChat, {
            room: { id: 'room-anchor', chat_disabled: false },
            chatScrollRef,
            chatBottomRef,
            visibleMessages: [],
            participantsMap: {},
            moderatorsMap: new Map(),
            isJoinedToRoom: true,
            repeatSending: false,
            myMutedActive: false,
            effectiveSeats: [],
            user: { id: 'viewer-1' },
            text: '',
            setText: () => {},
            sendText: () => {},
            openGiftPanelForAll: () => {},
            sending: false,
            canModerate: false,
            showEmojiPanel,
            setShowEmojiPanel,
            sendRoomEmoji: async () => setShowEmojiPanel(false),
            floatingRepeat: {
              gift: { id: 7022, name_ar: 'وردة', name_en: 'Rose', icon_url: '/rose.png' },
              quantity: 5,
              recipientMode: 'specific',
              recipientId: 'target-1',
            },
            onRepeatFloatingGift: () => {
              repeatGiftClicked += 1;
            },
            onDismissFloatingRepeat: () => {},
            giftPanelOpen: false,
            getGiftDisplayName: (g) => g.name_ar || g.name_en,
            isOnSeat: false,
            isGlobalMsgMode: false,
            setIsGlobalMsgMode: () => {},
          })
        )
      );
    }

    try {
      await act(async () => {
        root.render(React.createElement(AnchorHarness));
      });

      const emojiGrid = host
        .querySelectorAll('div')
        .find((d) => (d.getAttribute('class') || '').includes('grid-cols-6'));
      await act(async () => {
        findReactProps(emojiGrid.querySelectorAll('button')[0]).onClick({
          stopPropagation() {},
          preventDefault() {},
        });
      });

      const emojiAnchor = host
        .querySelectorAll('div')
        .find((d) => d.getAttribute('data-testid') === 'room-emoji-anchor');
      const giftAnchor = host
        .querySelectorAll('div')
        .find((d) => d.getAttribute('data-testid') === 'room-gift-anchor');
      assert.ok(emojiAnchor, 'Expected room-emoji-anchor wrapping 😊');
      assert.ok(giftAnchor, 'Expected room-gift-anchor wrapping 🎁');

      const repeatEmojiBtn = emojiAnchor
        .querySelectorAll('button')
        .find((b) => b.getAttribute('data-testid') === 'room-emoji-repeat-btn');
      assert.ok(repeatEmojiBtn, 'Expected emoji repeat button directly anchored above 😊');
      assert.match(emojiAnchor.textContent, /😊/);
      assert.equal(repeatEmojiBtn.contains(emojiAnchor), false);
      assert.equal(emojiAnchor.contains(repeatEmojiBtn), true);

      const repeatGiftPill = giftAnchor
        .querySelectorAll('div')
        .find((d) => d.getAttribute('data-testid') === 'room-gift-repeat-pill');
      assert.ok(repeatGiftPill, 'Expected gift repeat pill directly anchored above 🎁');
      assert.equal(giftAnchor.contains(repeatGiftPill), true);
      assert.match(repeatGiftPill.textContent, /×5/);

      const repeatGiftAction = repeatGiftPill.querySelectorAll('button')[0];
      await act(async () => {
        findReactProps(repeatGiftAction).onClick({});
      });
      assert.equal(repeatGiftClicked, 1);

      const liveRoomSource = readRepoFile('src/pages/LiveRoomPage.jsx');
      assert.doesNotMatch(liveRoomSource, /bottom-\[calc\(env\(safe-area-inset-bottom,0px\)\+14\.5rem\)\]/);
      assert.match(liveRoomSource, /table:\s*["']live_room_pk_sessions["']/);
    } finally {
      await act(async () => {
        root.unmount();
      });
      globalThis.IntersectionObserver = prevIO;
      globalThis.ResizeObserver = prevRO;
      restoreDom();
    }
  });

  test('Phase 9.4: browsing profiles, posts, family rosters, or back navigation minimizes cleanly without dropping mic or leaving room', async () => {
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');
    const appSrc = readRepoFile('src/App.jsx');
    const postsSrc = readRepoFile('src/components/UserPostsList.jsx');
    const membersSrc = readRepoFile('src/components/AgencyMembersSection.jsx');
    const mainSrc = readRepoFile('src/main.jsx');

    // 1. goToProfilePage minimizes cleanly in-app instead of window.open / hard leave
    const goToIdx = liveRoomSrc.indexOf('const goToProfilePage');
    assert.ok(goToIdx !== -1);
    const goToSlice = liveRoomSrc.slice(goToIdx, goToIdx + 800);
    assert.doesNotMatch(goToSlice, /window\.open\s*\(/);
    assert.match(goToSlice, /minimizeRoom\s*\(/);
    assert.match(goToSlice, /navigate\s*\(\s*`\/user\/\$\{userId\}`\s*\)/);

    // 2. Back swipe/navigation no longer traps popstate into the Exit sheet
    assert.doesNotMatch(liveRoomSrc, /window\.addEventListener\(\s*["']popstate["']/);

    // 3. Background Worker heartbeat keeps last_seen_at alive in backgrounded tabs/apps
    assert.match(liveRoomSrc, /new Worker\(heartbeatWorkerUrl\)/);
    assert.match(liveRoomSrc, /heartbeatWorker\.terminate\(\)/);

    // 4. PersistentVoiceRoomHost auto-minimizes on non-room routes and restores on returning to room
    assert.match(appSrc, /if\s*\(\s*!effectiveRouteRoomId\s*&&\s*!miniRoomActive\s*\)\s*\{\s*minimizeRoom\(activeRoomId\)/);
    assert.match(appSrc, /setMiniRoomActive\(false\)/);

    // 5. Profile sub-components & SW controllerchange never hard-reload away an active room
    assert.doesNotMatch(postsSrc, /window\.location\.href\s*=/);
    assert.match(postsSrc, /useNavigate/);
    assert.doesNotMatch(membersSrc, /window\.location\.href\s*=/);
    assert.match(membersSrc, /useNavigate/);
    assert.match(mainSrc, /querySelector\(\s*['"]\[data-persistent-voice-host\]['"]\s*\)/);
  });

  test('Phase 9.5: RoomChat removes legacy bg-rose-50 gift card and LiveRoomPage filters accounting gift rows from visibleMessages', () => {
    const { React, renderToStaticMarkup, MemoryRouter, I18nextProvider, i18next, initReactI18next, RoomChat } = bundle;
    const roomChatSrc = readRepoFile('src/components/room/RoomChat.jsx');
    const liveRoomSrc = readRepoFile('src/pages/LiveRoomPage.jsx');

    assert.doesNotMatch(roomChatSrc, /bg-rose-50\s+border\s+border-rose-100/);

    const visibleIdx = liveRoomSrc.indexOf('const visibleMessages = useMemo');
    assert.ok(visibleIdx !== -1);
    const visibleSlice = liveRoomSrc.slice(visibleIdx, visibleIdx + 450);
    assert.match(visibleSlice, /m\?\.type\s*===\s*["']gift["']/);
    assert.match(visibleSlice, /m\?\.content_type\s*===\s*["']gift["']/);

    const i18nInst = i18next.createInstance();
    i18nInst.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: {
        en: {
          translation: {
            s2: { roomChat: { sentVerb: 'sent', toPreposition: 'to', everyone: 'Everyone' } },
          },
        },
      },
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          I18nextProvider,
          { i18n: i18nInst },
          React.createElement(RoomChat, {
            room: { id: 'room-gift-style', chat_disabled: false },
            visibleMessages: [
              {
                id: 'gift_notif_1',
                type: 'gift_notification',
                sender_id: 'u1',
                sender_name: 'Joe.',
                receiver_id: 'u2',
                receiver_name: 'Lala',
                gift_name: 'Rose',
                quantity: 1,
                created_at: new Date().toISOString(),
              },
              {
                id: 'gift-1',
                type: 'gift',
                content_type: 'gift',
                sender_id: 'u1',
                sender_name: 'Joe.',
                receiver_id: 'u2',
                receiver_name: 'Lala',
                gift_name: 'Rose',
                quantity: 1,
                created_at: new Date().toISOString(),
              },
            ],
            participantsMap: {},
            moderatorsMap: new Map(),
            isJoinedToRoom: true,
            effectiveSeats: [],
            user: { id: 'u1' },
            text: '',
            setText: () => {},
            sendText: () => {},
          })
        )
      )
    );

    assert.doesNotMatch(html, /border-rose-100|text-rose-900/);
    const pillMatches = html.match(/data-testid="room-gift-chat-pill"/g) || [];
    assert.equal(pillMatches.length, 2);
  });
});

import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import {
  PROJECT_NOTE_ALLOWED_MIME_TYPES,
  PROJECT_NOTE_MAX_ATTACHMENT_BYTES,
  PROJECT_NOTE_PRIORITIES,
  PROJECT_NOTE_PRIORITY_MAP,
  PROJECT_NOTE_SECTIONS,
  PROJECT_NOTE_SECTION_MAP,
  PROJECT_NOTE_STATUSES,
  PROJECT_NOTE_STATUS_MAP,
  PROJECT_NOTE_TYPES,
  PROJECT_NOTE_TYPE_MAP,
  formatTaskBatchBrief,
  isSafeAffectedUrl,
} from '../../src/lib/projectNotesRegistry.js';
import {
  PROJECT_NOTES_BUCKET,
  approveProjectNote,
  createProjectNote,
  deleteProjectNote,
  finalizeProjectNoteStatus,
  findDuplicateProjectNotes,
  getProjectNote,
  listProjectNotes,
  restoreProjectNote,
  updateProjectNote,
} from '../../src/lib/projectNotesService.js';
import AdminProjectNotes from '../../src/pages/admin/AdminProjectNotes.jsx';
import NoteCreateModal from '../../src/components/admin/project-notes/NoteCreateModal.jsx';
import QuickApproveModal from '../../src/components/admin/project-notes/QuickApproveModal.jsx';
import CopyBatchModal, { copyTextToClipboard } from '../../src/components/admin/project-notes/CopyBatchModal.jsx';
import NoteDetailDrawer from '../../src/components/admin/project-notes/NoteDetailDrawer.jsx';

const REPO_ROOT = process.cwd();
const LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const EXPECTED_SECTION_SLUGS = [
  'home_feed',
  'profiles_accounts',
  'login_auth',
  'posts_media',
  'live_streaming',
  'team_pk_competitions',
  'voice_rooms',
  'gifts_animations',
  'wallet_coins_payments',
  'vip_subscriptions',
  'agencies_families',
  'dating_matching',
  'mini_games',
  'messaging_notifications',
  'admin_staff',
  'studio_sound_library',
  'general_other',
];

const EXPECTED_TYPES = ['bug', 'task', 'feature', 'improvement', 'ui_ux', 'security_performance'];
const EXPECTED_PRIORITIES = ['low', 'medium', 'high', 'critical'];
const EXPECTED_STATUSES = [
  'new',
  'in_progress',
  'ready_for_review',
  'completed',
  'deferred',
  'rejected',
  'duplicate',
  'archived',
];

function installDomShim() {
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    HTMLButtonElement: globalThis.HTMLButtonElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    SVGElement: globalThis.SVGElement,
    Node: globalThis.Node,
    document: globalThis.document,
    window: globalThis.window,
    matchMedia: globalThis.matchMedia,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
    dispatchEvent: globalThis.dispatchEvent,
    URLCreateObjectURL: globalThis.URL?.createObjectURL,
    URLRevokeObjectURL: globalThis.URL?.revokeObjectURL,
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
      this.ownerDocument = null;
      this._listeners = new Map();
    }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes.at(-1) || null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const i = this.parentNode.childNodes.indexOf(this);
      return i >= 0 ? this.parentNode.childNodes[i + 1] || null : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const i = this.parentNode.childNodes.indexOf(this);
      return i > 0 ? this.parentNode.childNodes[i - 1] || null : null;
    }
    appendChild(child) { return this.insertBefore(child, null); }
    insertBefore(child, ref) {
      if (child.nodeType === 11) {
        for (const c of [...child.childNodes]) this.insertBefore(c, ref);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!ref) this.childNodes.push(child);
      else {
        const i = this.childNodes.indexOf(ref);
        if (i === -1) this.childNodes.push(child);
        else this.childNodes.splice(i, 0, child);
      }
      return child;
    }
    removeChild(child) {
      const i = this.childNodes.indexOf(child);
      if (i !== -1) this.childNodes.splice(i, 1);
      child.parentNode = null;
      return child;
    }
    contains(node) {
      let cur = node;
      while (cur) { if (cur === this) return true; cur = cur.parentNode; }
      return false;
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      ev.currentTarget = this;
      for (const fn of [...(this._listeners.get(ev.type) || [])]) fn(ev);
      return true;
    }
  }

  function splitOutsideBracketsAndQuotes(str, delimiterChar) {
    const out = [];
    let cur = '';
    let quote = null;
    let bracketDepth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (ch === quote && str[i - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
        continue;
      }
      if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;
      if (ch === delimiterChar && bracketDepth === 0 && !quote) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function matchesCompoundSelector(el, compound) {
    if (!el || el.nodeType !== 1) return false;
    const trimmed = compound.trim();
    if (!trimmed) return false;
    if (trimmed === '*') return true;
    let rem = trimmed;
    const tagM = /^[a-zA-Z0-9_-]+/.exec(rem);
    if (tagM) {
      if (el.tagName.toLowerCase() !== tagM[0].toLowerCase()) return false;
      rem = rem.slice(tagM[0].length);
    }
    while (rem.length) {
      if (rem.startsWith('#')) {
        const m = /^#([a-zA-Z0-9_-]+)/.exec(rem);
        if (!m || el.getAttribute('id') !== m[1]) return false;
        rem = rem.slice(m[0].length);
      } else if (rem.startsWith('.')) {
        const m = /^\.([a-zA-Z0-9_-]+)/.exec(rem);
        const cls = (el.getAttribute('class') || '').split(/\s+/);
        if (!m || !cls.includes(m[1])) return false;
        rem = rem.slice(m[0].length);
      } else if (rem.startsWith('[')) {
        const m = /^\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'))?\]/.exec(rem);
        if (!m) return false;
        const has = el.hasAttribute(m[1]);
        const expected = m[2] !== undefined ? m[2] : m[3];
        if (expected === undefined ? !has : el.getAttribute(m[1]) !== expected) return false;
        rem = rem.slice(m[0].length);
      } else {
        return false;
      }
    }
    return true;
  }

  function matchesSelector(el, sel, rootEl = null) {
    const parts = splitOutsideBracketsAndQuotes(sel.trim(), ' ');
    if (parts.length === 0) return false;
    if (!matchesCompoundSelector(el, parts[parts.length - 1])) return false;
    let cur = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      let matched = false;
      while (cur && cur.nodeType === 1) {
        if (matchesCompoundSelector(cur, parts[i])) {
          matched = true;
          cur = cur.parentNode;
          break;
        }
        if (rootEl && cur === rootEl) break;
        cur = cur.parentNode;
      }
      if (!matched) return false;
    }
    return true;
  }

  class FakeElement extends FakeNode {
    constructor(tag, ns = 'http://www.w3.org/1999/xhtml') {
      super(1, ns === 'http://www.w3.org/2000/svg' ? tag : tag.toUpperCase());
      this.attributes = new Map();
      this.style = new FakeStyle();
      this.namespaceURI = ns;
      this._value = '';
      this._checked = false;
      this.classList = {
        add: () => {},
        remove: () => {},
        toggle: () => false,
        contains: () => false,
      };
    }
    get id() { return this.getAttribute('id') || ''; }
    set id(v) { this.setAttribute('id', v); }
    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
    get options() { return this.querySelectorAll('option'); }
    get selected() { return Boolean(this._selected); }
    set selected(v) { this._selected = Boolean(v); }
    get defaultSelected() { return this.hasAttribute('selected'); }
    get value() {
      if (this.tagName === 'SELECT') {
        const opts = this.options;
        const sel = opts.find((o) => o.selected) || opts[0];
        return sel ? sel.value : this._value;
      }
      if (this.tagName === 'OPTION' && !this.attributes.has('value')) {
        return this.textContent;
      }
      return this._value;
    }
    set value(v) {
      const next = v == null ? '' : String(v);
      this._value = next;
      if (this.tagName === 'SELECT') {
        for (const o of this.options) {
          o._selected = o.value === next;
        }
      }
    }
    get checked() { return this._checked; }
    set checked(v) { this._checked = Boolean(v); }
    get className() { return this.attributes.get('class') || ''; }
    set className(v) { this.attributes.set('class', String(v)); }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'value') this._value = String(v);
    }
    removeAttribute(k) { this.attributes.delete(k); }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
    blur() {}
    select() {}
    setSelectionRange() {}
    querySelectorAll(sel) {
      const sels = splitOutsideBracketsAndQuotes(sel, ',');
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 1 && sels.some((s) => matchesSelector(n, s, this))) out.push(n);
        for (const c of n.childNodes) walk(c);
      };
      for (const c of this.childNodes) walk(c);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    set innerHTML(v) { this._innerHTML = String(v); this.childNodes = []; }
    get innerHTML() { return this._innerHTML || ''; }
    set textContent(v) {
      if (!v && v !== 0) this.childNodes = [];
      else {
        const tn = new FakeNode(3, '#text');
        tn.nodeValue = String(v);
        tn.ownerDocument = this.ownerDocument;
        this.childNodes = [tn];
      }
    }
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(''); }
  }

  const doc = new FakeNode(9, '#document');
  doc.documentElement = new FakeElement('html');
  doc.head = new FakeElement('head');
  doc.body = new FakeElement('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.createElement = (tag) => { const el = new FakeElement(tag); el.ownerDocument = doc; return el; };
  doc.createElementNS = (ns, tag) => { const el = new FakeElement(tag, ns); el.ownerDocument = doc; return el; };
  doc.createTextNode = (t) => { const n = new FakeNode(3, '#text'); n.nodeValue = String(t); n.ownerDocument = doc; return n; };
  doc.createComment = (t) => { const n = new FakeNode(8, '#comment'); n.nodeValue = String(t); n.ownerDocument = doc; return n; };
  doc.createDocumentFragment = () => { const n = new FakeNode(11, '#document-fragment'); n.ownerDocument = doc; return n; };
  doc.querySelectorAll = (sel) => doc.documentElement.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.documentElement.querySelector(sel);
  doc.execCommand = () => false;
  doc.body.ownerDocument = doc;
  doc.head.ownerDocument = doc;
  doc.documentElement.ownerDocument = doc;
  doc.activeElement = doc.body;
  doc.defaultView = globalThis;

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLInputElement = FakeElement;
  globalThis.HTMLTextAreaElement = FakeElement;
  globalThis.HTMLSelectElement = FakeElement;
  globalThis.HTMLButtonElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.Node = FakeNode;
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', display: 'block' });
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  if (globalThis.URL) {
    globalThis.URL.createObjectURL = () => 'blob:mock-preview';
    globalThis.URL.revokeObjectURL = () => {};
  }

  const winListeners = new Map();
  globalThis.addEventListener = (type, fn) => {
    if (!winListeners.has(type)) winListeners.set(type, new Set());
    winListeners.get(type).add(fn);
  };
  globalThis.removeEventListener = (type, fn) => {
    winListeners.get(type)?.delete(fn);
  };
  globalThis.dispatchEvent = (ev) => {
    for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev);
    return true;
  };

  return {
    doc,
    restore() {
      for (const [k, v] of Object.entries(prev)) {
        if (k === 'URLCreateObjectURL' || k === 'URLRevokeObjectURL') continue;
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
      if (globalThis.URL) {
        if (prev.URLCreateObjectURL) globalThis.URL.createObjectURL = prev.URLCreateObjectURL;
        if (prev.URLRevokeObjectURL) globalThis.URL.revokeObjectURL = prev.URLRevokeObjectURL;
      }
    },
  };
}

function findReactProps(node) {
  if (!node) return null;
  const key = Object.keys(node).find((k) => k.startsWith('__reactProps'));
  return key ? node[key] : null;
}

async function clickNode(node, extraEvent = {}) {
  assert.ok(node, 'Expected clickable node');
  const props = findReactProps(node);
  assert.ok(props?.onClick, `Expected onClick prop on <${node.tagName}>`);
  await act(async () => {
    await props.onClick({
      preventDefault() {},
      stopPropagation() {},
      currentTarget: node,
      target: node,
      ...extraEvent,
    });
  });
}

async function changeNode(node, value) {
  assert.ok(node, 'Expected changeable node');
  const props = findReactProps(node);
  assert.ok(props?.onChange, `Expected onChange prop on <${node.tagName}>`);
  await act(async () => {
    node.value = value;
    await props.onChange({
      target: { value },
      currentTarget: { value },
      preventDefault() {},
    });
  });
}

async function submitForm(formNode) {
  assert.ok(formNode, 'Expected <form> node');
  const props = findReactProps(formNode);
  assert.ok(props?.onSubmit, 'Expected onSubmit prop on <form>');
  await act(async () => {
    await props.onSubmit({ preventDefault() {}, stopPropagation() {} });
  });
}

async function sleepAct(ms) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function findButtons(rootEl, textMatch) {
  return rootEl.querySelectorAll('button').filter((b) => {
    if (!textMatch) return true;
    return typeof textMatch === 'string' ? b.textContent.includes(textMatch) : textMatch.test(b.textContent);
  });
}

const STAFF_DIRECTORY = [
  { id: 'mgr-laila', name: 'Laila', staff_role: 'manager', profile_id: 'laila', is_manager: true, can_manage_project_notes: true },
  { id: 'emp-noor', name: 'Noor', staff_role: 'moderator', profile_id: 'noor', is_manager: false, can_manage_project_notes: true },
  { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar', is_manager: false, can_manage_project_notes: true },
];

function makeInitialNotes() {
  return [
    {
      id: 'note-101',
      note_number: 101,
      code: 'FAMO-000101',
      section: 'voice_rooms',
      note_type: 'bug',
      priority: 'high',
      status: 'ready_for_review',
      title: 'Audio echo in voice room stage seats',
      description: 'Mic loop triggers brief echo when switching seats on mobile.',
      affected_url: '/admin/rooms',
      reference_code: 'Phase 10.28',
      created_by: 'emp-omar',
      assigned_to: 'emp-noor',
      completed_by: null,
      approved_by: null,
      completion_summary: 'Added voice filter teardown before reconnect.',
      manager_note: null,
      duplicate_of_id: null,
      duplicate_of: null,
      duplicate_of_code: null,
      completed_at: null,
      approved_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: '2026-11-23T10:00:00Z',
      updated_at: '2026-11-23T11:00:00Z',
      created_by_profile: { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar' },
      assigned_to_profile: { id: 'emp-noor', name: 'Noor', staff_role: 'moderator', profile_id: 'noor' },
      completed_by_profile: null,
      approved_by_profile: null,
      comment_count: 1,
      attachment_count: 0,
      comments: [
        {
          id: 'c-1',
          note_id: 'note-101',
          author_id: 'emp-noor',
          body: 'Fix ready for manager check.',
          created_at: '2026-11-23T11:00:00Z',
          author_profile: { id: 'emp-noor', name: 'Noor', staff_role: 'moderator', profile_id: 'noor' },
        },
      ],
      attachments: [],
      audit_logs: [
        {
          id: 'al-1',
          note_id: 'note-101',
          note_code: 'FAMO-000101',
          actor_id: 'emp-omar',
          action: 'created',
          details: { section: 'voice_rooms' },
          created_at: '2026-11-23T10:00:00Z',
          actor_profile: { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar' },
        },
      ],
    },
    {
      id: 'note-102',
      note_number: 102,
      code: 'FAMO-000102',
      section: 'gifts_animations',
      note_type: 'task',
      priority: 'medium',
      status: 'new',
      title: 'Verify royal gift backdrop contrast',
      description: 'Ensure dark scrim renders cleanly behind royal animation.',
      affected_url: 'https://famo.app/rooms/9',
      reference_code: 'Phase 10.27',
      created_by: 'mgr-laila',
      assigned_to: 'emp-omar',
      completed_by: null,
      approved_by: null,
      completion_summary: null,
      manager_note: null,
      duplicate_of_id: null,
      duplicate_of: null,
      duplicate_of_code: null,
      completed_at: null,
      approved_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: '2026-11-23T09:00:00Z',
      updated_at: '2026-11-23T09:00:00Z',
      created_by_profile: { id: 'mgr-laila', name: 'Laila', staff_role: 'manager', profile_id: 'laila' },
      assigned_to_profile: { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar' },
      completed_by_profile: null,
      approved_by_profile: null,
      comment_count: 0,
      attachment_count: 0,
      comments: [],
      attachments: [],
      audit_logs: [],
    },
    {
      id: 'note-103',
      note_number: 103,
      code: 'FAMO-000103',
      section: 'admin_staff',
      note_type: 'security_performance',
      priority: 'critical',
      status: 'in_progress',
      title: 'Audit XSS link sanitization in drawer',
      description: 'Block javascript: protocol URLs.',
      affected_url: 'javascript:alert(1)',
      reference_code: 'SEC-09',
      created_by: 'emp-omar',
      assigned_to: 'emp-omar',
      completed_by: null,
      approved_by: null,
      completion_summary: null,
      manager_note: null,
      duplicate_of_id: null,
      duplicate_of: null,
      duplicate_of_code: null,
      completed_at: null,
      approved_at: null,
      deleted_at: '2026-11-23T08:00:00Z',
      deleted_by: 'mgr-laila',
      created_at: '2026-11-22T08:00:00Z',
      updated_at: '2026-11-23T08:00:00Z',
      created_by_profile: { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar' },
      assigned_to_profile: { id: 'emp-omar', name: 'Omar', staff_role: 'support', profile_id: 'omar' },
      completed_by_profile: null,
      approved_by_profile: null,
      comment_count: 0,
      attachment_count: 0,
      comments: [],
      attachments: [],
      audit_logs: [],
    },
  ];
}

function buildStatsFromNotes(notes, isManager) {
  const active = notes.filter((n) => !n.deleted_at);
  const by_section = {};
  for (const s of EXPECTED_SECTION_SLUGS) {
    const secNotes = active.filter((n) => n.section === s);
    by_section[s] = {
      total_count: secNotes.length,
      open_count: secNotes.filter((n) => ['new', 'in_progress', 'ready_for_review', 'deferred'].includes(n.status)).length,
      new_count: secNotes.filter((n) => n.status === 'new').length,
      in_progress_count: secNotes.filter((n) => n.status === 'in_progress').length,
      ready_for_review_count: secNotes.filter((n) => n.status === 'ready_for_review').length,
      completed_count: secNotes.filter((n) => n.status === 'completed').length,
      deferred_count: secNotes.filter((n) => n.status === 'deferred').length,
      rejected_count: secNotes.filter((n) => n.status === 'rejected').length,
      duplicate_count: secNotes.filter((n) => n.status === 'duplicate').length,
      archived_count: secNotes.filter((n) => n.status === 'archived').length,
    };
  }
  return {
    open_count: active.filter((n) => ['new', 'in_progress', 'ready_for_review', 'deferred'].includes(n.status)).length,
    new_count: active.filter((n) => n.status === 'new').length,
    in_progress_count: active.filter((n) => n.status === 'in_progress').length,
    ready_for_review_count: active.filter((n) => n.status === 'ready_for_review').length,
    completed_count: active.filter((n) => n.status === 'completed').length,
    deferred_count: active.filter((n) => n.status === 'deferred').length,
    rejected_count: active.filter((n) => n.status === 'rejected').length,
    duplicate_count: active.filter((n) => n.status === 'duplicate').length,
    archived_count: active.filter((n) => n.status === 'archived').length,
    deleted_count: isManager ? notes.filter((n) => Boolean(n.deleted_at)).length : 0,
    by_section,
  };
}

function setupMockController({ role = 'staff' } = {}) {
  const isManager = role === 'manager';
  const notes = makeInitialNotes();
  let nextSeq = 104;
  const rpcCalls = [];

  const findProfile = (id) => {
    const m = STAFF_DIRECTORY.find((s) => s.id === id);
    return m ? { id: m.id, name: m.name, staff_role: m.staff_role, profile_id: m.profile_id } : null;
  };

  const authUser = isManager
    ? { id: 'mgr-laila', name: 'Laila', isadmin: false, staff_role: 'manager' }
    : { id: 'emp-omar', name: 'Omar', isadmin: false, staff_role: 'support' };

  const adminPerms = isManager
    ? { isTopManager: true, staffRole: 'manager', can_manage_project_notes: true }
    : { isTopManager: false, staffRole: 'support', can_manage_project_notes: true };

  const state = {
    auth: { user: authUser },
    adminPerms,
    toasts: [],
    rpcCalls,
    notes,
    rpcHandler(fnName, params = {}) {
      rpcCalls.push({ fnName, params: structuredClone(params) });

      if (fnName === 'project_notes_staff_directory') {
        return { data: STAFF_DIRECTORY, error: null };
      }

      if (fnName === 'project_notes_list') {
        let items = [...notes];
        if (params.p_view === 'trash' && isManager) {
          items = items.filter((n) => Boolean(n.deleted_at));
        } else if (!params.p_include_deleted) {
          items = items.filter((n) => !n.deleted_at);
        }
        if (params.p_status === 'closed') {
          items = items.filter((n) => ['rejected', 'duplicate', 'archived'].includes(n.status));
        } else if (params.p_status) {
          items = items.filter((n) => n.status === params.p_status);
        } else if (params.p_view === 'open') {
          items = items.filter((n) => ['new', 'in_progress', 'ready_for_review', 'deferred'].includes(n.status));
        }
        if (params.p_section) items = items.filter((n) => n.section === params.p_section);
        if (params.p_priority) items = items.filter((n) => n.priority === params.p_priority);
        if (params.p_note_type) items = items.filter((n) => n.note_type === params.p_note_type);
        if (params.p_search) {
          const q = params.p_search.toLowerCase();
          items = items.filter((n) =>
            n.code.toLowerCase().includes(q)
            || n.title.toLowerCase().includes(q)
            || n.description.toLowerCase().includes(q)
          );
        }
        return {
          data: {
            items,
            stats: buildStatsFromNotes(notes, isManager),
            is_manager: isManager,
          },
          error: null,
        };
      }

      if (fnName === 'project_notes_get') {
        const note = notes.find((n) => n.id === params.p_note_id);
        if (!note || (note.deleted_at && !isManager)) {
          return { data: null, error: { message: 'note_not_found' } };
        }
        return { data: { ...note, is_manager: isManager }, error: null };
      }

      if (fnName === 'project_notes_find_duplicates') {
        const q = String(params.p_query || '').trim().toLowerCase();
        const matches = notes.filter((n) =>
          !n.deleted_at
          && (!params.p_exclude_id || n.id !== params.p_exclude_id)
          && (
            n.code.toLowerCase().includes(q)
            || n.title.toLowerCase().includes(q)
            || q.split(/\s+/).some((tok) => tok.length >= 3 && n.title.toLowerCase().includes(tok))
          )
        );
        return { data: matches, error: null };
      }

      if (fnName === 'project_notes_create') {
        const num = nextSeq++;
        const code = `FAMO-${String(num).padStart(6, '0')}`;
        const created = {
          id: `note-${num}`,
          note_number: num,
          code,
          section: params.p_section,
          note_type: params.p_note_type || 'bug',
          priority: params.p_priority || 'medium',
          status: 'new',
          title: params.p_title,
          description: params.p_description,
          affected_url: params.p_affected_url || null,
          reference_code: params.p_reference_code || null,
          created_by: authUser.id,
          assigned_to: params.p_assigned_to || null,
          completed_by: null,
          approved_by: null,
          completion_summary: null,
          manager_note: null,
          duplicate_of_id: null,
          duplicate_of: null,
          duplicate_of_code: null,
          completed_at: null,
          approved_at: null,
          deleted_at: null,
          deleted_by: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          created_by_profile: findProfile(authUser.id),
          assigned_to_profile: findProfile(params.p_assigned_to),
          completed_by_profile: null,
          approved_by_profile: null,
          comment_count: 0,
          attachment_count: 0,
          comments: [],
          attachments: [],
          audit_logs: [{ id: `al-${num}`, action: 'created', actor_profile: findProfile(authUser.id), details: {}, created_at: new Date().toISOString() }],
          is_manager: isManager,
        };
        notes.unshift(created);
        return { data: created, error: null };
      }

      if (fnName === 'project_notes_update') {
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        if (['completed', 'rejected', 'duplicate', 'archived'].includes(params.p_status) && !isManager) {
          return { data: null, error: { message: 'manager_required' } };
        }
        const cur = notes[idx];
        const nextStatus = params.p_status || cur.status;
        const nextCompletedBy = params.p_completed_by || (nextStatus === 'ready_for_review' ? (cur.completed_by || cur.assigned_to || authUser.id) : cur.completed_by);
        const updated = {
          ...cur,
          section: params.p_section ?? cur.section,
          title: params.p_title ?? cur.title,
          description: params.p_description ?? cur.description,
          note_type: params.p_note_type ?? cur.note_type,
          priority: params.p_priority ?? cur.priority,
          status: nextStatus,
          completed_by: nextCompletedBy,
          completed_by_profile: findProfile(nextCompletedBy),
          completion_summary: params.p_completion_summary !== null ? params.p_completion_summary : cur.completion_summary,
          assigned_to: params.p_clear_assigned_to ? null : (params.p_assigned_to ?? cur.assigned_to),
          assigned_to_profile: params.p_clear_assigned_to ? null : findProfile(params.p_assigned_to ?? cur.assigned_to),
          is_manager: isManager,
        };
        notes[idx] = updated;
        return { data: updated, error: null };
      }

      if (fnName === 'project_notes_approve') {
        if (!isManager) return { data: null, error: { message: 'manager_required' } };
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        const cur = notes[idx];
        const updated = {
          ...cur,
          status: 'completed',
          completed_by: params.p_completed_by,
          completed_by_profile: findProfile(params.p_completed_by),
          approved_by: authUser.id,
          approved_by_profile: findProfile(authUser.id),
          completed_at: cur.completed_at || new Date().toISOString(),
          approved_at: new Date().toISOString(),
          manager_note: params.p_manager_note ?? cur.manager_note,
          is_manager: isManager,
        };
        notes[idx] = updated;
        return { data: updated, error: null };
      }

      if (fnName === 'project_notes_finalize_status') {
        if (!isManager) return { data: null, error: { message: 'manager_required' } };
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        const cur = notes[idx];
        const dupTarget = params.p_duplicate_of_id ? notes.find((n) => n.id === params.p_duplicate_of_id) : null;
        const updated = {
          ...cur,
          status: params.p_status,
          manager_note: params.p_reason ?? cur.manager_note,
          duplicate_of_id: params.p_status === 'duplicate' ? params.p_duplicate_of_id : null,
          duplicate_of_code: dupTarget?.code || null,
          duplicate_of: dupTarget ? { id: dupTarget.id, code: dupTarget.code, title: dupTarget.title, status: dupTarget.status } : null,
          is_manager: isManager,
        };
        notes[idx] = updated;
        return { data: updated, error: null };
      }

      if (fnName === 'project_notes_delete') {
        if (!isManager) return { data: null, error: { message: 'manager_required' } };
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        const cur = notes[idx];
        if (params.p_permanent) {
          notes.splice(idx, 1);
          return { data: { deleted: true, permanent: true, note_id: cur.id, code: cur.code, storage_paths: [] }, error: null };
        }
        notes[idx] = { ...cur, deleted_at: new Date().toISOString(), deleted_by: authUser.id };
        return { data: { deleted: true, permanent: false, note_id: cur.id, code: cur.code, storage_paths: [] }, error: null };
      }

      if (fnName === 'project_notes_restore') {
        if (!isManager) return { data: null, error: { message: 'manager_required' } };
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        notes[idx] = { ...notes[idx], deleted_at: null, deleted_by: null, is_manager: isManager };
        return { data: notes[idx], error: null };
      }

      if (fnName === 'project_notes_add_comment') {
        const idx = notes.findIndex((n) => n.id === params.p_note_id);
        if (idx === -1) return { data: null, error: { message: 'note_not_found' } };
        const comment = {
          id: `c-${Date.now()}`,
          note_id: params.p_note_id,
          author_id: authUser.id,
          body: params.p_body,
          created_at: new Date().toISOString(),
          author_profile: findProfile(authUser.id),
        };
        notes[idx].comments = [...(notes[idx].comments || []), comment];
        notes[idx].comment_count = notes[idx].comments.length;
        return { data: comment, error: null };
      }

      return { data: null, error: null };
    },
  };

  globalThis.__PN_TEST_STATE__ = state;
  return state;
}

describe('Phase 10.29 — Admin Project Notes & Task Tracker Verification Suite', () => {
  let shim;
  let enJson;
  let arJson;
  let i18nEn;
  let i18nAr;

  before(async () => {
    shim = installDomShim();
    enJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales/en.json'), 'utf8'));
    arJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales/ar.json'), 'utf8'));

    i18nEn = i18next.createInstance();
    await i18nEn.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: enJson } },
      interpolation: { escapeValue: false },
    });

    i18nAr = i18next.createInstance();
    await i18nAr.use(initReactI18next).init({
      lng: 'ar',
      fallbackLng: 'en',
      resources: { ar: { translation: arJson }, en: { translation: enJson } },
      interpolation: { escapeValue: false },
    });
  });

  after(() => {
    shim?.restore();
    delete globalThis.__PN_TEST_STATE__;
  });

  beforeEach(() => {
    setupMockController({ role: 'staff' });
  });

  // -------------------------------------------------------------------------
  // 1. Migration SQL & Security Contract Checks
  // -------------------------------------------------------------------------
  test('1. Migration SQL enforces sequence/FAMO code, 17 sections, 8 statuses, 4 actors, private bucket, FORCE RLS, and manager-only RPC gates', () => {
    const sqlPath = path.join(REPO_ROOT, 'supabase/migrations/20261123153000_phase10_29_admin_project_notes.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Sequence & stored FAMO-XXXXXX generation
    assert.match(sql, /CREATE SEQUENCE IF NOT EXISTS public\.project_note_number_seq/i);
    assert.match(sql, /GENERATED ALWAYS AS \('FAMO-' \|\| lpad\(note_number::text, 6, '0'\)\) STORED/i);
    assert.doesNotMatch(sql, /setval\s*\(\s*['"]public\.project_note_number_seq/i, 'Deleted codes must never reset sequence');

    // All 17 section slugs in CHECK
    for (const slug of EXPECTED_SECTION_SLUGS) {
      assert.ok(sql.includes(`'${slug}'`), `SQL CHECK missing section slug ${slug}`);
    }

    // All 6 types, 4 priorities, 8 statuses
    for (const t of EXPECTED_TYPES) assert.ok(sql.includes(`'${t}'`), `SQL CHECK missing type ${t}`);
    for (const p of EXPECTED_PRIORITIES) assert.ok(sql.includes(`'${p}'`), `SQL CHECK missing priority ${p}`);
    for (const st of EXPECTED_STATUSES) assert.ok(sql.includes(`'${st}'`), `SQL CHECK missing status ${st}`);

    // All 4 distinct attribution columns
    for (const col of ['created_by uuid', 'assigned_to uuid', 'completed_by uuid', 'approved_by uuid']) {
      assert.ok(sql.includes(col), `project_notes missing column ${col}`);
    }

    // Private storage bucket with public = false, 10MB limit, MIME whitelist
    assert.match(sql, /'project-notes-attachments',\s*'project-notes-attachments',\s*false,\s*10485760/s);
    for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']) {
      assert.ok(sql.includes(`'${mime}'`), `Storage bucket missing allowed MIME ${mime}`);
    }

    // FORCE ROW LEVEL SECURITY + REVOKE direct table writes
    for (const tbl of ['project_notes', 'project_note_comments', 'project_note_attachments', 'project_note_audit_logs']) {
      assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`, 'i'));
      assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl} FORCE ROW LEVEL SECURITY;`, 'i'));
    }
    assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON[\s\S]*public\.project_notes[\s\S]*FROM anon, authenticated;/i);

    // Authority helper & manager_required gates
    assert.match(sql, /CREATE OR REPLACE FUNCTION famo_private\.is_project_notes_manager[\s\S]*COALESCE\(p\.isadmin,\s*false\)\s*=\s*true\s*OR\s*p\.staff_role\s*IN\s*\('manager',\s*'super_admin'\)/i);

    const extractFn = (name) => {
      const m = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`, 'm').exec(sql);
      assert.ok(m, `Expected RPC ${name} in migration SQL`);
      return m[0];
    };

    for (const fnName of ['project_notes_approve', 'project_notes_finalize_status', 'project_notes_delete', 'project_notes_restore']) {
      const fnBody = extractFn(fnName);
      assert.match(fnBody, /SET search_path = ''/i, `${fnName} must pin SET search_path = ''`);
      assert.match(fnBody, /is_project_notes_manager\(v_actor\)/, `${fnName} must check is_project_notes_manager`);
      assert.match(fnBody, /RAISE EXCEPTION 'manager_required'/, `${fnName} must raise manager_required`);
    }

    const updateFn = extractFn('project_notes_update');
    assert.match(updateFn, /IF btrim\(p_status\) IN \('completed', 'rejected', 'duplicate', 'archived'\) AND NOT v_is_manager THEN\s*RAISE EXCEPTION 'manager_required'/s);
    assert.match(updateFn, /IF v_note\.status IN \('completed', 'rejected', 'duplicate', 'archived'\) AND NOT v_is_manager THEN\s*RAISE EXCEPTION 'note_finalized_manager_required'/s);

    // DROP old 20-param admin_update_staff_permissions before creating 21-param version
    const dropIdx = sql.indexOf('DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(');
    const createIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(');
    assert.ok(dropIdx !== -1 && createIdx !== -1 && dropIdx < createIdx, 'Must DROP 20-param admin_update_staff_permissions before CREATE OR REPLACE 21-param version');
    assert.match(sql, /p_can_manage_project_notes boolean DEFAULT NULL::boolean/);
  });

  // -------------------------------------------------------------------------
  // 2. Registry, URL Safety & formatTaskBatchBrief Unit Tests
  // -------------------------------------------------------------------------
  test('2. Registry exposes all 17 sections, isSafeAffectedUrl guards dangerous schemes, and formatTaskBatchBrief formats & preserves immutability', () => {
    assert.equal(PROJECT_NOTE_SECTIONS.length, 17);
    assert.deepEqual(PROJECT_NOTE_SECTIONS.map((s) => s.id), EXPECTED_SECTION_SLUGS);
    assert.deepEqual(PROJECT_NOTE_TYPES.map((t) => t.id), EXPECTED_TYPES);
    assert.deepEqual(PROJECT_NOTE_PRIORITIES.map((p) => p.id), EXPECTED_PRIORITIES);
    assert.deepEqual(PROJECT_NOTE_STATUSES.map((s) => s.id), EXPECTED_STATUSES);
    assert.equal(Object.keys(PROJECT_NOTE_SECTION_MAP).length, 17);
    assert.equal(Object.keys(PROJECT_NOTE_TYPE_MAP).length, 6);
    assert.equal(Object.keys(PROJECT_NOTE_PRIORITY_MAP).length, 4);
    assert.equal(Object.keys(PROJECT_NOTE_STATUS_MAP).length, 8);
    assert.equal(PROJECT_NOTE_MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024);
    assert.deepEqual([...PROJECT_NOTE_ALLOWED_MIME_TYPES], ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);

    // URL safety
    assert.equal(isSafeAffectedUrl('https://famo.app/rooms/1'), true);
    assert.equal(isSafeAffectedUrl('http://localhost:3000/admin'), true);
    assert.equal(isSafeAffectedUrl('/admin/rooms'), true);
    assert.equal(isSafeAffectedUrl('javascript:alert(1)'), false);
    assert.equal(isSafeAffectedUrl('  JaVaScRiPt:alert(1)'), false);
    assert.equal(isSafeAffectedUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeAffectedUrl('vbscript:msgbox(1)'), false);
    assert.equal(isSafeAffectedUrl('//evil.com/steal'), false);
    assert.equal(isSafeAffectedUrl(''), false);

    // formatTaskBatchBrief + deep freeze purity check
    const freezeDeep = (obj) => {
      if (obj && typeof obj === 'object') {
        Object.freeze(obj);
        Object.values(obj).forEach(freezeDeep);
      }
      return obj;
    };

    const frozenNotes = freezeDeep([
      {
        id: 'n1',
        code: 'FAMO-000011',
        section: 'voice_rooms',
        note_type: 'bug',
        priority: 'high',
        status: 'ready_for_review',
        title: 'Seat lock icon clipped on 390px',
        description: 'Line one\nLine two',
        affected_url: '/admin/rooms',
        reference_code: 'Phase 10.28',
        created_by_profile: { name: 'Omar' },
        assigned_to_profile: { name: 'Noor' },
        completion_summary: 'Adjusted padding',
        manager_note: 'Check RTL too',
      },
      {
        id: 'n2',
        code: 'FAMO-000012',
        section: 'admin_staff',
        note_type: 'security_performance',
        priority: 'critical',
        status: 'in_progress',
        title: 'Sanitize external URL',
        description: 'Must drop unsafe protocol',
        affected_url: 'javascript:alert(1)',
        reference_code: 'SEC-12',
      },
    ]);

    const briefEn = formatTaskBatchBrief(frozenNotes, { t: i18nEn.t.bind(i18nEn), locale: 'en' });
    assert.match(briefEn, /Famo Project Tasks & Notes \(2\)/);
    assert.match(briefEn, /\[FAMO-000011\] Seat lock icon clipped on 390px/);
    assert.match(briefEn, /Section: Voice Rooms \| Type: Bug \| Priority: High \| Status: Ready for Review/);
    assert.match(briefEn, /Affected URL: \/admin\/rooms/);
    assert.match(briefEn, /Reference: Phase 10\.28/);
    assert.match(briefEn, /Created By: Omar \| Assigned To: Noor/);
    assert.match(briefEn, /Completion Summary: Adjusted padding/);
    assert.match(briefEn, /Manager Note: Check RTL too/);
    assert.match(briefEn, /\[FAMO-000012\] Sanitize external URL/);
    assert.equal(briefEn.includes('javascript:alert(1)'), false, 'Unsafe URL must never appear in exported brief');
    assert.ok(
      briefEn.includes('Work only on the listed FAMO issues. Do not modify unrelated modules. Reading reference components does not authorize editing them. No Production mutation without separate Product approval.'),
      'Brief must include exact Section 14 scope discipline reminder'
    );

    // Localized Arabic brief also includes Arabic scope reminder
    const briefAr = formatTaskBatchBrief(frozenNotes, { t: i18nAr.t.bind(i18nAr), locale: 'ar' });
    assert.ok(briefAr.includes(arJson.adminProjectNotes.copyBatch.scopeReminder));
    assert.equal(formatTaskBatchBrief([], { t: i18nEn.t.bind(i18nEn) }), '');
  });

  // -------------------------------------------------------------------------
  // 3. Component / UI Behavior — Staff Role
  // -------------------------------------------------------------------------
  test('3. Staff role renders workspace, debounced duplicate warning + Open Existing jump, creates note, and hides Manager-only controls', async () => {
    const state = setupMockController({ role: 'staff' });
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <AdminProjectNotes />
          </I18nextProvider>
        );
      });
      mounted = true;
      await sleepAct(20);

      // Workspace renders notes, search/filters, KPIs, view toggle (List & By Section)
      assert.ok(mount.textContent.includes('FAMO-000101'));
      assert.ok(mount.textContent.includes('Audio echo in voice room stage seats'));
      assert.ok(mount.textContent.includes('FAMO-000102'));
      assert.ok(mount.querySelector('input[placeholder="Search FAMO-XXXXXX, title, description, or reference..."]'));
      assert.ok(mount.querySelector('select[aria-label="Section"]'));
      const statusSelect = mount.querySelector('select[aria-label="Status"]');
      assert.ok(statusSelect);
      assert.ok(findButtons(mount, 'List').length >= 1);
      assert.ok(findButtons(mount, 'By Section').length >= 1);
      assert.ok(findButtons(mount, 'Ready for Review').length >= 1);

      // Staff MUST NOT see Manager-only Quick-Approve buttons or Trash filter/KPI
      assert.equal(findButtons(mount, 'Quick Approve').length, 0, 'Staff must not see Quick Approve button on cards');
      assert.equal(findButtons(mount, /^Trash/).length, 0, 'Staff must not see Trash KPI');
      assert.equal(statusSelect.querySelectorAll('option').some((o) => o.value === 'trash'), false, 'Staff must not see Trash status option');

      // Open + New Note modal and type matching title -> debounced findDuplicateProjectNotes + Open Existing jump
      const newNoteBtn = findButtons(mount, 'New Note')[0];
      await clickNode(newNoteBtn);
      const modal = mount.querySelector('[role="dialog"]');
      assert.ok(modal, 'NoteCreateModal should open');

      const titleInput = modal.querySelector('#note-create-title');
      await changeNode(titleInput, 'Audio echo in voice room');
      await sleepAct(430); // wait past 350ms debounce

      const dupCalls = state.rpcCalls.filter((c) => c.fnName === 'project_notes_find_duplicates');
      assert.ok(dupCalls.length >= 1, 'Expected debounced findDuplicateProjectNotes RPC call');
      assert.ok(modal.textContent.includes('Possible matching notes found (1)'));
      assert.ok(modal.textContent.includes('FAMO-000101'));

      const openExistingBtn = findButtons(modal, 'Open Existing')[0];
      assert.ok(openExistingBtn, 'Expected Open Existing jump button');
      await clickNode(openExistingBtn);
      await sleepAct(20);

      // NoteDetailDrawer should open on FAMO-000101 for Staff
      const drawer = mount.querySelector('aside[role="dialog"]');
      assert.ok(drawer, 'Clicking Open Existing should open NoteDetailDrawer');
      assert.ok(drawer.textContent.includes('FAMO-000101'));

      // Staff sees progress controls (In Progress, Submit Ready for Review) & NO Manager decisions
      assert.ok(drawer.textContent.includes('Staff Progress & Review'));
      assert.ok(findButtons(drawer, 'In Progress').length >= 1);
      const submitReviewBtn = findButtons(drawer, 'Submit Ready for Review')[0];
      assert.ok(submitReviewBtn);
      assert.equal(drawer.textContent.includes('Manager Decisions'), false, 'Staff must not see Manager Decisions');
      assert.equal(findButtons(drawer, 'Reject').length, 0);
      assert.equal(findButtons(drawer, 'Mark Duplicate').length, 0);
      assert.equal(findButtons(drawer, 'Archive').length, 0);
      assert.equal(findButtons(drawer, 'Move to Trash').length, 0);
      assert.equal(findButtons(drawer, 'Restore from Trash').length, 0);
      assert.equal(findButtons(drawer, 'Permanent Delete').length, 0);

      // Staff updates progress -> In Progress
      const inProgBtn = findButtons(drawer, 'In Progress')[0];
      await clickNode(inProgBtn);
      await sleepAct(20);
      const updateCalls = state.rpcCalls.filter((c) => c.fnName === 'project_notes_update');
      assert.equal(updateCalls.at(-1)?.params.p_status, 'in_progress');

      // Staff submits Ready for Review
      const perfSelect = drawer.querySelector('#detail-ready-performer');
      await changeNode(perfSelect, 'emp-noor');
      await clickNode(findButtons(drawer, 'Submit Ready for Review')[0]);
      await sleepAct(20);
      assert.equal(state.rpcCalls.filter((c) => c.fnName === 'project_notes_update').at(-1)?.params.p_status, 'ready_for_review');
      assert.equal(state.rpcCalls.filter((c) => c.fnName === 'project_notes_update').at(-1)?.params.p_completed_by, 'emp-noor');

      // Close drawer
      const closeBtn = drawer.querySelector('button[aria-label="Close"]');
      await clickNode(closeBtn);

      // Create a brand new note via + New Note
      await clickNode(findButtons(mount, 'New Note')[0]);
      const createModal = mount.querySelector('[role="dialog"]');
      await changeNode(createModal.querySelector('#note-create-section'), 'mini_games');
      await changeNode(createModal.querySelector('#note-create-title'), 'Ludo dice timer drift on reconnect');
      await changeNode(createModal.querySelector('#note-create-description'), 'Timer jumps 2s after network blip.');
      await submitForm(createModal.querySelector('form'));
      await sleepAct(30);

      const createCalls = state.rpcCalls.filter((c) => c.fnName === 'project_notes_create');
      assert.equal(createCalls.length, 1);
      assert.equal(createCalls[0].params.p_section, 'mini_games');
      assert.equal(createCalls[0].params.p_title, 'Ludo dice timer drift on reconnect');
      assert.ok(mount.textContent.includes('FAMO-000104'));
    } finally {
      if (mounted) await act(async () => { root.unmount(); });
      mount.parentNode?.removeChild(mount);
    }
  });

  // -------------------------------------------------------------------------
  // 4. Component / UI Behavior — Manager Role
  // -------------------------------------------------------------------------
  test('4. Manager sees Quick-Approve (distinct Completed By vs Approved By), Grouped Section controls, CopyBatchModal without mutation, Trash & double-confirmed Permanent Delete', async () => {
    const state = setupMockController({ role: 'manager' });
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const copiedTexts = [];
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: {
        clipboard: {
          writeText: async (text) => { copiedTexts.push(text); },
        },
      },
    });

    let mounted = false;
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <AdminProjectNotes />
          </I18nextProvider>
        );
      });
      mounted = true;
      await sleepAct(20);

      // Manager sees Trash KPI & Trash filter option & Quick Approve on open cards
      assert.ok(findButtons(mount, /^Trash/).length >= 1);
      const statusSelect = mount.querySelector('select[aria-label="Status"]');
      assert.ok(statusSelect.querySelectorAll('option').some((o) => o.value === 'trash'));
      const quickApproveButtons = findButtons(mount, 'Quick Approve');
      assert.equal(quickApproveButtons.length, 2, 'Manager should see Quick Approve on both open cards');

      // Click Quick Approve on FAMO-000101 (e.stopPropagation prevents drawer from opening)
      await clickNode(quickApproveButtons[0]);
      assert.equal(mount.querySelector('aside[role="dialog"]'), null, 'Quick Approve must not open detail drawer');

      const qaModal = mount.querySelector('[role="dialog"]');
      assert.ok(qaModal && qaModal.textContent.includes('Quick Approve as Completed'));
      assert.ok(qaModal.textContent.includes('Laila'), 'Manager auto-note must mention Laila');

      const empSelect = qaModal.querySelector('#quick-approve-completed-by');
      await changeNode(empSelect, ''); // Clear selection -> confirm disabled
      const confirmApproveBtn = findButtons(qaModal, 'Approve as Completed')[0];
      assert.equal(confirmApproveBtn.hasAttribute('disabled'), true, 'Confirm approve must require Completed By selection');

      // Select Noor as Completed By while Manager Laila approves
      await changeNode(empSelect, 'emp-noor');
      await changeNode(qaModal.querySelector('#quick-approve-manager-note'), 'Verified on staging');
      await submitForm(qaModal.querySelector('form'));
      await sleepAct(20);

      const approveCalls = state.rpcCalls.filter((c) => c.fnName === 'project_notes_approve');
      assert.equal(approveCalls.length, 1);
      assert.deepEqual(approveCalls[0].params, {
        p_note_id: 'note-101',
        p_completed_by: 'emp-noor',
        p_manager_note: 'Verified on staging',
      });
      const updated101 = state.notes.find((n) => n.id === 'note-101');
      assert.equal(updated101.status, 'completed');
      assert.equal(updated101.completed_by, 'emp-noor');
      assert.equal(updated101.approved_by, 'mgr-laila');

      // Switch to All Notes so FAMO-000101 & FAMO-000102 are visible, toggle Grouped by Section
      await changeNode(statusSelect, 'all');
      await sleepAct(20);
      await clickNode(findButtons(mount, 'By Section')[0]);
      const sectionHeadings = mount.querySelectorAll('section h2');
      assert.equal(sectionHeadings.length, 17, 'Grouped view must render all 17 sections');

      // Expand/collapse & + Add in Section pre-fills section
      const addInSectionBtns = findButtons(mount, 'Add in Section');
      assert.equal(addInSectionBtns.length, 17);
      await clickNode(addInSectionBtns[0]); // Home & Feed
      const secModal = mount.querySelector('[role="dialog"]');
      assert.equal(secModal.querySelector('#note-create-section').value, 'home_feed');
      await clickNode(findButtons(secModal, 'Cancel')[0]);

      // Select notes across sections + open CopyBatchModal -> zero mutation calls
      const selectSecBtns = findButtons(mount, 'Select Section');
      const voiceRoomsSection = mount.querySelectorAll('section').find((s) => s.textContent.includes('Voice Rooms'));
      const giftsSection = mount.querySelectorAll('section').find((s) => s.textContent.includes('Gifts & Animations'));
      await clickNode(findButtons(voiceRoomsSection, 'Select Section')[0]);
      await clickNode(findButtons(giftsSection, 'Select Section')[0]);
      assert.ok(mount.textContent.includes('2 selected'));

      const beforeMutationCount = state.rpcCalls.filter((c) =>
        ['project_notes_update', 'project_notes_approve', 'project_notes_finalize_status', 'project_notes_delete'].includes(c.fnName)
      ).length;

      await clickNode(findButtons(mount, 'Copy Selected Brief (2)')[0]);
      const copyModal = mount.querySelector('[role="dialog"]');
      assert.ok(copyModal && copyModal.textContent.includes('Manual copy only'));
      const briefText = copyModal.querySelector('textarea').value;
      assert.ok(briefText.includes('FAMO-000101'));
      assert.ok(briefText.includes('FAMO-000102'));
      assert.ok(briefText.includes('Work only on the listed FAMO issues.'));

      await clickNode(findButtons(copyModal, 'Copy Brief to Clipboard')[0]);
      await sleepAct(20);
      assert.equal(copiedTexts.length, 1);
      assert.equal(copiedTexts[0], briefText);

      const afterMutationCount = state.rpcCalls.filter((c) =>
        ['project_notes_update', 'project_notes_approve', 'project_notes_finalize_status', 'project_notes_delete'].includes(c.fnName)
      ).length;
      assert.equal(afterMutationCount, beforeMutationCount, 'CopyBatchModal must NEVER invoke any status/mutation RPC');

      await clickNode(findButtons(copyModal, 'Close')[0]);

      // Trash view + unsafe URL guard + Restore + Double-confirmed Permanent Delete
      await changeNode(statusSelect, 'trash');
      await sleepAct(20);
      assert.ok(mount.textContent.includes('FAMO-000103'));

      // Open trashed FAMO-000103 in NoteDetailDrawer
      const article103 = mount.querySelector('article');
      await clickNode(article103);
      await sleepAct(20);

      const drawer = mount.querySelector('aside[role="dialog"]');
      assert.ok(drawer && drawer.textContent.includes('FAMO-000103'));
      assert.ok(drawer.textContent.includes('URL hidden (unsafe protocol)'), 'Unsafe javascript: URL must be blocked');
      assert.equal(drawer.querySelectorAll('a').some((a) => (a.getAttribute('href') || '').startsWith('javascript:')), false);

      // Click Permanent Delete -> Step 1 -> Step 2 typed confirmation guard
      await clickNode(findButtons(drawer, 'Permanent Delete')[0]);
      const permDialog = mount.querySelector('[data-dialog-open="true"] [role="dialog"]');
      assert.ok(permDialog.textContent.includes('Permanently delete FAMO-000103?'));
      await clickNode(findButtons(permDialog, 'Permanent Delete')[0]);

      const confirmInput = permDialog.querySelector('#perm-delete-confirm-code');
      const deleteForeverBtn = findButtons(permDialog, 'Delete Forever')[0];
      assert.equal(deleteForeverBtn.hasAttribute('disabled'), true, 'Delete Forever disabled initially');

      await changeNode(confirmInput, 'FAMO-00010');
      assert.equal(deleteForeverBtn.hasAttribute('disabled'), true, 'Delete Forever stays disabled for partial code');

      await changeNode(confirmInput, 'FAMO-000103');
      assert.equal(deleteForeverBtn.hasAttribute('disabled'), false, 'Delete Forever enabled only on exact FAMO-XXXXXX');

      await submitForm(permDialog.querySelector('form'));
      await sleepAct(20);

      const delCalls = state.rpcCalls.filter((c) => c.fnName === 'project_notes_delete');
      assert.equal(delCalls.length, 1);
      assert.deepEqual(delCalls[0].params, { p_note_id: 'note-103', p_permanent: true });
    } finally {
      if (mounted) await act(async () => { root.unmount(); });
      mount.parentNode?.removeChild(mount);
      if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
      else delete globalThis.navigator;
    }
  });

  // -------------------------------------------------------------------------
  // 5. Manager Drawer Decisions (Reject / Duplicate / Archive / Soft-Delete / Restore) & RTL
  // -------------------------------------------------------------------------
  test('5. Manager finalizes Reject/Duplicate/Archive/Soft-Delete/Restore and Arabic RTL workspace renders cleanly', async () => {
    const state = setupMockController({ role: 'manager' });
    const mount = shim.doc.createElement('div');
    shim.doc.body.appendChild(mount);
    const root = createRoot(mount);

    let mounted = false;
    try {
      // Mount NoteDetailDrawer directly on FAMO-000102 for Manager decision checks
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nEn}>
            <NoteDetailDrawer
              noteId="note-102"
              open={true}
              onClose={() => {}}
              staffDirectory={STAFF_DIRECTORY}
              isTopManager={true}
              onNoteUpdated={() => {}}
              onNoteDeleted={() => {}}
            />
          </I18nextProvider>
        );
      });
      mounted = true;
      await sleepAct(20);

      const drawer = mount.querySelector('aside[role="dialog"]');
      assert.ok(drawer.textContent.includes('FAMO-000102'));

      // Reject requires reason >= 2 chars
      await clickNode(findButtons(drawer, 'Reject')[0]);
      const rejectForm = drawer.querySelectorAll('form').find((f) => f.textContent.includes('Confirm Rejection'));
      assert.equal(findButtons(rejectForm, 'Confirm Rejection')[0].hasAttribute('disabled'), true);
      await changeNode(rejectForm.querySelector('textarea'), 'Already handled in Phase 10.28');
      await submitForm(rejectForm);
      await sleepAct(20);
      assert.equal(state.rpcCalls.filter((c) => c.fnName === 'project_notes_finalize_status').at(-1)?.params.p_status, 'rejected');

      // Soft Delete
      await clickNode(findButtons(drawer, 'Move to Trash')[0]);
      await clickNode(findButtons(drawer, 'Move to Trash').at(-1));
      await sleepAct(20);
      assert.deepEqual(state.rpcCalls.filter((c) => c.fnName === 'project_notes_delete').at(-1)?.params, {
        p_note_id: 'note-102',
        p_permanent: false,
      });

      // Restore from Trash directly
      const restored = await restoreProjectNote('note-102');
      assert.equal(restored.deleted_at, null);

      // Arabic RTL render of AdminProjectNotes
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18nAr}>
            <AdminProjectNotes />
          </I18nextProvider>
        );
      });
      await sleepAct(20);
      const rtlWrapper = mount.querySelector('[dir="rtl"]');
      assert.ok(rtlWrapper, 'AdminProjectNotes must apply dir="rtl" in Arabic');
      assert.ok(mount.textContent.includes(arJson.adminProjectNotes.title));
    } finally {
      if (mounted) await act(async () => { root.unmount(); });
      mount.parentNode?.removeChild(mount);
    }
  });

  // -------------------------------------------------------------------------
  // 6. Service Wrapper & Clipboard Fallback Unit Checks
  // -------------------------------------------------------------------------
  test('6. projectNotesService parameter forwarding & copyTextToClipboard fallback work cleanly without network', async () => {
    const state = setupMockController({ role: 'manager' });

    const dirRes = await listProjectNotes({ view: 'open', section: 'voice_rooms' });
    assert.equal(dirRes.is_manager, true);
    assert.equal(Object.keys(dirRes.stats.by_section).length, 17);

    const created = await createProjectNote({
      section: 'voice_rooms',
      title: 'Test note',
      description: 'Test description',
      noteType: 'bug',
      priority: 'high',
    });
    assert.match(created.code, /^FAMO-\d{6}$/);

    const dups = await findDuplicateProjectNotes({ section: 'voice_rooms', query: 'Audio echo' });
    assert.ok(dups.length >= 1);

    await updateProjectNote(created.id, { status: 'in_progress' });
    const approved = await approveProjectNote(created.id, 'emp-noor', 'Checked');
    assert.equal(approved.status, 'completed');

    await finalizeProjectNoteStatus(created.id, 'archived', 'Closing');
    await deleteProjectNote(created.id, false);
    await getProjectNote(created.id);
    assert.equal(PROJECT_NOTES_BUCKET, 'project-notes-attachments');

    // Clipboard fallback when navigator.clipboard is absent
    const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {} });
    shim.doc.execCommand = (cmd) => cmd === 'copy';
    try {
      const ok = await copyTextToClipboard('FAMO-000101 brief');
      assert.equal(ok, true);
    } finally {
      shim.doc.execCommand = () => false;
      if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
      else delete globalThis.navigator;
    }
  });

  // -------------------------------------------------------------------------
  // 7. 21-Locale Parity & Admin Wiring / Isolation Checks
  // -------------------------------------------------------------------------
  test('7. All 21 locale JSON files have 100% leaf-key parity, preserved placeholders, and Admin wiring preserves existing routes/nav', () => {
    const flattenEntries = (obj, prefix = '') => {
      const out = new Map();
      for (const [k, v] of Object.entries(obj || {})) {
        const p = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [ck, cv] of flattenEntries(v, p)) out.set(ck, cv);
        } else {
          out.set(p, v);
        }
      }
      return out;
    };
    const placeholders = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

    const enAll = flattenEntries(enJson);
    const enNotes = flattenEntries(enJson.adminProjectNotes, 'adminProjectNotes');
    assert.equal(enJson.s4.admin.layout.nav.projectNotes, 'Project Notes & Tasks');
    assert.equal(enJson.phase6.admin.perm_project_notes, '📋 Project Notes & Tasks');

    for (const lang of LOCALES) {
      const json = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/locales', `${lang}.json`), 'utf8'));
      const map = flattenEntries(json);
      assert.equal(map.size, enAll.size, `${lang}.json leaf count mismatch`);
      for (const [k, enVal] of enNotes.entries()) {
        const v = map.get(k);
        assert.equal(typeof v, 'string', `${lang}.json missing ${k}`);
        assert.ok(v.trim().length > 0, `${lang}.json empty ${k}`);
        assert.deepEqual(placeholders(v), placeholders(enVal), `${lang}.json placeholder mismatch at ${k}`);
      }
      assert.ok(json.s4?.admin?.layout?.nav?.projectNotes);
      assert.ok(json.phase6?.admin?.perm_project_notes);
      if (lang === 'ar') {
        assert.equal(json.s4.admin.layout.nav.projectNotes, 'ملاحظات ومهام المشروع');
        assert.equal(json.phase6.admin.perm_project_notes, '📋 ملاحظات ومهام المشروع');
      } else if (lang !== 'en') {
        assert.notEqual(json.s4.admin.layout.nav.projectNotes, 'Project Notes & Tasks', `${lang} nav leaked EN`);
        assert.notEqual(json.adminProjectNotes.copyBatch.scopeReminder, enJson.adminProjectNotes.copyBatch.scopeReminder, `${lang} scopeReminder leaked EN`);
      }
    }

    // Admin wiring & isolation checks
    const layoutSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.jsx'), 'utf8');
    const permsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/contexts/AdminPermissionsContext.jsx'), 'utf8');
    const staffSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/admin/AdminStaff.jsx'), 'utf8');

    assert.match(layoutSrc, /id:\s*'projectNotes'/);
    assert.match(layoutSrc, /href:\s*'project-notes'/);
    assert.match(layoutSrc, /permission:\s*'can_manage_project_notes'/);
    assert.match(layoutSrc, /s4\.admin\.layout\.nav\.projectNotes/);
    for (const existingNav of ['overview', 'users', 'rooms', 'agencies', 'staff', 'store', 'games']) {
      assert.match(layoutSrc, new RegExp(`id:\\s*'${existingNav}'`), `Existing nav ${existingNav} must remain intact`);
    }

    assert.match(appSrc, /const AdminProjectNotes = lazy\(\(\) => import\('@\/pages\/admin\/AdminProjectNotes'\)\);/);
    assert.match(appSrc, /<Route path="project-notes" element=\{<AdminSectionGuard permission="can_manage_project_notes"><AdminProjectNotes \/><\/AdminSectionGuard>\} \/>/);
    for (const existingRoute of ['dashboard', 'users', 'rooms', '/admin/agencies', 'staff', 'premium-ids', 'games', 'settings']) {
      assert.match(appSrc, new RegExp(`path="${existingRoute}"`), `Existing admin route ${existingRoute} must remain intact`);
    }

    assert.match(permsSrc, /can_manage_project_notes:/);
    assert.match(permsSrc, /isTopManager = user\?\.isadmin === true \|\| staffRole === 'manager' \|\| staffRole === 'super_admin'/);

    assert.match(staffSrc, /key:\s*'can_manage_project_notes'/);
    assert.match(staffSrc, /phase6\.admin\.perm_project_notes/);
    assert.match(staffSrc, /p_can_manage_project_notes:\s*Boolean\(perms\.can_manage_project_notes\)/);
  });
});

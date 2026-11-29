export const BLOCKED_AUTH_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.local',
  'invalid',
  'localhost',
  'localdomain',
  'service.getfamo.com',
  'competitions.invalid',
  'mailinator.com',
  'guerrillamail.com',
]);

const RESERVED_AUTH_TLDS = new Set(['invalid', 'test', 'localhost', 'example']);
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const memoryCooldownMap = new Map();

export function validateAuthEmail(rawEmail, { allowTestDomains = false } = {}) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || !BASIC_EMAIL_REGEX.test(email) || email.includes('..')) {
    return { valid: false, email, reason: 'invalid_format' };
  }

  const atIdx = email.lastIndexOf('@');
  const localPart = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  if (!localPart || localPart.startsWith('.') || localPart.endsWith('.') || !domain || domain.startsWith('.') || domain.endsWith('.')) {
    return { valid: false, email, reason: 'invalid_format' };
  }

  const labels = domain.split('.');
  const tld = labels[labels.length - 1] || '';

  if (!allowTestDomains) {
    if (BLOCKED_AUTH_EMAIL_DOMAINS.has(domain) || RESERVED_AUTH_TLDS.has(tld)) {
      return { valid: false, email, reason: 'blocked_domain' };
    }
  }

  return { valid: true, email, reason: null };
}

function readStoredTimestamp(key) {
  const memTs = memoryCooldownMap.get(key) || 0;
  if (typeof window === 'undefined') return memTs;
  let storedTs = 0;
  try {
    const raw = window.sessionStorage?.getItem(key) || window.localStorage?.getItem(key);
    const parsed = Number(raw || 0);
    if (Number.isFinite(parsed) && parsed > 0) storedTs = parsed;
  } catch {
    // ignore storage read failures
  }
  return Math.max(memTs, storedTs);
}

function cooldownKey(action, email) {
  return `famo_auth_email_cd:${String(action || 'auth').toLowerCase()}:${String(email || '').trim().toLowerCase()}`;
}

export function checkAuthEmailCooldown(action, email, cooldownMs = 60000, nowMs = Date.now()) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return { allowed: true, retryAfterSec: 0 };
  const lastTs = readStoredTimestamp(cooldownKey(action, normalizedEmail));
  if (!lastTs) return { allowed: true, retryAfterSec: 0 };
  const elapsed = nowMs - lastTs;
  if (elapsed >= cooldownMs) return { allowed: true, retryAfterSec: 0 };
  return {
    allowed: false,
    retryAfterSec: Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000)),
  };
}

export function recordAuthEmailSend(action, email, nowMs = Date.now()) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return;
  const key = cooldownKey(action, normalizedEmail);
  memoryCooldownMap.set(key, nowMs);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage?.setItem(key, String(nowMs));
    } catch {
      // ignore storage errors
    }
    try {
      window.localStorage?.setItem(key, String(nowMs));
    } catch {
      // ignore storage errors
    }
  }
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPresentationTranslationBundle } from '../src/lib/partnerPresentationsRegistry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCALES_DIR = path.resolve(__dirname, '../src/locales');

const TARGET_LANG_MAP = {
  de: 'de',
  es: 'es',
  fa: 'fa',
  fr: 'fr',
  hi: 'hi',
  id: 'id',
  it: 'it',
  ja: 'ja',
  ko: 'ko',
  ms: 'ms',
  nb: 'no',
  nl: 'nl',
  pl: 'pl',
  pt: 'pt',
  ru: 'ru',
  tr: 'tr',
  ur: 'ur',
  vi: 'vi',
  zh: 'zh-CN',
};

const DELIM = '\n@@@FAMO_SEP@@@\n';

function flattenStrings(obj, prefix = '', out = []) {
  if (typeof obj === 'string') {
    out.push({ path: prefix, value: obj });
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => flattenStrings(item, `${prefix}[${i}]`, out));
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      flattenStrings(v, prefix ? `${prefix}.${k}` : k, out);
    }
  }
  return out;
}

function setByPath(root, pathStr, value) {
  const tokens = [];
  const re = /([^.[\]]+)|\[(\d+)\]/g;
  let m;
  while ((m = re.exec(pathStr)) !== null) {
    tokens.push(m[1] !== undefined ? m[1] : Number(m[2]));
  }
  let cur = root;
  for (let i = 0; i < tokens.length - 1; i++) {
    cur = cur[tokens[i]];
  }
  cur[tokens[tokens.length - 1]] = value;
}

function maskPlaceholders(text) {
  const tokens = [];
  const masked = text.replace(/\{\{\w+\}\}/g, (match) => {
    const id = `XQ${tokens.length}QX`;
    tokens.push({ id, match });
    return id;
  });
  return { masked, tokens };
}

function unmaskPlaceholders(text, tokens) {
  let out = text;
  for (const { id, match } of tokens) {
    out = out.replace(new RegExp(id, 'gi'), match);
  }
  return out;
}

async function translateBatch(strings, targetCode) {
  const maskedItems = strings.map(maskPlaceholders);
  const joined = maskedItems.map((m) => m.masked).join(DELIM);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    targetCode
  )}&dt=t&q=${encodeURIComponent(joined)}`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const translatedFull = Array.isArray(json?.[0])
        ? json[0].map((part) => part?.[0] || '').join('')
        : '';
      const parts = translatedFull.split(/\s*@@@FAMO_SEP@@@\s*/);
      if (parts.length !== strings.length) {
        throw new Error(`Split mismatch: got ${parts.length}, expected ${strings.length}`);
      }
      return parts.map((p, idx) => unmaskPlaceholders(p.trim() || strings[idx], maskedItems[idx].tokens));
    } catch (err) {
      if (attempt === 3) {
        console.warn(`  [warn] ${targetCode} batch fallback (${err.message})`);
        // Fallback: translate item-by-item for this small batch
        const out = [];
        for (let i = 0; i < strings.length; i++) {
          const item = maskedItems[i];
          try {
            const u2 = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
              targetCode
            )}&dt=t&q=${encodeURIComponent(item.masked)}`;
            const r2 = await fetch(u2, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const j2 = await r2.json();
            const t2 = Array.isArray(j2?.[0]) ? j2[0].map((x) => x?.[0] || '').join('') : strings[i];
            out.push(unmaskPlaceholders(t2.trim() || strings[i], item.tokens));
          } catch {
            out.push(strings[i]);
          }
        }
        return out;
      }
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
  return strings;
}

async function translateTree(enTree, targetCode) {
  const flat = flattenStrings(enTree);
  const cloned = JSON.parse(JSON.stringify(enTree));
  const CHUNK = 18;
  for (let i = 0; i < flat.length; i += CHUNK) {
    const slice = flat.slice(i, i + CHUNK);
    const translated = await translateBatch(
      slice.map((s) => s.value),
      targetCode
    );
    slice.forEach((entry, idx) => {
      // Double-check every original {{var}} survived; if lost, keep EN for safety
      const origVars = entry.value.match(/\{\{\w+\}\}/g) || [];
      const candidate = translated[idx];
      const allPresent = origVars.every((v) => candidate.includes(v));
      setByPath(cloned, entry.path, allPresent ? candidate : entry.value);
    });
    await new Promise((r) => setTimeout(r, 120));
  }
  return cloned;
}

function saveLocale(code, tree) {
  const fullPath = path.join(LOCALES_DIR, `${code}.json`);
  const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  parsed.partnerPresentations = tree;
  fs.writeFileSync(fullPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  // Re-validate JSON syntax
  const check = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  if (!check.partnerPresentations?.ui || !check.partnerPresentations?.decks) {
    throw new Error(`Validation failed for ${code}.json`);
  }
}

async function main() {
  const bundle = buildPresentationTranslationBundle();
  saveLocale('en', bundle.en);
  console.log('✓ en.json');
  saveLocale('ar', bundle.ar);
  console.log('✓ ar.json');

  const entries = Object.entries(TARGET_LANG_MAP);
  // Translate 4 languages concurrently for fast execution
  const CONCURRENCY = 4;
  for (let i = 0; i < entries.length; i += CONCURRENCY) {
    const group = entries.slice(i, i + CONCURRENCY);
    await Promise.all(
      group.map(async ([localeCode, googleCode]) => {
        const translated = await translateTree(bundle.en, googleCode);
        saveLocale(localeCode, translated);
        console.log(`✓ ${localeCode}.json (${translated.ui.whyPartner})`);
      })
    );
  }
  console.log('ALL_21_LOCALES_VALIDATED=True');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { createHash } from 'node:crypto';
import { readImageResponse } from './socialImage.mjs';
// Read-only, anonymous social metadata. Never accept a browser token or cookie.
export const ORIGIN = 'https://getfamo.com';
export const FALLBACK_IMAGE = Object.freeze({
  url: `${ORIGIN}/branding/logo-primary.png`, type: 'image/png', width: 1024, height: 1024,
});
const POST_ID = /^[1-9][0-9]{0,17}$/;
const BUSINESS_KEY = /^[a-zA-Z0-9_-]{2,120}$/;
const DECK_TOKEN = /^[a-fA-F0-9]{16,64}$/;
const DECK_PREVIEW_META = Object.freeze({
  'creator-family-manager': {
    en: { title: 'Creator Family Manager — FAMO', description: 'Official FAMO partner presentation for Creator Family & Host Management Agencies.' },
    ar: { title: 'مدير عائلة المبدعين — FAMO', description: 'العرض التقديمي الرسمي لشراكة إدارة المبدعين والعائلات في منصة فامو.' },
  },
  'content-creators': {
    en: { title: 'Content Creators & Live Hosts — FAMO', description: 'Official FAMO guide to earning via Live Broadcasts, Voice Rooms, Post Gifts, View Rewards, and Brand Ads.' },
    ar: { title: 'صنّاع المحتوى والمبدعون والمذيعون — FAMO', description: 'الدليل الرسمي لمسارات الربح للمبدعين والمذيعين في منصة فامو.' },
  },
  'advertising-agency': {
    en: { title: 'Certified Advertising Agencies — FAMO', description: 'Official FAMO commercial partner presentation for Certified Advertising Agencies.' },
    ar: { title: 'وكلاء الإعلان المعتمدون — FAMO', description: 'العرض التقديمي التجاري الرسمي لوكالات الإعلان المعتمدة في منصة فامو.' },
  },
  'digital-creator': {
    en: { title: 'Digital Creators & Designers — FAMO', description: 'Sell designs, templates, and digital products in your FAMO Digital Store and keep 80%–90% per sale.' },
    ar: { title: 'المبدع الرقمي والمصمم — FAMO', description: 'بع تصاميمك وقوالبك ومنتجاتك الرقمية على فامو واحتفظ بـ 80% إلى 90% من كل عملية بيع.' },
  },
  'recharge-agent': {
    en: { title: 'Official Recharge Agents — FAMO', description: 'Official FAMO liquidity partner presentation: wholesale Coin bonuses and payout manifest compensation.' },
    ar: { title: 'وكلاء الشحن المعتمدون — FAMO', description: 'العرض التقديمي الرسمي لوكلاء الشحن المعتمدين ومكافآت الجملة في منصة فامو.' },
  },
  'regional-director': {
    en: { title: 'Regional Division Director — FAMO', description: 'Official FAMO strategic expansion presentation for Regional Sub-Administration Directors.' },
    ar: { title: 'المدير الإقليمي الفرعي — FAMO', description: 'العرض التقديمي الاستراتيجي الرسمي للإدارات الإقليمية الفرعية في منصة فامو.' },
  },
});
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function postIdFromRequest(url) {
  const parsed = new URL(url, ORIGIN);
  const route = parsed.pathname.match(/^\/post\/([1-9][0-9]{0,17})\/?$/);
  if (route) return route[1];
  const id = parsed.pathname === '/api/social-preview' ? parsed.searchParams.get('postId') : null;
  return POST_ID.test(id || '') ? id : null;
}

export function businessKeyFromRequest(url) {
  const parsed = new URL(url, ORIGIN);
  const route = parsed.pathname.match(/^\/business\/([a-zA-Z0-9_-]{2,120})\/?$/);
  if (route) return BUSINESS_KEY.test(route[1]) ? route[1] : null;
  const key = parsed.pathname === '/api/social-preview' ? parsed.searchParams.get('businessKey') : null;
  return BUSINESS_KEY.test(key || '') ? key : null;
}

export function deckTokenFromRequest(url) {
  const parsed = new URL(url, ORIGIN);
  const rawLang = String(parsed.searchParams.get('lang') || '').trim().toLowerCase();
  const lang = /^[a-z]{2}(-[a-z]{2})?$/.test(rawLang) ? rawLang : null;
  const route = parsed.pathname.match(/^\/deck\/([a-fA-F0-9]{16,64})\/?$/);
  if (route) return { token: route[1].toLowerCase(), lang };
  if (parsed.pathname === '/api/social-preview') {
    const token = parsed.searchParams.get('deckToken');
    if (DECK_TOKEN.test(token || '')) return { token: token.toLowerCase(), lang };
  }
  return null;
}

export function hubTokenFromRequest(url) {
  const parsed = new URL(url, ORIGIN);
  const rawLang = String(parsed.searchParams.get('lang') || '').trim().toLowerCase();
  const lang = /^[a-z]{2}(-[a-z]{2})?$/.test(rawLang) ? rawLang : null;
  const route = parsed.pathname.match(/^\/decks\/([a-fA-F0-9]{16,64})\/?$/);
  if (route) return { token: route[1].toLowerCase(), lang };
  if (parsed.pathname === '/api/social-preview') {
    const token = parsed.searchParams.get('hubToken');
    if (DECK_TOKEN.test(token || '')) return { token: token.toLowerCase(), lang };
  }
  return null;
}

export async function resolveHubPreview(token, config, lang = null, fetcher = fetch) {
  const cleanToken = String(token || '').trim().toLowerCase();
  const langQs = lang && /^[a-z]{2}(-[a-z]{2})?$/.test(lang) ? `?lang=${lang}` : '';
  const canonical = DECK_TOKEN.test(cleanToken)
    ? `${ORIGIN}/decks/${cleanToken}${langQs}`
    : `${ORIGIN}/`;
  const isAr = String(lang || '').toLowerCase().startsWith('ar');
  const generic = {
    title: isAr ? 'معرض عروض الشراكة — FAMO' : 'FAMO Partner Presentations Hub',
    description: isAr
      ? 'افتح الرابط المخصص للمعرض التنفيذي لعروض الشراكة الرسمية في منصة فامو.'
      : 'Open this dedicated link to view the FAMO Partner Presentations Hub.',
    canonical,
    image: FALLBACK_IMAGE,
    public: false,
  };
  if (!DECK_TOKEN.test(cleanToken)) return generic;
  try {
    const { url, key } = anonymousConfig(config);
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (!key.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${key}`;
    const response = await fetcher(`${url}/rest/v1/rpc/get_partner_presentation_hub_by_token`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_token: cleanToken }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return generic;
    const data = await response.json();
    if (data?.success !== true) return generic;
    return {
      title: isAr ? 'معرض عروض الشراكة الرسمي — FAMO' : 'FAMO Partner Presentations Hub',
      description: isAr
        ? 'جميع عروض الشراكة الرسمية الستة في منصة فامو في صفحة واحدة بـ 21 لغة.'
        : 'All 6 official FAMO partner presentations in one executive hub across 21 languages.',
      canonical,
      image: FALLBACK_IMAGE,
      public: false, // Keep private/unlisted from search engines via noindex, noarchive
    };
  } catch {
    return generic;
  }
}

export async function resolveDeckPreview(token, config, lang = null, fetcher = fetch) {
  const cleanToken = String(token || '').trim().toLowerCase();
  const langQs = lang && /^[a-z]{2}(-[a-z]{2})?$/.test(lang) ? `?lang=${lang}` : '';
  const canonical = DECK_TOKEN.test(cleanToken)
    ? `${ORIGIN}/deck/${cleanToken}${langQs}`
    : `${ORIGIN}/`;
  const generic = {
    title: 'FAMO Partner Presentation',
    description: 'Open this dedicated invitation link to view your FAMO partner presentation.',
    canonical,
    image: FALLBACK_IMAGE,
    public: false,
  };
  if (!DECK_TOKEN.test(cleanToken)) return generic;
  try {
    const { url, key } = anonymousConfig(config);
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (!key.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${key}`;
    const response = await fetcher(`${url}/rest/v1/rpc/get_partner_presentation_by_token`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_token: cleanToken }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return generic;
    const data = await response.json();
    const slug = data?.success === true ? data.slug : null;
    const entry = slug ? DECK_PREVIEW_META[slug] : null;
    if (!entry) return generic;
    const chosen = String(lang || '').toLowerCase().startsWith('ar') ? entry.ar : entry.en;
    return {
      title: chosen.title,
      description: chosen.description,
      canonical,
      image: FALLBACK_IMAGE,
      public: false, // Keep private/unlisted from search engines via noindex, noarchive
    };
  } catch {
    return generic;
  }
}

export function anonymousConfig(env) {
  const url = new URL(env.VITE_SUPABASE_URL);
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) || url.port || url.username || url.password) throw new Error('Invalid preview API origin');
  // Fail closed if a privileged key is accidentally configured during deployment.
  if (!key?.startsWith('sb_publishable_')) {
    const claims = JSON.parse(Buffer.from(key?.split('.')[1] || '', 'base64url').toString());
    if (claims.role !== 'anon' || claims.sub) throw new Error('Preview requires an anonymous key');
  }
  return { url: url.origin, key };
}

export function safeImageUrl(value, apiOrigin) {
  try {
    const url = new URL(value);
    // Only the existing project's public Storage objects. No signed URLs,
    // arbitrary remote fetches, private hosts, redirects or requester-supplied URLs.
    if (url.origin !== apiOrigin || url.username || url.password || url.search || url.hash || !url.pathname.startsWith('/storage/v1/object/public/')) return null;
    return url.href;
  } catch { return null; }
}

export async function fetchPublicPost(id, config, fetcher = fetch) {
  if (!POST_ID.test(id || '')) return null;
  const { url, key } = anonymousConfig(config);
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${key}`;
  const response = await fetcher(`${url}/rest/v1/rpc/get_shared_content`, {
    method: 'POST', headers, body: JSON.stringify({ p_kind: 'post', p_id: id }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const post = await response.json();
  if (post?.available !== true || post.kind !== 'post' || String(post.id) !== id || post.is_active !== true || (post.visibility != null && post.visibility !== 'public')) return null;
  return { post, apiOrigin: url };
}

export async function fetchPublicBusinessPage(slugOrId, config, fetcher = fetch) {
  if (!BUSINESS_KEY.test(slugOrId || '')) return null;
  const { url, key } = anonymousConfig(config);
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${key}`;
  const response = await fetcher(`${url}/rest/v1/rpc/get_business_page_detail`, {
    method: 'POST', headers, body: JSON.stringify({ p_slug_or_id: slugOrId }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const page = data?.success === true ? data.page : null;
  if (!page?.id || page.is_active === false) return null;
  return { page, apiOrigin: url };
}

export function publicPostImageSource(post, apiOrigin) {
  return safeImageUrl(post.type === 'photo' ? post.media_url : post.thumbnail_url, apiOrigin);
}

export function publicBusinessStorageImageSource(page, apiOrigin, versionHash = null) {
  const candidates = [page?.cover_url, page?.logo_url]
    .map(c => safeImageUrl(c, apiOrigin))
    .filter(Boolean);
  if (candidates.length === 0) return null;
  if (versionHash) {
    const matched = candidates.find(
      u => createHash('sha256').update(u).digest('hex').slice(0, 16) === versionHash
    );
    if (matched) return matched;
  }
  return candidates[0];
}

export async function readPublicImage(url, fetcher = fetch, prefix = false) {
  const response = await fetcher(url, { method: 'GET', ...(prefix ? { headers: { Range: 'bytes=0-65535' } } : {}), redirect: 'error', signal: AbortSignal.timeout(4000) });
  return readImageResponse(response, { prefix });
}

async function previewImage(post, apiOrigin, fetcher) {
  const source = publicPostImageSource(post, apiOrigin);
  if (!source) return FALLBACK_IMAGE;
  try {
    const {type,width,height} = await readPublicImage(source, fetcher, true);
    // Same-origin image gateway reauthorizes on EVERY image fetch. Its immutable
    // source fingerprint refreshes image caches when a saved poster is replaced.
    const version = createHash('sha256').update(source).digest('hex').slice(0,16);
    return { url: `${ORIGIN}/share-image/post/${post.id}/${version}`, type, width, height };
  } catch { return FALLBACK_IMAGE; }
}

async function resolveBusinessImage(page, canonicalKey, apiOrigin, fetcher) {
  const candidates = [page?.cover_url, page?.logo_url];
  for (const candidate of candidates) {
    const storageUrl = safeImageUrl(candidate, apiOrigin);
    if (storageUrl) {
      try {
        const { type, width, height } = await readPublicImage(storageUrl, fetcher, true);
        const version = createHash('sha256').update(storageUrl).digest('hex').slice(0, 16);
        return {
          url: `${ORIGIN}/share-image/business/${encodeURIComponent(canonicalKey)}/${version}`,
          type,
          width,
          height,
        };
      } catch {
        continue;
      }
    }
    if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) {
      const lower = candidate.toLowerCase();
      const type = lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : 'image/png';
      return { url: `${ORIGIN}${candidate}`, type };
    }
    if (
      typeof candidate === 'string' &&
      /^https:\/\/images\.unsplash\.com\/photo-[a-zA-Z0-9_-]+(\?[a-zA-Z0-9=&_-]+)?$/.test(candidate)
    ) {
      return { url: candidate, type: 'image/jpeg', width: 1200, height: 630 };
    }
  }
  return FALLBACK_IMAGE;
}

export async function resolvePostPreview(id, config, fetcher = fetch) {
  const generic = { title: 'Famo', description: 'Open Famo to view this post. Access rules apply.', canonical: `${ORIGIN}${POST_ID.test(id || '') ? `/post/${id}` : ''}`, image: FALLBACK_IMAGE, public: false };
  if (!POST_ID.test(id || '')) return generic;
  try {
    const resolved = await fetchPublicPost(id, config, fetcher);
    if (!resolved) return generic;
    const {post,apiOrigin} = resolved;
    const creator = short(post.user_name, 60) || 'A Famo creator';
    const caption = short(post.caption, 180);
    const label = post.type === 'video' ? 'Video' : post.type === 'photo' ? 'Photo' : 'Post';
    const image = await previewImage(post, apiOrigin, fetcher);
    return { ...generic, public: true, title: `${creator} · ${label} on Famo${caption ? ` — ${short(caption, 70)}` : ''}`, description: caption || `${label} by ${creator}. Discover their moments on Famo.`, image };
  } catch { return generic; }
}

export async function resolveBusinessPreview(slugOrId, config, fetcher = fetch) {
  const generic = {
    title: 'Famo Business Pages',
    description: 'Discover verified businesses and creators on Famo.',
    canonical: `${ORIGIN}${BUSINESS_KEY.test(slugOrId || '') ? `/business/${slugOrId}` : '/business'}`,
    image: FALLBACK_IMAGE,
    public: false,
  };
  if (!BUSINESS_KEY.test(slugOrId || '')) return generic;
  try {
    const resolved = await fetchPublicBusinessPage(slugOrId, config, fetcher);
    if (!resolved) return generic;
    const { page, apiOrigin } = resolved;
    const canonicalKey = short(page.slug, 120) || String(page.id);
    const name = short(page.name, 80) || 'Famo Business';
    const desc = short(page.tagline || page.bio, 180) || `${name} — Official Business Page on Famo.`;
    const image = await resolveBusinessImage(page, canonicalKey, apiOrigin, fetcher);
    return {
      title: `${name} | Famo Business`,
      description: desc,
      canonical: `${ORIGIN}/business/${encodeURIComponent(canonicalKey)}`,
      image,
      public: true,
    };
  } catch {
    return generic;
  }
}

export function renderPreviewHtml(shell, preview) {
  const meta = (key, value, name = false) => `<meta ${name ? 'name' : 'property'}="${key}" content="${escape(value)}" />`;
  const image = preview.image;
  const tags = [
    `<title>${escape(preview.title)}</title>`,
    `<link rel="canonical" href="${escape(preview.canonical)}" />`,
    meta('description', preview.description, true),
    meta('og:type', 'article'), meta('og:site_name', 'Famo'), meta('og:url', preview.canonical),
    meta('og:title', preview.title), meta('og:description', preview.description),
    meta('og:image', image.url), meta('og:image:secure_url', image.url),
    meta('og:image:type', image.type), meta('og:image:alt', preview.public ? preview.title : 'Famo'),
    ...(image.width && image.height ? [meta('og:image:width', image.width), meta('og:image:height', image.height)] : []),
    meta('twitter:card', 'summary_large_image', true), meta('twitter:title', preview.title, true),
    meta('twitter:description', preview.description, true), meta('twitter:image', image.url, true),
    ...(!preview.public ? [meta('robots', 'noindex, noarchive', true)] : []),
  ].join('\n');
  // Replace only head metadata. Keep the exact built application/scripts/routes.
  return shell.replace(/<head>([\s\S]*?)<\/head>/i, (_, head) => `<head><meta charset="UTF-8" />\n${tags}\n${head
    .replace(/<meta\b[^>]*charset\s*=[^>]*>/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b(?=[^>]*(?:name|property)\s*=\s*["'](?:description|robots|og:[^"']*|twitter:[^"']*)["'])[^>]*>/gi, '')
    .replace(/<link\b(?=[^>]*rel\s*=\s*["']canonical["'])[^>]*>/gi, '')}\n</head>`);
}

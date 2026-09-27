import { createHash } from 'node:crypto';
import { readImageResponse } from './socialImage.mjs';
// Read-only, anonymous social metadata. Never accept a browser token or cookie.
export const ORIGIN = 'https://getfamo.com';
export const FALLBACK_IMAGE = Object.freeze({
  url: `${ORIGIN}/branding/logo-primary.png`, type: 'image/png', width: 1024, height: 1024,
});
const POST_ID = /^[1-9][0-9]{0,17}$/;
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function postIdFromRequest(url) {
  const parsed = new URL(url, ORIGIN);
  const route = parsed.pathname.match(/^\/post\/([1-9][0-9]{0,17})\/?$/);
  if (route) return route[1];
  const id = parsed.pathname === '/api/social-preview' ? parsed.searchParams.get('postId') : null;
  return POST_ID.test(id || '') ? id : null;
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

export function publicPostImageSource(post, apiOrigin) {
  return safeImageUrl(post.type === 'photo' ? post.media_url : post.thumbnail_url, apiOrigin);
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

// Future content types can supply another public-only resolver and the same
// metadata renderer. No room/session/Live metadata is enabled by this release.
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

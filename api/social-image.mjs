import { readFileSync } from 'node:fs';
import {
  fetchPublicBusinessPage,
  fetchPublicPost,
  publicBusinessStorageImageSource,
  publicPostImageSource,
  readPublicImage,
} from '../server/socialPreview.mjs';

const fallback = readFileSync(new URL('../public/branding/logo-primary.png', import.meta.url));

export default async function handler(req, res) {
  // Never relay Storage's X-Robots-Tag:none, cookies or CDN headers.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end();
    return;
  }

  let bytes = fallback;
  let type = 'image/png';
  let isPublicBusiness = false;

  try {
    const request = new URL(req.url, 'https://getfamo.com');
    const bizMatch = request.pathname.match(
      /^\/share-image\/business\/([a-zA-Z0-9_-]{2,120})\/([a-f0-9]{16})$/
    );
    const bizKey =
      bizMatch?.[1] ||
      (request.pathname === '/api/social-image'
        ? request.searchParams.get('businessKey')
        : null);
    const bizVersion =
      bizMatch?.[2] ||
      (request.pathname === '/api/social-image' ? request.searchParams.get('v') : null);

    if (bizKey) {
      isPublicBusiness = true;
      const resolved = await fetchPublicBusinessPage(bizKey, process.env);
      const source =
        resolved &&
        publicBusinessStorageImageSource(resolved.page, resolved.apiOrigin, bizVersion);
      if (source) {
        ({ bytes, type } = await readPublicImage(source));
      }
    } else {
      const route = request.pathname.match(
        /^\/share-image\/post\/([1-9][0-9]{0,17})\/[a-f0-9]{16}$/
      );
      const id =
        route?.[1] ||
        (request.pathname === '/api/social-image'
          ? request.searchParams.get('postId')
          : null);
      const resolved = await fetchPublicPost(id, process.env);
      const source = resolved && publicPostImageSource(resolved.post, resolved.apiOrigin);
      if (source) {
        ({ bytes, type } = await readPublicImage(source));
      }
    }
  } catch {
    /* Fail closed: protected/unavailable images fall back cleanly to Famo mark. */
  }

  if (isPublicBusiness) {
    res.setHeader('Cache-Control', 'public, max-age=300');
  } else {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', String(bytes.length));
  res.end(req.method === 'HEAD' ? undefined : bytes);
}

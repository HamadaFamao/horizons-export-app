import { readFileSync } from 'node:fs';
import {
  businessKeyFromRequest,
  deckTokenFromRequest,
  hubTokenFromRequest,
  postIdFromRequest,
  resolveBusinessPreview,
  resolveDeckPreview,
  resolveHubPreview,
  resolvePostPreview,
  renderPreviewHtml,
} from '../server/socialPreview.mjs';

// Packaged together with the SAME deployment's Vite shell, never fetched from
// Production (which might already point at a different frontend release).
const shell = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD'); res.statusCode = 405; res.end(); return;
  }
  const hubReq = hubTokenFromRequest(req.url);
  const deckReq = hubReq ? null : deckTokenFromRequest(req.url);
  const bizKey = hubReq || deckReq ? null : businessKeyFromRequest(req.url);
  const preview = hubReq
    ? await resolveHubPreview(hubReq.token, process.env, hubReq.lang)
    : deckReq
      ? await resolveDeckPreview(deckReq.token, process.env, deckReq.lang)
      : bizKey
        ? await resolveBusinessPreview(bizKey, process.env)
        : await resolvePostPreview(postIdFromRequest(req.url), process.env);
  res.statusCode = 200;
  res.end(req.method === 'HEAD' ? undefined : renderPreviewHtml(shell, preview));
}

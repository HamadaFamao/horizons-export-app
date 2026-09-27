import { readFileSync } from 'node:fs';
import { fetchPublicPost, publicPostImageSource, readPublicImage } from '../server/socialPreview.mjs';
const fallback = readFileSync(new URL('../public/branding/logo-primary.png', import.meta.url));
export default async function handler(req,res) {
  // Never relay Storage's X-Robots-Tag:none, cookies or CDN headers. No redirect
  // to Storage, and no browser credentials or caller-supplied source URL.
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control','no-store');
  res.setHeader('Vercel-CDN-Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');res.statusCode=405;res.end();return;}
  let bytes=fallback,type='image/png';
  try{
    const request=new URL(req.url,'https://getfamo.com');
    const route=request.pathname.match(/^\/share-image\/post\/([1-9][0-9]{0,17})\/[a-f0-9]{16}$/);
    const id=route?.[1]||(request.pathname==='/api/social-image'?request.searchParams.get('postId'):null);
    const resolved=await fetchPublicPost(id,process.env);
    const source=resolved&&publicPostImageSource(resolved.post,resolved.apiOrigin);
    if(source)({bytes,type}=await readPublicImage(source));
  }catch{ /* Fail closed: protected/unavailable images have the same safe fallback. */ }
  res.statusCode=200;res.setHeader('Content-Type',type);res.setHeader('Content-Length',String(bytes.length));
  res.end(req.method==='HEAD'?undefined:bytes);
}

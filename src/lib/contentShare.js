const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const number = /^[1-9][0-9]*$/;
const routes = { post: 'post', room: 'rooms', studio: 'creator/session', profile: 'user', live: 'live', business: 'business', crush: 'crush' };
const titles = { post: 'Famo post', room: 'Famo room', studio: 'Famo Podcast invitation', profile: 'Famo profile', live: 'Famo Live', business: 'Famo Business Page', crush: 'Famo Pulse · نبض فامو' };
export function sharePath(content) {
  if (content?.kind === 'crush') {
    const params = new URLSearchParams();
    const cleanCardId = String(content?.cardId || '').trim();
    const cleanRef = String(content?.refCode || '').trim().toUpperCase();
    if (uuid.test(cleanCardId)) params.set('card', cleanCardId);
    if (cleanRef) params.set('ref', cleanRef);
    const qs = params.toString();
    return qs ? `/crush?${qs}` : '/crush';
  }
  const id=String(content?.id || '');
  if (!routes[content?.kind] || !(number.test(id) || uuid.test(id)) || (['studio','live','business'].includes(content.kind)&&!uuid.test(id))) return null;
  return `/${routes[content.kind]}/${id}`;
}
export function shareText(content, origin) {
  const path=sharePath(content);
  const label=content?.kind === 'crush' && content?.title ? String(content.title) : titles[content?.kind];
  return path ? `${label}\n${origin}${path}` : null;
}
// Native share targets combine text and url themselves. Never embed the URL twice.
export function externalSharePayload(content, origin) {
  const path = sharePath(content);
  const label = content?.kind === 'crush' && content?.title ? String(content.title) : titles[content?.kind];
  return path ? { text: label, url: `${origin}${path}` } : null;
}
export function internalSharePath(value, origin) {
  try {
    const url=new URL(value);
    if (url.origin!==origin && url.origin!=='https://getfamo.com') return null;
    if (url.username||url.password||url.search||url.hash) return null;
    if (url.pathname.startsWith('/partner-offer/')) {
      const token = url.pathname.slice('/partner-offer/'.length).replace(/\/+$/, '');
      if (/^[a-f0-9]{16,128}$/i.test(token)) return `/partner-offer/${token}`;
    }
    if (['/recharge-agent/withdrawals', '/recharge-agent', '/admin/withdrawals', '/wallet'].includes(url.pathname)) {
      return url.pathname;
    }
    for (const [kind, route] of Object.entries(routes)) {
      if(url.pathname.startsWith(`/${route}/`)) {
        const rawId = url.pathname.slice(route.length + 2).replace(/\/+$/, '');
        if (kind === 'business' && /^[a-zA-Z0-9_-]{2,120}$/.test(rawId)) return `/business/${rawId}`;
        const content={kind,id:rawId};
        if(sharePath(content)===url.pathname)return url.pathname;
      }
    }
  } catch { /* ordinary message text */ }
  return null;
}

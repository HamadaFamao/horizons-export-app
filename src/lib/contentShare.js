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
    if (url.origin!==origin && url.origin!=='https://getfamo.com' && url.origin!=='https://www.getfamo.com') return null;
    if (url.username||url.password) return null;
    if (url.pathname.startsWith('/deck/')) {
      const token = url.pathname.slice('/deck/'.length).replace(/\/+$/, '');
      if (/^[a-fA-F0-9]{16,64}$/.test(token)) {
        const lang = url.searchParams.get('lang');
        const qs = lang && /^[a-z]{2}(-[a-z]{2})?$/i.test(lang) ? `?lang=${lang.toLowerCase()}` : '';
        return `/deck/${token.toLowerCase()}${qs}`;
      }
      return null;
    }
    if (url.pathname.startsWith('/decks/')) {
      const token = url.pathname.slice('/decks/'.length).replace(/\/+$/, '');
      if (/^[a-fA-F0-9]{16,64}$/.test(token)) {
        const lang = url.searchParams.get('lang');
        const qs = lang && /^[a-z]{2}(-[a-z]{2})?$/i.test(lang) ? `?lang=${lang.toLowerCase()}` : '';
        return `/decks/${token.toLowerCase()}${qs}`;
      }
      return null;
    }
    if (url.pathname === '/presentations' || url.pathname === '/presentations/') {
      const lang = url.searchParams.get('lang');
      const qs = lang && /^[a-z]{2}(-[a-z]{2})?$/i.test(lang) ? `?lang=${lang.toLowerCase()}` : '';
      return `/presentations${qs}`;
    }
    if (url.pathname.startsWith('/presentations/')) {
      const slug = url.pathname.slice('/presentations/'.length).replace(/\/+$/, '');
      if (/^[a-z0-9-]{2,64}$/.test(slug)) {
        const lang = url.searchParams.get('lang');
        const qs = lang && /^[a-z]{2}(-[a-z]{2})?$/i.test(lang) ? `?lang=${lang.toLowerCase()}` : '';
        return `/presentations/${encodeURIComponent(slug)}${qs}`;
      }
      return null;
    }
    if (url.pathname.startsWith('/ad-agency/apply/')) {
      const code = url.pathname.slice('/ad-agency/apply/'.length).replace(/\/+$/, '');
      if (/^[a-zA-Z0-9_-]{2,40}$/.test(code)) {
        const by = url.searchParams.get('by');
        const qs = by && /^\d+$/.test(by) ? `?by=${encodeURIComponent(by)}` : '';
        return `/ad-agency/apply/${encodeURIComponent(code)}${qs}`;
      }
      return null;
    }
    if (url.pathname.startsWith('/ad-agency/offers/')) {
      const code = url.pathname.slice('/ad-agency/offers/'.length).replace(/\/+$/, '');
      if (/^[a-zA-Z0-9_-]{2,64}$/.test(code)) {
        return `/ad-agency/offers/${encodeURIComponent(code)}`;
      }
      return null;
    }
    if (url.pathname === '/ads' && url.searchParams.get('tab') === 'delegations') {
      const delegate = url.searchParams.get('delegate');
      const ref = url.searchParams.get('ref');
      const params = new URLSearchParams({ tab: 'delegations' });
      if (delegate && /^[a-zA-Z0-9_-]{8,128}$/.test(delegate)) params.set('delegate', delegate);
      if (ref && /^[a-zA-Z0-9_-]{2,40}$/.test(ref)) params.set('ref', ref);
      return `/ads?${params.toString()}`;
    }
    if (url.pathname === '/profile' && url.searchParams.get('space') === 'family-hq') {
      const safeHash = /^#[a-zA-Z0-9_-]{1,64}$/.test(url.hash) ? url.hash : '';
      return `/profile?space=family-hq${safeHash}`;
    }
    if (url.search||url.hash) return null;
    if (url.pathname.startsWith('/partner-offer/')) {
      const token = url.pathname.slice('/partner-offer/'.length).replace(/\/+$/, '');
      if (/^[a-f0-9]{16,128}$/i.test(token)) return `/partner-offer/${token}`;
    }
    if (['/recharge-agent/withdrawals', '/recharge-agent', '/admin/withdrawals', '/wallet', '/messages/invitations', '/partner/division'].includes(url.pathname)) {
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

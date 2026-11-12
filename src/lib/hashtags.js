// Validated tags only; no user-authored regex or SQL. Keep display text intact.
export function hashtagName(value){const tag=String(value||'').replace(/^#/,'').normalize('NFC');if(!/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]{0,49}$/u.test(tag))throw Error('Invalid hashtag');return tag;}
export function hashtagPattern(value){const tag=hashtagName(value);const pattern=[...tag].map(c=>{const d=c.normalize('NFD');return c===d?c:'('+c+'|'+d+')';}).join('');return '(^|[[:space:]])#'+pattern+'($|[^[:alnum:]_\u0300-\u036f])';}
export const hashtagHref=value=>'/hashtags/'+encodeURIComponent(hashtagName(value));

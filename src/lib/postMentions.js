// Draft tokens only. No profile resolution, notification or private-data lookup.
export function draftMentions(text = '') {
  return [...String(text).matchAll(/(^|\s)@([\p{L}\p{N}_]{1,40})(?=\s|[.,!?،؟]|$)/gu)]
    .map(match=>({label:match[2],start:match.index+match[1].length,end:match.index+match[0].length}));
}

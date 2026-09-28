// Presentation rollout only; server QA/access checks remain authoritative.
const accounts = new Set([110966,200150,200151,200152,200154,200163,200164,200521]);
export function liveQaPresentation(profileId) {
 return accounts.has(Number(profileId));
}

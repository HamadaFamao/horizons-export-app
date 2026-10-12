# Competition identities — local consumer ready, Security source not connected

Scope: 2026-10-12, local only. This is a consumer interface and dependency report, **not an approved Security contract or migration**.

## What the review established

- `src/lib/socialIdentity.js` references `social_identities_v1`, but this worktree contains no installed implementation. The disposable database restored from the accepted Gift/Staff baseline also contains zero public functions with that name.
- The accepted Phase 4 `v_user_profile_public` filters through `quality_can_read_profile`. Its definition does not compose bilateral blocks and the complete profile privacy settings. Selecting name/avatar from it through the privileged Competition pool would not establish the requested privacy authority.
- Existing `famo_private.connections_allowed(a,b)` rejects missing/blocked profiles and blocks in either direction. That is a connection guard, not proof that every profile field or media URL may be disclosed.
- Read-only inspection of the primary checkout found `docs/security-review/task3b/backend-implementation-plan.md`, dated September 8. It explicitly supersedes the old 14-section candidate and says not to run it or activate flags. The proposed interface covers 18 sections and hidden identities. These are historical review files, not evidence of current Production installation.
- No Cloud catalog was queried. No old candidate, privacy flag, RLS substitute or fabricated identity RPC was installed.

## Exact dependency before a real source can be connected

Security must approve and provide a bounded **current-viewer identity projection** (potentially a reviewed `social_identities_v1` implementation or a competition-scoped reader):

1. Derive the viewer from the verified session on the server, with actual session/account eligibility checks. A browser's `viewerId` is only response binding, never authorization.
2. Compose the approved profile-disclosure policy, quality gate, blocks in both directions, account bans and deletion/soft-deletion semantics. No Competition-specific Staff exception or new privacy policy is invented here.
3. Return only permitted name/avatar fields for the supplied participant IDs. Hidden, absent, banned and deleted identities must share the same opaque output. No email, wallet, location, presence, profile navigation target, private settings or denial reason.
4. Read identity at request time, including for frozen/history rankings. Never store identity inside the immutable Gift/score/result records and never filter a scoring row because its profile cannot be disclosed.
5. Approve the avatar delivery origin/path, access checks, cache/expiry and withdrawal behavior. Existing public URLs cannot be made private merely by hiding the row. There is no new Storage bucket, proxy, signed URL generator or media migration in this change.
6. Define revocation/freshness guarantees and validate multi-account API/media behavior before connecting the source. The consumer's 30-second display lifetime is not a server privacy guarantee or a way to revoke already downloaded media.

Required changes are limited initially to that Security-owned reader/media contract and its reviewed host binding. **None were executed.** No Gift function, accepted timestamp path, Staff guard, session bridge, AuthContext, VIP authority, SQL migration, ACL or RLS policy was changed.

## Consumer boundary implemented now

`CompetitionReadSession` accepts an explicitly supplied `identitySource`; default is null. No environment flag, localStorage toggle, URL switch, raw-profile fallback or automatic RPC discovery exists.

The source object is bound by its caller to the current session:
```js
{
  viewerId,                 // response consistency only
  avatarOrigins: [],        // explicitly approved HTTPS origins, empty by default
  read(ids, { signal })     // server implementation must use verified Auth itself
}
```

The normalized response is:
```js
{
  available: true,
  viewer_id: "<current verified viewer>",
  identities: [
    { user_id: "<requested ID>", visible: true, display_name: "...", avatar_url: "..." }
  ]
}
```

Omitted entries or entries without `visible: true` render the same anonymous competitor. The adapter receives only Top 50 plus own rank (at most 51 unique IDs); it rejects foreign IDs, duplicate identities, a different viewer and malformed responses. Only display name and an allowed avatar URL survive normalization.

The local reserved path `/competition-identity-media/<asset>.<ext>` is accepted by the consumer. **There is no real handler for it**; the browser harness serves synthetic artwork under that path. HTTPS media needs an explicitly approved origin. Other origins, protocol-relative URLs, script/data URLs, credentials and unsafe relative paths are refused. Images use `referrerPolicy="no-referrer"`; broken images revert to a letter.

The source has a 4-second response budget and uses AbortSignal. A late completion cannot update an aborted account/token/mode read. 401/403 from a future source goes through the existing owner-scoped denial handler. Other source failures keep scores and replace identities with placeholders.

Personal details are hidden while refreshing, on read failure, when the page is hidden or when their local 30-second lifetime expires. Closed rankings continue polling when a live identity source is supplied. This limits stale presentation; it does not claim instantaneous server revocation.

## Evidence boundaries

The real local HTTP endpoint remains anonymous. The separate `tests/competitions/identity-preview` supplies explicit synthetic decisions to test the consumer and labels them visibly. It does not emulate a privacy database, install permissive functions or claim the decisions were authorized by Security.

The browser suite separately checks the real existing connection/block guard, synthetic profile-row deletion retaining scores, actual Auth token/account changes and the actual read eligibility guard. Those checks are distinct from the simulated identity visibility decisions.

Source references: [Supabase RLS and view behavior](https://supabase.com/docs/guides/database/postgres/row-level-security). The [changelog](https://supabase.com/changelog) was reviewed before implementation; evidence uses pinned local versions.

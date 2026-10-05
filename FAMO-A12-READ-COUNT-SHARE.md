# FAMO SECURITY — A12 READ/COUNT + NO-RECORDING SHARE SUCCESSOR

Local candidate only. Production is not changed by this task.

## Accepted contract and baseline

External/native/copy share is a user action, not delivery/view evidence. The PostCard recording callback is removed. No add_post_share RPC or direct share INSERT is introduced. Historical post_shares data is neither deleted nor backfilled. Existing legacy aggregate share_count fields remain untouched for compatibility and may still arrive in UserWall RPC results; this frontend no longer directly queries post_shares and does not present a share metric.

Frontend parent: 8863dc04c9144af3b0db7fd101acbb9502c2dfe4 (accepted Production frontend). DB test fixture: 808bd66d0d5b5940433cf4c90f1238235bc4356a (accepted deployed A12 mutation successor). The local retained post-A12 deployment snapshot has ledger 138/latest 20261005094738. This is retained verified evidence, not a new Cloud preflight during this local task.

## Reader and privacy boundary

get_post_engagement_counts(bigint[]) accepts at most 100 input IDs. It returns only post_id, like_count and active comment_count (including replies). It uses the existing shared_post_visible contract for every post. Missing, inactive or unauthorized posts are omitted; duplicate IDs return one row. NULL/empty input returns no rows. Oversized input is rejected. No supplied user ID controls authority.

The postgres-owned stable SECURITY DEFINER reader has an empty search_path, fully qualified relations/helper, no dynamic SQL, explicit anon/authenticated/service_role EXECUTE and no PUBLIC EXECUTE. Its only intentional privilege elevation is computing totals without exposing engagement rows. Own-like state is still read under the user's existing row policy.

The closure migration removes ordinary SELECT on post_shares and its permissive SELECT policy. It preserves server access, columns, mutation grants/policies, constraints, defaults, RLS and historical rows. This does not add a user-facing recording path or claim all legacy trusted writers have been removed.

Comment thread policies/queries and installed add_post_comment/toggle_post_like bodies/authority are unchanged. The existing profile/connection/post-visibility contract remains unchanged; no new private-profile rule is inferred.

## Frontend scope

- Home: existing posts query filters, before/postId handling, ordering, range and hasMore remain. Engagement embeds are replaced with the count-only batch. Save/Gift behavior remains unchanged.
- PostPage and ProfileCollection: real like/comment totals replace synthetic zeros; own-like comes from the separate own-row query.
- Collection offset advances by consumed source IDs, so an omitted/unavailable post does not repeat the page.
- PostCard: removes the broken share callback, synchronizes refreshed like/comment props, and refreshes the confirmed comment count after successful comment/reply creation. Count fetch failure retains the last confirmed display rather than inventing a count.
- UserWall already receives totals from get_user_posts; no RPC rewrite or profile consumer redesign.

The existing v_posts_with_stats and profile aggregate RPCs are not rewritten. No Gift sum/economy correction is part of this work. Existing save/Gift defaults in standalone/collection adapters are outside this likes/comments slice.

## Required future rollout — separate approval

1. Fresh complete Cloud predecessor/ledger/preservation check; stop on drift. Apply only the additive read-count migration. Verify reader definition/ACL/visibility/count results and old Home compatibility.
2. Build/deploy the exact paired frontend using validated Production public inputs. Verify source/artifact parity, Home filters/pagination, total vs own-like, PostPage/Collection counts, comments and all share outcomes. No sharing action may call add_post_share or write post_shares.
3. Require frontend reload/re-entry for old cached clients. Apply only share-read closure after the frontend gate passes. Verify ordinary row denial, trusted access and historical row fingerprints. Old clients querying embedded post_shares may fail closed after this point; this candidate does not promise transparent compatibility for indefinitely cached code.
4. Verify all original A12 mutation authority and unrelated security/economy definitions remain exact. Stop.

Both SQL files carry exact scoped table/dependency guards. The second additionally requires the exact reader body/security contract. They must not be blindly db-pushed alongside other pending migrations in this source lineage.

Before step 3, a frontend rollback can use the previous frontend while the additive reader remains unused. After step 3, do not regrant broad share SELECT or restore the old incompatible frontend: stop and use reviewed forward repair.

## Acceptance and preservation

tests/a12-read-count/database.mjs composes the unchanged accepted local suites through A12 mutation, then applies/tests this successor in disposable loopback PostgreSQL. It requires A12_FIXTURE_ROOT at the exact accepted commit and PSQL_PATH. Set CAUTH1_FIXTURE=cloud for the retained Cloud-shaped chain. No Cloud credentials are used.

The added suite proves aggregate privacy/visibility, total-vs-own likes, active comments, input bounds, guard rejection, ordinary share-read denial, trusted share access, exact installed function preservation, unrelated policy/relation/trigger preservation and unchanged catalog/data. The frontend helper and actual Home adapter use synthetic clients; the browser test uses real share-handler source with fake native/clipboard APIs and blocks external network at 320/390/1366.

No physical-device acceptance, real share delivery, new Cloud acceptance or deployment-ready release artifact is claimed. The canonical local build checks compilation only; future Production inputs/parity still require their own gate.

No A11, profile hardening, private-profile, Storage, pg_net, C2, LiveKit, Voice issuance, Fix D, settlement or provider work. A12 mutation remains preserved. Full Cloud closure is not claimed by a local checkpoint.

Final verified results and source hashes are in tests/a12-read-count/results.json. Commit/tag identity is recorded in the external handoff report to avoid self-referential hashes.

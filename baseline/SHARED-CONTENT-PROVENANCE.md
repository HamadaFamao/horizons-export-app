# Shared Content migration — provenance established

Canonical executable source: supabase/migrations/20260916022052_shared_content_messages.sql with original $$ delimiters.

SHA-256: e5946e3389c7490a97d2ae645c3bb692d5f18c2cd14fabb05f495ebc7ba52061

Cloud ledger registration copy SHA-256: 4cd3c593ff5618713152e4eed67ab24450a05c648397d4b8df15488474844b17. This historically corrupted copy is evidence only and MUST NOT replace executable SQL.

Saved .vercel/shared-content-release/cutover.sql contains the canonical executable statements followed by a separate corrupted registration payload. The latter matches Cloud exactly. Server MD5/hex confirms stored corruption, not display truncation. Ten $$ delimiters became $, and four regex $-quote suffixes were removed. JavaScript replacement-string expansion reproduces these transformations; the original generator line is not preserved.

The historical before/after catalog checks and migration result corroborate origin independently of current Production. Current columns/index/trigger and three function bodies match; changes in two functions are explained exactly by local 20260917190736_broadcast_shared_content.sql / Cloud 20260917191109.

Original evidence is preserved outside this baseline under the original workspace .vercel/shared-content-release/ and docs/shared-content-release.md, and the canonical preparation verification/cloud-migration-ledger.json. No Cloud history repair was performed.

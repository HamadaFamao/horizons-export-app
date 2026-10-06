# Competition synthetic PostgreSQL tests

This suite tests the private local foundation. It never connects to Supabase or an existing PostgreSQL cluster. It creates a fresh disposable cluster, binds 127.0.0.1 on an available port, applies only the Competition candidate migration, and stops the cluster in a finally block.

Prerequisites: Node.js with node:test and an existing complete PostgreSQL 17 Windows distribution (bin plus matching share/lib files).

From the dedicated Competition worktree:

```powershell
$env:COMPETITION_PG_BIN = 'C:\path\to\pgsql\bin'
node --test tests/competitions/foundation.test.mjs
```

Do not point this suite at a cloud database; no database URL argument is supported. Connection parameters are fixed to the newly created loopback server and synthetic owner. The runner starts child processes with hidden windows.

Synthetic fixtures deliberately include owner-only lifecycle/result setup with the cycle trigger temporarily disabled, then restored. No such setup is part of the migration or a production API. It permits independent testing of downstream ranking and reservation helpers while normal publication remains blocked.

The suite covers private-schema privileges, quantities, half-open boundaries, ties, Top 50/own rank, independent winner tiers, draft guards, weekly rotation/DST, lifecycle/history, concurrent tier/cycle/grant operations and grant-attempt context.

It does not implement or test canonical Gift acceptance timestamps, real source adapters, authoritative finalization, Staff capabilities, VIP expiry mutation, Wallet credit or cosmetic ownership. It checks pending grant reservation idempotency, not successful economic execution.

Fixtures use fixed synthetic historical/future dates relative to the 2026 checkpoint. Revisit the future-time assertions before 2030. No real account or catalog identifier is used.

Temporary files are under ignored `.runtime/<unique-id>`. Completed suites clean their cluster; a harness-level failure retains the stopped cluster for diagnosis. Never reuse or remove an unrelated PostgreSQL data directory.

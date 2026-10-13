# Local Security change notice

Prepared before implementation on 2026-10-13. No Cloud mutation, deployment or real data.

- Add a read-only, opaque approved Gift activity table plus private provenance captured atomically from trusted room/broadcast Gift rows. Cross-check the settled sent_gifts row; require an active, unlocked public room (or public live broadcast), existing large/global threshold and catalog show_in_global_ticker permission. No historical import. Failed transactions leave no activity; request replay retains the original event.
- Keep all existing Gift function bodies, Coins/Gems/PK effects and Competition acceptance/cutoff unchanged. recorded_at is display freshness, never competition settled_at.
- Use Postgres Changes with current RLS per message. Recheck live Auth session, admission and bans on raw room Gift reads; Global reads also recheck current visibility and participant privacy. Carry no names/images in raw Global Realtime rows.
- Local Realtime tenant disables public Broadcast. No client INSERT policy is installed on realtime.messages. The dedicated read channel carries Postgres Changes only. Legacy room Broadcast is unavailable in this local candidate until its separate server event adapters exist; do not silently transfer authority from old client messages.
- Resolve names through accepted identity privacy. Avatar URLs remain null until a context-bound private image reader exists for Global activity; never reuse public or signed legacy URLs.
- Test real GoTrue + PostgREST + Realtime with a disposable PostgreSQL database and synthetic accounts. Default deployment paths stay disabled. Expected verification includes guessed topics, public/private downgrade, revoked admission while connected, token refresh/logout, rollback and retry.

Provider evidence: [Realtime authorization cache](https://supabase.com/docs/guides/realtime/authorization), [Postgres Changes and RLS](https://supabase.com/docs/guides/realtime/postgres-changes). Join-time Broadcast authorization alone cannot prove immediate revocation.

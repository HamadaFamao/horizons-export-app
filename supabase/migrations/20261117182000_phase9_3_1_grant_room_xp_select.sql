-- =============================================================================
-- Phase 9.3.1 Hotfix: Grant Column-Level SELECT on public.live_rooms(room_xp)
--
-- public.voice_rooms_public uses WITH (security_invoker = true) and public.live_rooms
-- enforces column-level SELECT grants so sensitive columns (pin_hash, lock_pin,
-- metadata) stay inaccessible. Granting SELECT (room_xp) restores SELECT * reads
-- on voice_rooms_public for authenticated room entrants and refreshes PostgREST.
-- =============================================================================

GRANT SELECT (room_xp) ON public.live_rooms TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

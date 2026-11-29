-- Expose non-sensitive mic_plan_seats and mic_plan_expires_at columns on public.live_rooms
-- to match the existing column-level SELECT grants for anon and authenticated clients.
GRANT SELECT (mic_plan_seats, mic_plan_expires_at) ON public.live_rooms TO anon, authenticated;

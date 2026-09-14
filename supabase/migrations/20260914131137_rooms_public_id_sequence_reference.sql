-- Resolve the existing sequence independently of the caller's search_path.
-- No sequence reset, room data, permissions, or creation rules change.
CREATE OR REPLACE FUNCTION public.set_public_room_id()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.public_room_id IS NULL THEN
    NEW.public_room_id := nextval('public.live_rooms_public_id_seq');
  END IF;
  RETURN NEW;
END;
$function$;

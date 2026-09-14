-- Restore the previous definition only if rollback is explicitly required.
-- WARNING: this restores the known failure under an empty search_path.
CREATE OR REPLACE FUNCTION public.set_public_room_id()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.public_room_id IS NULL THEN
    NEW.public_room_id := nextval('live_rooms_public_id_seq');
  END IF;
  RETURN NEW;
END;
$function$;

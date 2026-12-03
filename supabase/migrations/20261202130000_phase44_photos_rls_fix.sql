-- Hotfix Phase 4.4: wrap famo_private.connections_mutual inside SECURITY DEFINER helper
-- and scope friends SELECT policy TO authenticated so public/guest queries never hit 403.

CREATE OR REPLACE FUNCTION public.can_view_friends_photo(p_owner_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_owner_id IS NOT NULL
     AND (auth.uid() = p_owner_id OR famo_private.connections_mutual(auth.uid(), p_owner_id));
$$;

GRANT EXECUTE ON FUNCTION public.can_view_friends_photo(uuid) TO authenticated;

DROP POLICY IF EXISTS photos_friends_read ON public.photos;
CREATE POLICY photos_friends_read ON public.photos
  FOR SELECT
  TO authenticated
  USING (
    visibility = 'friends'
    AND public.can_view_friends_photo(user_id)
  );

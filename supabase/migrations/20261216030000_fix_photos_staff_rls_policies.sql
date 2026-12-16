-- Replace direct public.profiles column subqueries inside public.photos staff RLS policies
-- with SECURITY DEFINER public.is_staff_member() so authenticated users do not hit
-- ERROR 42501: permission denied for table profiles on album photo INSERT/UPDATE/DELETE.

DROP POLICY IF EXISTS staff_can_insert_photos ON public.photos;
CREATE POLICY staff_can_insert_photos
  ON public.photos
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_staff_member());

DROP POLICY IF EXISTS staff_can_update_photos ON public.photos;
CREATE POLICY staff_can_update_photos
  ON public.photos
  FOR UPDATE
  TO authenticated
  USING (public.is_staff_member())
  WITH CHECK (public.is_staff_member());

DROP POLICY IF EXISTS staff_can_delete_photos ON public.photos;
CREATE POLICY staff_can_delete_photos
  ON public.photos
  FOR DELETE
  TO authenticated
  USING (public.is_staff_member());

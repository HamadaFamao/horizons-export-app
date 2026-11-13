import { supabase } from '@/lib/supabaseClient';

// Canonical singleton re-export so every legacy import shares the exact same
// GoTrue auth session and token refresh lifecycle as AuthContext.
const customSupabaseClient = supabase;

export default customSupabaseClient;

export {
  customSupabaseClient,
  customSupabaseClient as supabase,
};

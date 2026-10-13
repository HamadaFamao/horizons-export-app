import { createClient } from '@supabase/supabase-js';
if (!import.meta.env.DEV || location.hostname !== '127.0.0.1') throw Error('Local GoTrue test only');
// Real SDK/client/AuthContext; the API proxy and read model exist only in this test entry.
export const supabase=createClient(location.origin,'local-auth-test-public-placeholder',{
 db:{schema:import.meta.env.VITE_COMPETITION_A11?'public':'competition_auth_ui_fixture'},
 auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'sb-competition-full-auth'},
});

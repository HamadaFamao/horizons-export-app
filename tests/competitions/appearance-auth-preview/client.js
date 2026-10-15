import {installLocalRoomEvents} from '@/lib/approvedRoomEvents';
import {createClient} from '@supabase/supabase-js';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local fixture only');
export const supabase=createClient(location.origin,'local-public-anon-placeholder',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'local-cosmetic-real-pages'}});export default supabase;

installLocalRoomEvents(supabase);

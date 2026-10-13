import {createClient} from '@supabase/supabase-js';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local fixture only');
const {anonKey}=await (await fetch('/__local/bootstrap')).json();
export const supabase=createClient(location.origin,anonKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});

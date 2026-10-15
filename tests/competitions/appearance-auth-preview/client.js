import {RealtimeClient} from '@supabase/realtime-js';
import {installLocalCosmeticRealtime} from '@/features/inventory/realtime';
import {installLocalRoomEvents} from '@/lib/approvedRoomEvents';
import {createClient} from '@supabase/supabase-js';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local fixture only');
const bootstrap=await (await fetch('/__local/bootstrap')).json();
const tabKey=sessionStorage.getItem('cosmetic-test-tab')||crypto.randomUUID();sessionStorage.setItem('cosmetic-test-tab',tabKey);
export const cosmeticRealtimeDiagnostics={status:bootstrap.realtime?'Connecting':'Disabled',events:0,trace:[]};
export const supabase=createClient(location.origin,bootstrap.anonKey||'local-public-anon-placeholder',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:sessionStorage,storageKey:'local-cosmetic-'+tabKey}});export default supabase;

installLocalRoomEvents(supabase);

const notify=()=>window.dispatchEvent(new CustomEvent('local-cosmetic-realtime',{detail:{...cosmeticRealtimeDiagnostics}}));
if(bootstrap.realtime)installLocalCosmeticRealtime(supabase,{createRealtime:()=>new RealtimeClient(location.origin.replace('http:','ws:')+'/realtime/v1',{params:{apikey:bootstrap.anonKey}}),onEvent:data=>{cosmeticRealtimeDiagnostics.events++;cosmeticRealtimeDiagnostics.last=data.revision;cosmeticRealtimeDiagnostics.at=new Date().toISOString();notify();},onStatus:status=>{cosmeticRealtimeDiagnostics.status=status;notify();}});

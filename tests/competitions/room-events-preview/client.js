import {createClient} from '@supabase/supabase-js';
if(!import.meta.env.DEV||location.hostname!=='127.0.0.1')throw Error('Local fixture only');
window.__roomRealtimeLog=[];
const {anonKey}=await (await fetch('/__local/bootstrap')).json();
export const supabase=createClient(location.origin,anonKey,{realtime:{timeout:30000,logger:(kind,message)=>{window.__roomRealtimeLog.push({kind,message:message.replace(/apikey=[^&\s]+/g,'apikey=[local-redacted]'),at:Date.now()});if(window.__roomRealtimeLog.length>300)window.__roomRealtimeLog.shift();}},auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});

export default supabase;

import {RealtimeClient} from '@supabase/supabase-js';
import {installCosmeticRealtime} from './realtime';
// Disabled unless the reviewed database + private policy are installed.
export function installHostedCosmeticRealtime(client,{enabled=false,...callbacks}={}){
 if(!enabled)return ()=>{};
 if(new URL(client.supabaseUrl).protocol!=='https:')throw Error('cosmetic_hosted_https_required');
 return installCosmeticRealtime(client,{...callbacks,createRealtime:()=>new RealtimeClient(client.realtimeUrl,{params:{apikey:client.supabaseKey}})});
}

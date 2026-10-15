// Explicit local candidate: each Auth generation has an isolated official Realtime client.
// Opaque events only invalidate. The existing read RPC remains the disclosure authority.
const installed=new WeakMap();
export const cosmeticReadRPC=client=>installed.has(client)?'cosmetic_appearance_watch':'cosmetic_appearance_read';
export function installLocalCosmeticRealtime(client,{createRealtime,onEvent=()=>{},onStatus=()=>{}}={}){
 if(!import.meta.env?.DEV||location.hostname!=='127.0.0.1'||new URL(client.supabaseUrl).origin!==location.origin)throw Error('local_cosmetic_origin_required');
 if(installed.has(client)||typeof createRealtime!=='function')throw Error('cosmetic_realtime_configuration_invalid');
 let transport,epoch=0,token=null,closed=false;
 const changed=()=>window.dispatchEvent(new Event('famo-cosmetics-changed'));
 const auth=(_event,session)=>{
  const next=session?.access_token||null;if(closed||token===next)return;
  token=next;const version=++epoch;
  if(transport){void transport.removeAllChannels();transport=null;}
  changed();if(!token){onStatus('SIGNED_OUT');return;}
  queueMicrotask(async()=>{
   if(closed||version!==epoch)return;
   const current=createRealtime();transport=current;
   try{
    await current.setAuth(session.access_token);if(closed||version!==epoch){void current.removeAllChannels();return;}
    const viewer=session.user.id;
    current.channel('cosmetic_viewer_v1:'+viewer,{config:{private:true}})
     .on('postgres_changes',{event:'*',schema:'public',table:'cosmetic_invalidations',filter:'viewer_id=eq.'+viewer},payload=>{
      if(closed||version!==epoch||payload.new?.viewer_id!==viewer||typeof payload.new?.revision!=='string')return;
      onEvent({viewer_id:viewer,revision:payload.new.revision});changed();
     }).subscribe(status=>{if(closed||version!==epoch)return;onStatus(status);if(status==='SUBSCRIBED')changed();});
   }catch{if(!closed&&version===epoch)onStatus('CHANNEL_ERROR');}
  });
 };
 installed.set(client,true);
 const sub=client.auth.onAuthStateChange(auth).data.subscription;
 client.auth.getSession().then(r=>{if(!token&&!closed)auth('INITIAL_SESSION',r.data.session);});
 return()=>{closed=true;++epoch;sub.unsubscribe();if(transport)void transport.removeAllChannels();installed.delete(client);};
}

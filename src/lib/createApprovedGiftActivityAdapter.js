// Read-only transport over an already authenticated, loopback-only Supabase client.
// PostgreSQL RLS and read_approved_gift_activity own authority; client state is presentation only.
export function createApprovedGiftActivityAdapter({client,origin,pollMs=5000}){
 const here=new URL(origin),upstream=new URL(client.supabaseUrl);
 if(here.protocol!=='http:'||here.hostname!=='127.0.0.1'||upstream.origin!==here.origin)
  throw Error('local_gift_activity_origin_required');
 return Object.freeze({status:'ready',subscribe(onEvent,{onReset=()=>{}}={}){
  let closed=false,epoch=0,channel=null,identity=null,token=null,pending=0;
  const seen=new Set();
  const remove=()=>{if(channel){const old=channel;channel=null;Promise.resolve(client.removeChannel(old)).catch(()=>{});}};
  const read=async(id=null,version=epoch)=>{
   if(closed||version!==epoch||!identity||pending>=8)return;
   pending++;
   try{
    const {data,error,status}=await client.rpc('read_approved_gift_activity',{p_id:id});
    if(closed||version!==epoch)return;
    if(error){if(status===401||status===403||error.code==='42501')onReset();return;}
    if(!Array.isArray(data))return;
    for(const p of data){
     if(p?.source!=='server-approved-gift-v1'||!/^approved:[0-9a-f-]{36}$/i.test(p.event_id)||seen.has(p.event_id))continue;
     if(!Number.isFinite(p.ts)||Date.now()-p.ts>15000||p.ts>Date.now()+1000)continue;
     seen.add(p.event_id);while(seen.size>500)seen.delete(seen.values().next().value);
     onEvent(p);
    }
   }catch{/* Unavailable server data never falls back to client Broadcast. */}
   finally{pending--;}
  };
  const change=session=>{
   if(closed)return;
   const nextToken=session?.access_token||null;
   if(nextToken===token)return;
   token=nextToken;const version=++epoch;
   // Invalidate pending responses synchronously, including during token refresh.
   onReset();remove();
   let nextIdentity=null;
   if(session?.user?.id&&nextToken){
    try{const part=nextToken.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
     const claims=JSON.parse(atob(part));nextIdentity=session.user.id+':'+claims.session_id;
    }catch{}
   }
   if(nextIdentity!==identity)seen.clear();identity=nextIdentity;
   if(!identity)return;
   queueMicrotask(()=>{void (async()=>{
    if(closed||version!==epoch)return;
    await client.realtime.setAuth(nextToken);
    if(closed||version!==epoch)return;
    const ch=client.channel('approved_gifts_v1',{config:{private:true}});
    channel=ch;
    ch.on('postgres_changes',{event:'INSERT',schema:'public',table:'approved_gift_activity'},
     p=>{if(!closed&&version===epoch&&p?.new?.id)void read(p.new.id,version);});
    ch.subscribe(status=>{if(status==='SUBSCRIBED')void read(null,version);});
   })().catch(()=>{});});
  };
  const {data:auth}=client.auth.onAuthStateChange((_event,session)=>change(session));
  const initial=epoch;
  client.auth.getSession().then(({data})=>{if(!closed&&epoch===initial)change(data?.session);}).catch(()=>{});
  // Reconcile missed INSERTs after disconnect. The same server checks protect this read.
  const timer=setInterval(()=>void read(),pollMs);
  return ()=>{if(closed)return;closed=true;epoch++;clearInterval(timer);auth.subscription.unsubscribe();remove();};
 }});
}

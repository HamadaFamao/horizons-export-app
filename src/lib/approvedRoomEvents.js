import {registerApprovedRealtimeOnly} from './realtimeCapabilities.js';
import {ROOM_EVENT_SOURCES,ROOM_EVENT_FIELDS} from './roomEventSources.js';
import {ROOM_EMOJIS} from './roomEmojis.js';
const localClients=new WeakMap();
export function installLocalRoomEvents(client){
 if(!import.meta.env?.DEV||location.hostname!=='127.0.0.1'||new URL(client.supabaseUrl).origin!==location.origin)throw Error('local_room_origin_required');
 if(localClients.has(client))throw Error('room_adapter_already_installed');
 const rooms=new Map();const resetCapability=registerApprovedRealtimeOnly(client);localClients.set(client,rooms);return()=>{resetCapability();for(const hub of rooms.values())hub.stop();localClients.delete(client);};
}
export function hasApprovedRoomEvents(client){return localClients.has(client);}
export function createRoomEventChannel(client,roomId){
 const handlers=[];let closed=false,stop=null;
 const api={
  approvedRoomChannel:true,
  on(type,filter,callback){handlers.push({type,filter,callback});return api;},
  subscribe(status=()=>{}){
   const rooms=localClients.get(client);if(!rooms){queueMicrotask(()=>status('CHANNEL_ERROR'));return api;}
   let hub=rooms.get(roomId);if(!hub){hub=createHub(client,roomId);rooms.set(roomId,hub);}
   const listener={handlers,status};stop=hub.add(listener);return api;
  },
  async send({event,payload={}}){
   // Hints after an accepted Gift must never turn that success into a transport error.
   // Their payload is NEVER published, including when the approved adapter is unavailable.
   if(!['room_emoji','ludo_emoji','music_playing'].includes(event))return 'canonical_source_required';
   if(closed||!localClients.has(client))throw Error('approved_room_adapter_unavailable');
   let data;
   if(event==='music_playing'){
    data={action:payload.action};
    if(payload.action==='play'){
     if(!payload.song_id)throw Error('room_song_required');
     data.song_id=payload.song_id;
    }
   }else data={emoji_id:payload.emoji_id||payload.emoji,target_user_id:payload.target_user_id};
   const {error}=await client.rpc('approved_room_command',{p_room_id:roomId,p_request_id:crypto.randomUUID(),p_kind:event,p_data:data});
   if(error)throw error;return 'ok';
  },
  async unsubscribe(){closed=true;stop?.();return 'ok';}
 };return api;
}
export function removeRoomEventChannel(client,channel){return channel?.approvedRoomChannel?channel.unsubscribe():client.removeChannel(channel);}

// One actual private CDC socket per room/client; all consumers share verified reads.
function createHub(client,roomId){
 const listeners=new Set(),seen=new Set(),lastRows=new Map();let channel,timer,subscription,closed=false,epoch=0,busy=false,again=false,identity=null,token=null;
 const deliver=(type,table,payload,version)=>{for(const l of listeners)for(const h of [...l.handlers]){
  if(h.type!==type||h.filter?.[type==='broadcast'?'event':'table']!==table)continue;
  if(type==='postgres_changes'&&h.filter.event!=='*'&&h.filter.event!==payload.eventType)continue;
  const filter=h.filter.filter;
  if(filter){const m=/^([a-z_]+)=eq\.(.+)$/.exec(filter);if(!m||String((payload.new?.[m[1]]??payload.old?.[m[1]]))!==m[2])continue;}
  Promise.resolve().then(()=>!closed&&version===epoch&&listeners.has(l)&&h.callback(payload)).catch(()=>{});
 }};

 const read=async()=>{
  if(closed)return;if(busy){again=true;return;}busy=true;const version=epoch;
  const deliveries=[],completed=[],states=new Map(lastRows);
  const notify=(...args)=>deliveries.push(args);
  const semantic=(event,payload)=>notify('broadcast',event,{payload:{room_id:roomId,...payload}});
  try{
   const {data,error}=await client.rpc('read_approved_room_events',{p_room_id:roomId,p_id:null});
   if(closed||version!==epoch)return;if(error)return;
   for(const e of data||[]){
    if(seen.has(e.id))continue;
    if(e.command){
     if(Date.now()-Date.parse(e.recorded_at)<10000){
      const emoji=ROOM_EMOJIS.find(x=>x.id===e.command.emoji_id);
      if(emoji&&version===epoch&&!closed)semantic(e.source,{...e.command,emoji_src:emoji.src,emoji_flip:emoji.flip});
     }
    }else if(ROOM_EVENT_SOURCES[e.source]&&e.source!=='room_trivia_questions'){
     let q=client.from(e.source).select(ROOM_EVENT_FIELDS[e.source]);
     for(const k of ROOM_EVENT_SOURCES[e.source])q=q.eq(k,e.row_key[k]);
     const {data:row,error:rowError}=e.operation==='DELETE'?{data:null}:await q.maybeSingle();
     if(closed||version!==epoch)return;
     if(rowError)continue;
     if(row||e.operation==='DELETE'){
      const key=e.source+':'+JSON.stringify(e.row_key),fingerprint=JSON.stringify(row);
      if(states.get(key)===fingerprint){completed.push(e.id);continue;}states.set(key,fingerprint);
      notify('postgres_changes',e.source,{eventType:e.operation,new:row||{},old:{room_id:roomId,...e.row_key}});
      if(e.source==='room_spin_sessions'&&row?.status==='spinning'&&row.selected_winner_id){
       const r=await client.from('room_spin_players').select('seat_number').eq('session_id',row.id).eq('user_id',row.selected_winner_id).maybeSingle();
       if(closed||version!==epoch)return;
       if(r.data){const mid=(r.data.seat_number-0.5)*2*Math.PI/row.max_players;
        semantic('spin_started',{sessionId:row.id,targetRotation:12*Math.PI+((-Math.PI/2-mid)%(2*Math.PI)+2*Math.PI)%(2*Math.PI),duration:Math.max(100,5000-(Date.now()-Date.parse(row.started_at)))});
       }
      }
      if(e.source==='room_race_players'&&row){
       semantic('player_move',{userId:row.user_id,position:row.position,isDone:true,soundType:null});
       if(row.last_roll)semantic('dice_roll',{userId:row.user_id,roll:row.last_roll,color:row.color});
      }
      if(e.source==='room_trivia_sessions'&&row){
       if(row.status==='waiting')semantic('trivia_session_created',{session:row});
       if(row.status==='active'){
        const r=await client.rpc('get_trivia_questions',{p_session_id:row.id});
        if(closed||version!==epoch)return;
        const question=(r.data||[]).find(x=>x.question_order===row.current_question);
        if(question)semantic('trivia_question',{question_order:row.current_question,question,time_per_question:Math.max(0,row.time_per_question-(Date.now()-Date.parse(row.question_started_at))/1000)});
       }
       if(row.status==='finished')semantic('trivia_ended',row);
      }
      if(e.source==='room_trivia_players'&&row){
       semantic('trivia_player_joined',{session_id:row.session_id});
       const r=await client.rpc('approved_trivia_counts',{p_session_id:row.session_id});
       if(closed||version!==epoch)return;
       if(!r.error)semantic('trivia_counts',{session_id:row.session_id,counts:r.data});
      }
      if(e.source==='room_trivia_teams'&&row)semantic('trivia_team_updated',{session_id:row.session_id});
     }
    }
    if(closed||version!==epoch)return;completed.push(e.id);
   }
   const access=await client.rpc('approved_room_access',{p_room_id:roomId});
   if(closed||version!==epoch||access.error||access.data!==true)return;
   completed.forEach(id=>seen.add(id));lastRows.clear();for(const [k,v] of states)lastRows.set(k,v);
   for(const args of deliveries)deliver(...args,version);
   if(seen.size>4000){const keep=[...seen].slice(-2000);seen.clear();keep.forEach(x=>seen.add(x));}
  }catch{}finally{busy=false;if(again&&!closed){again=false;queueMicrotask(read);}}
 };
 const auth=(_event,session)=>{
  const nextToken=session?.access_token||null;
  if(closed||nextToken===token)return;
  token=nextToken;epoch++;const v=epoch;
  let next=null;try{const c=JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));next=session.user.id+':'+c.session_id;}catch{}
  if(next!==identity){seen.clear();lastRows.clear();identity=next;}
  if(channel){void client.removeChannel(channel);channel=null;}
  if(!next)return;
  queueMicrotask(async()=>{
   await client.realtime.setAuth(session.access_token);if(closed||v!==epoch)return;
   channel=client.channel('approved_room_v1:'+roomId,{config:{private:true}})
    .on('system',{},p=>{if(p.status==='ok')void read();})
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'approved_room_events'},()=>void read())
    .subscribe(s=>{if(closed||v!==epoch)return;for(const l of listeners)l.status(s);if(s==='SUBSCRIBED')void read();});
   void read();
  });
 };
 const stop=()=>{closed=true;epoch++;clearInterval(timer);subscription?.unsubscribe();if(channel)void client.removeChannel(channel);listeners.clear();};
 return {stop,add(listener){
  listeners.add(listener);
  if(!subscription){subscription=client.auth.onAuthStateChange(auth).data.subscription;client.auth.getSession().then(r=>{if(!identity&&!closed)auth('INITIAL_SESSION',r.data.session);});timer=setInterval(read,2000);}
  return()=>{listeners.delete(listener);if(listeners.size)return;closed=true;epoch++;clearInterval(timer);subscription?.unsubscribe();if(channel)void client.removeChannel(channel);localClients.get(client)?.delete(roomId);};
 }};
}

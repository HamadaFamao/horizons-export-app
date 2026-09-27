import {Room,RoomEvent,Track} from 'livekit-client';
import {createBroadcastMedia} from './broadcastMedia';
import {createBroadcastMediaSessionStore} from './broadcastMediaSessionStore';
import {broadcast} from './broadcast';
export const broadcastMediaSessions=createBroadcastMediaSessionStore(
 (onChange,preferences,onSuspend,onNavigation)=>createBroadcastMedia({Room,RoomEvent,Track,document,onChange,preferences,onSuspend,onNavigation}),
 async credential=>{
  if(!credential.broadcast?.id||credential.broadcast.state==='ended')return;
  const action=credential.self?.role==='host'?'host_away':credential.self?.role==='guest'?'guest_suspend':null;
  if(action)try{await broadcast(action,{broadcastId:credential.broadcast.id,identity:credential.self.identity});}catch(error){if(error.message==='broadcast_not_started')return false;if(!['broadcast_ended','broadcast_changed'].includes(error.message))throw error;}
 },async(credential,action,requestId)=>{try{await broadcast('host_navigation_'+action,{broadcastId:credential.broadcast.id,identity:credential.self.identity,requestId});}catch(error){if(!['broadcast_changed','broadcast_ended','broadcast_not_started'].includes(error.message))throw error;}});

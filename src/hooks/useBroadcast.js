import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {watchCollaborationSignals} from '@/lib/collaborationRealtime';
import {broadcast,broadcastMessage} from '@/lib/broadcast';
export default function useBroadcast(id,userId){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const current=useRef({id,userId}),request=useRef(0),lock=useRef(false);current.current={id,userId};
 const invalidate=useCallback(()=>{request.current++;},[]);
 const refresh=useCallback(async()=>{const ticket=++request.current;try{const s=await broadcast('read',{broadcastId:id});if(ticket===request.current&&current.current.id===id&&current.current.userId===userId){setState(s);setError('');}return s;}catch(e){if(ticket===request.current)setError(broadcastMessage(e));return null;}},[id,userId]);
 useEffect(()=>{let active=true,timer;setState(null);setError('');const poll=async()=>{await refresh();if(active)timer=setTimeout(poll,5000);};void poll();const wake=()=>{if(document.visibilityState==='visible')void refresh();};document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake);return()=>{active=false;invalidate();clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);};},[refresh,invalidate]);
 useEffect(()=>watchCollaborationSignals(supabase,id,()=>{void refresh();},()=>{},{table:'broadcast_signals',key:'broadcast_id'}),[id,refresh]);
 const act=useCallback(async(action,body={})=>{if(lock.current)return null;lock.current=true;setBusy(true);setError('');const ticket=++request.current;try{const s=await broadcast(action,{...body,broadcastId:id});if(current.current.id!==id||current.current.userId!==userId)return null;if(ticket===request.current)setState(s);return s;}catch(e){if(current.current.id===id&&current.current.userId===userId)setError(broadcastMessage(e));return null;}finally{lock.current=false;setBusy(false);}},[id,userId]);
 return {state,error,busy,act,refresh};
}

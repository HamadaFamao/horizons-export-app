import React,{useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {communityMessageRequest,communityMessageError} from '@/lib/communityGlobalMessage';
import GlobalMessageComposer from '@/components/room/GlobalMessageComposer';

export default function LiveGlobalMessage({broadcastId,userId,onSent}){
 const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[templates,setTemplates]=useState(false);
 const locked=useRef(false),pending=useRef(null);
 const [cooldown,setCooldown]=useState(false),timer=useRef(null);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const send=async e=>{e?.preventDefault();const message=text.trim();if(locked.current||!message||[...message].length>100)return;
  locked.current=true;setBusy(true);setError('');let storage;
  try{try{storage=window.sessionStorage;}catch{/* Same-page retry remains protected. */}
   const context='broadcast:'+broadcastId;
   const request=pending.current?.roomId===context&&pending.current?.message===message?pending.current:communityMessageRequest(storage,userId,context,message);
   pending.current=request;
   const {data,error}=await supabase.rpc('send_broadcast_global_message',{p_broadcast_id:broadcastId,p_message:message,p_request_id:request.requestId});
   if(error)throw error;
   if(data?.next_allowed_at){const delay=Math.max(0,Date.parse(data.next_allowed_at)-Date.now());clearTimeout(timer.current);setCooldown(delay>0);timer.current=setTimeout(()=>setCooldown(false),delay);}
   if(!data?.success)throw data||Error('unconfirmed');
   pending.current=null;try{storage?.removeItem('famo:community-message:'+userId);}catch{/* unavailable */}
   setText('');onSent?.();
  }catch(e){setError(e?.message==='broadcast_access_denied'?'This Live is no longer available for your message.':communityMessageError(e));}
  finally{locked.current=false;setBusy(false);}
 };
 return <section className="live-global-message"><GlobalMessageComposer templatesBelow globalMsgText={text} setGlobalMsgText={setText} sendingGlobalMsg={busy} sendGlobalMessage={send} showTemplates={templates} setShowTemplates={setTemplates} globalMsgCooldown={cooldown} setIsGlobalMsgMode={()=>onSent?.()}/><small>100 Coins · Five minutes between Global Messages</small>{error&&<p role="alert">{error}</p>}</section>;
}

import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {createLocalQualityAPI} from './private-quality-api';
// Drafts exist only in this mounted bridge. Token changes revoke old handles immediately.
export function PrivateQualitySession({endpoint,children}){
 const {session}=useAuth(),token=session?.access_token,userId=session?.user?.id;
 const owner=useMemo(()=>({token,userId,endpoint}),[token,userId,endpoint]);
 const book=useRef({owner:null,session:null,snapshot:null,lease:null});
 if(book.current.owner!==owner){
  if(!token||!userId||book.current.owner?.userId!==userId||book.current.owner?.endpoint!==endpoint){book.current.session=null;book.current.snapshot=null;}
  book.current.owner=owner;book.current.lease=null;
 }
 const [state,setState]=useState(null),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!token||!userId)return;
  const controller=new AbortController();let alive=true;
  const deny=()=>{if(book.current.owner===owner){book.current.session=null;book.current.snapshot=null;book.current.lease=null;setState({owner,error:true});}};
  const api=createLocalQualityAPI({endpoint,token,userId,onDenied:deny});
  api.readStatus({signal:controller.signal}).then(status=>{
   if(!alive||book.current.owner!==owner)return;
   if(!/^[0-9a-f-]{36}$/i.test(status.session_id||''))throw Error('Missing verified session');
   if(book.current.session!==status.session_id)book.current.snapshot=null;
   book.current.session=status.session_id;
   const draft={active:()=>book.current.owner===owner&&book.current.lease===draft,
    read:()=>draft.active()?book.current.snapshot:null,
    write:value=>{if(draft.active())book.current.snapshot=value;},
    discard:()=>{if(draft.active())book.current.snapshot=null;}};
   book.current.lease=draft;setState({owner,adapter:{...api,initialStatus:status,draft}});
  }).catch(e=>{if(alive&&book.current.owner===owner&&e.name!=='AbortError')setState({owner,error:true});});
  return()=>{alive=false;controller.abort();};
 },[owner,token,userId,endpoint,attempt]);
 if(!token)return null;
 if(state?.owner!==owner||!state.adapter)return <section role="status" className="p-6 text-center">{state?.owner===owner&&state.error?<><p>Profile unavailable. Your session must be verified.</p><button onClick={()=>setAttempt(n=>n+1)}>Try again</button></>:'Checking your profile…'}</section>;
 return children(state.adapter);
}

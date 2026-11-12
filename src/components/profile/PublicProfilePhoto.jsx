import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import {createPhotoViewerApi,hasRealProfilePhoto} from '@/lib/profilePhotoViewer';
import PublicProfilePhotoViewer from './PublicProfilePhotoViewer';
import './public-profile-photo.css';

export const PublicPhotoApiContext=createContext(null);
const liveApi=createPhotoViewerApi(supabase);
const enabled=import.meta.env.VITE_PROFILE_PHOTO_VIEWER_ENABLED==='true';
function usePreference(userId,actorId){
  const injected=useContext(PublicPhotoApiContext),api=injected||(enabled?liveApi:null);
  const [record,setRecord]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const scope=useRef(null),request=useRef(0);
  const identity=`${userId}:${actorId}`;
  if(scope.current?.identity!==identity)scope.current={identity,active:true};
  useEffect(()=>{
    const current=scope.current;current.active=true;
    const refresh=async()=>{
      const ticket=++request.current;
      setRecord(null);setError('');
      if(!api||!userId||!actorId)return;
      try{const value=await api.read(userId,actorId);if(scope.current===current&&current.active&&ticket===request.current)setRecord({identity,value});}
      catch{if(scope.current===current&&current.active&&ticket===request.current)setError('Photo setting is unavailable. Try again.');}
    };
    refresh();
    const visible=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',visible);
    return()=>{current.active=false;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',visible);};
  },[api,userId,actorId,identity]);
  const current=()=>scope.current;
  return {api,record:record?.identity===identity?record.value:null,error,busy,setBusy,setError,setRecord,identity,current,request};
}
export function PublicProfilePhoto({userId,actorId,name,children}){
  const state=usePreference(userId,actorId),[opened,setOpened]=useState(null),trigger=useRef(null),opening=useRef(false);
  const [failedImage,setFailedImage]=useState(null);
  const image=React.isValidElement(children)&&children.type==='img'?children:null;
  const source=image?.props.src;
  const imageIdentity=JSON.stringify([userId,actorId,source]);
  const failed=failedImage===imageIdentity;
  const realImage=hasRealProfilePhoto(source)&&!failed;
  const allowed=state.record?.canOpen===true&&realImage&&hasRealProfilePhoto(state.record.avatarUrl);
  const avatar=image?React.cloneElement(image,{
    src:failed?'/default-avatar.svg':source,
    onError:event=>{
      if(failed)return;
      setFailedImage(imageIdentity);
      image.props.onError?.(event);
    },
  }):children;
  useEffect(()=>{setOpened(null);},[userId,actorId,allowed]);
  const open=async()=>{
    if(!allowed||opening.current)return;
    opening.current=true;const scope=state.current();state.setError('');
    try{
      const fresh=await state.api.read(userId,actorId);
      if(state.current()!==scope||!scope.active)return;
      if(fresh.unavailable===true){state.setRecord({identity:state.identity,value:fresh});setOpened(null);return;}
      if(!fresh.canOpen||!hasRealProfilePhoto(fresh.avatarUrl)){state.setRecord({identity:state.identity,value:fresh});state.setError('Opening this photo is unavailable.');return;}
      setOpened({identity:state.identity,url:fresh.avatarUrl});
    }catch{if(state.current()===scope&&scope.active)state.setError('Photo could not be opened. Try again.');}
    finally{opening.current=false;}
  };
  if(!state.api)return children;
  if(!realImage||(state.record&&!hasRealProfilePhoto(state.record.avatarUrl)))return avatar;
  return <><button ref={trigger} type="button" className="public-photo-open" aria-label={`View ${name||'user'}'s profile photo`} disabled={!allowed} onClick={open}>{avatar}</button>
    {state.error&&<span role="status" className="public-photo-notice">{state.error}</span>}
    {allowed&&opened?.identity===state.identity&&<PublicProfilePhotoViewer key={opened.url} url={opened.url} name={name} returnFocus={trigger} onClose={()=>setOpened(null)}/>}</>;
}
export function PublicPhotoPreference({userId,actorId}){
  const state=usePreference(userId,actorId),[notice,setNotice]=useState(''),saving=useRef(false);
  const save=async value=>{
    if(saving.current||!state.record)return;
    saving.current=true;state.setBusy(true);state.setError('');setNotice('');
    const scope=state.current(),ticket=++state.request.current;
    try{
      const next=await state.api.save(userId,actorId,value);
      if(state.current()===scope&&scope.active&&ticket===state.request.current){state.setRecord({identity:state.identity,value:next});setNotice('Photo opening preference saved to your account.');}
    }catch{if(state.current()===scope&&scope.active)state.setError('Save not confirmed. Reload this page before trying again.');}
    finally{saving.current=false;if(state.current()===scope&&scope.active)state.setBusy(false);}
  };
  if(!state.api||!actorId||userId!==actorId)return null;
  return <section className="public-photo-preference" aria-label="Profile photo opening">
    <h3>Profile photo opening</h3>
    <p>Your photo stays public. This only controls whether visitors can open and zoom it inside FAMO. Public links and downloads are unaffected. Your gallery and cover are separate.</p>
    <label><input type="checkbox" checked={state.record?.allowVisitors===true} disabled={!state.record||state.busy||!!state.error} onChange={e=>save(e.target.checked)}/>Allow visitors to open my profile photo</label>
    {!state.record&&!state.error&&<p role="status">Loading saved preference…</p>}
    {state.error&&<p role="alert">{state.error}</p>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}

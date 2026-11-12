// Runtime-only media ownership. No token/session grants are persisted to storage.
import {HOST_NAVIGATION_GRACE_MS} from './liveUx.js';
export function createBroadcastMediaSessionStore(createController,onSuspend,onNavigation){
 const entries=new Map(),preferences=new Map(),listeners=new Set();
 const notify=()=>listeners.forEach(fn=>fn());
 const make=key=>{const e={key,users:0,host:false,identity:null,state:{status:'idle',tracks:[],mic:false,camera:false,audio:true,error:''},listeners:new Set()};
  const patch=value=>{e.state={...e.state,...value};e.listeners.forEach(fn=>fn(e.state));notify();};
  e.controller=createController(patch,preferences.get(key),async reason=>{
   const credential=e.credential;if(!credential||e.suspendedIdentity===credential.self?.identity||!onSuspend)return;
   e.suspendedIdentity=credential.self?.identity;
   try{if(await onSuspend(credential,reason)===false)e.suspendedIdentity=null;}catch{e.suspendedIdentity=null;patch({error:'Camera and microphone are off. The server could not confirm Away. Return to Live and retry; normal connection recovery still applies.'});}
  },(action,requestId)=>{const credential=e.credential;if(!credential||!onNavigation)return;const pending=(e.navigationSync||Promise.resolve()).then(()=>onNavigation(credential,action,requestId));e.navigationSync=pending.catch(()=>patch({error:'Live navigation status could not update. Your media permissions are unchanged.'}));return pending;});entries.set(key,e);return e;};
 const remove=e=>{if(entries.get(e.key)!==e)return;clearTimeout(e.navigationTimer);preferences.set(e.key,{facing:e.state.facing,intendedCamera:e.state.intendedCamera,intendedMic:e.state.intendedMic});e.controller.dispose();entries.delete(e.key);notify();};
 return {
  reserveViewerRestore(key){
   const old=entries.get(key);if(old&&(old.users||old.restoreOwner||['connecting','connected','reconnecting'].includes(old.state.status)))return null;
   if(old)remove(old);
   const e=make(key),owner=Symbol('viewer-restore');e.restoreOwner=owner;
   const current=()=>entries.get(key)===e&&e.restoreOwner===owner&&e.users===0;
   return {current,cancel(){if(current())remove(e);},complete(){if(current()){e.restoreOwner=null;notify();}},
    async connect(credential){if(!current()||credential.self?.role!=='viewer')return false;
     e.credential=credential;e.host=false;e.identity=credential.self.identity;
     e.controller.setPresentationActive?.(false);
     const ok=await e.controller.connect(credential);
     if(!current())return false;
     e.controller.setPresentationActive?.(false);return ok;
    }};
  },
  acquire(key){const e=entries.get(key)||make(key);e.restoreOwner=null;e.users++;clearTimeout(e.navigationTimer);e.controller.setPresentationActive?.(true);clearTimeout(e.releaseTimer);return e;},
  release(e){e.users--;if(!e.users){if(e.host&&['connected','reconnecting'].includes(e.state.status)){e.controller.beginNavigation?.();clearTimeout(e.navigationTimer);e.navigationTimer=setTimeout(()=>{if(!e.users)e.controller.setPresentationActive?.(false);},HOST_NAVIGATION_GRACE_MS);}else e.controller.setPresentationActive?.(false);}e.releaseTimer=setTimeout(()=>{if(!e.users&&!(e.credential&&['connected','reconnecting'].includes(e.state.status)))remove(e);notify();},0);},
  async connect(e,credential){e.credential=credential;e.host=credential.self?.role==='host';e.identity=credential.self?.identity;
   if(e.host)for(const other of entries.values())if(other!==e&&other.host)remove(other);
   return e.controller.connect(credential);
  },
  async leave(e){clearTimeout(e.navigationTimer);e.credential=null;e.host=false;e.identity=null;notify();await e.controller.disconnect();},
  retained(userId){return [...entries.values()].find(e=>!e.restoreOwner&&e.credential&&e.key.startsWith(userId+':')&&['connected','reconnecting'].includes(e.state.status));},
  async retire(userId,broadcastId){const e=entries.get(userId+':'+broadcastId);if(!e)return;e.credential=null;e.host=false;e.identity=null;remove(e);},
  clearExcept(userId){for(const e of entries.values())if(!userId||!e.key.startsWith(userId+':'))remove(e);for(const key of preferences.keys())if(!userId||!key.startsWith(userId+':'))preferences.delete(key);},
  subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
 };
}

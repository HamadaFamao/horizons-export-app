import React, { useEffect, useState } from 'react';
import { AUDIENCES } from '@/lib/socialIdentityModel';
import { POST_PERMISSIONS, normalizePostPrivacy, postPrivacyEnabled, loadPostPrivacy, savePostPrivacy } from '@/lib/postPrivacy';

export default function PostPrivacySettings({postId,userId,currentVisibility}) {
  const [settings,setSettings]=useState(()=>normalizePostPrivacy());
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState(0);
  const key=`famo:post-privacy-draft:${userId}:${postId}`;
  useEffect(()=>{
    let cancelled=false;
    setBusy(true);setError('');setNotice('');
    (async()=>{
      try {
        const value=postPrivacyEnabled ? await loadPostPrivacy(postId) : JSON.parse(localStorage.getItem(key)||'null');
        if(!cancelled) setSettings(normalizePostPrivacy(value));
      } catch(error){if(!cancelled)setError(error.message);}
      finally{if(!cancelled)setBusy(false);}
    })();
    return()=>{cancelled=true;};
  },[postId,key,retry]);
  const save=async()=>{
    if(busy||!userId)return;
    setBusy(true);setError('');setNotice('');
    try {
      if(postPrivacyEnabled) {setSettings(await savePostPrivacy(postId,settings));setNotice('Post privacy saved.');}
      else {localStorage.setItem(key,JSON.stringify(settings));setNotice('Draft saved on this device. Current post permissions have not changed.');}
    }catch(error){setError(error.message);}
    finally{setBusy(false);}
  };
  return <div className="space-y-4">
    <p className="text-sm text-slate-600">Current post visibility: <strong>{currentVisibility || 'public'}</strong></p>
    {!postPrivacyEnabled && <p className="p-3 rounded-xl bg-amber-50 text-amber-900 text-sm" role="status">Preview only. These choices do not restrict this post yet. Backend validation and RLS must be activated first.</p>}
    <fieldset disabled={busy||!userId||!!error} className="space-y-3"><legend className="sr-only">Post permissions</legend>
      {POST_PERMISSIONS.map(([id,label])=><label key={id} className="flex items-center justify-between gap-3 text-sm font-medium">{label}<select aria-label={`Post ${label.toLowerCase()}`} value={settings[id]} onChange={event=>{setSettings(previous=>({...previous,[id]:event.target.value}));setNotice('');}} className="min-w-0 border rounded-xl p-3 bg-white">{AUDIENCES.map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>)}
    </fieldset>
    {error&&<p role="alert" className="text-sm text-red-700">{error} <button onClick={()=>setRetry(value=>value+1)} className="underline min-h-[44px]">Retry</button></p>}
    {notice&&<p role="status" className="text-sm text-slate-600">{notice}</p>}
    <button disabled={busy||!!error||!userId} onClick={save} className="social-action w-full">{busy?'Loading…':postPrivacyEnabled?'Save post privacy':'Save draft on this device'}</button>
  </div>;
}

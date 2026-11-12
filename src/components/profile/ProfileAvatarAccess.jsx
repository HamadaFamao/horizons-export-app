import React, {createContext,useContext,useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {avatarOpeningAllowed,loadAvatarOriginal} from '@/lib/profileAvatar';
import './profile-avatar-access.css';

// No production adapter is installed yet. Existing images/actions remain intact.
const AvatarAccess=createContext(null);
export const ProfileAvatarAccessProvider=AvatarAccess.Provider;

export function ProfileAvatarOpening({userId,name,children}) {
  const service=useContext(AvatarAccess), media=service?.profiles?.[userId];
  const [open,setOpen]=useState(false), [image,setImage]=useState(null), [error,setError]=useState('');
  const allowed=avatarOpeningAllowed(media);
  const refresh=service?.refresh;
  useEffect(()=>{
    if(refresh)refresh(userId).catch(()=>{/* Delivery still revalidates before opening. */});
  },[refresh,userId]);
  useEffect(()=>{
    if(!open || !allowed){setImage(null);return;}
    let active=true,url=null;
    setImage(null);setError('');
    loadAvatarOriginal(media).then(blob=>{
      if(!active)return;
      url=URL.createObjectURL(blob);setImage(url);
    }).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[open,allowed,media,userId]);
  useEffect(()=>{setOpen(false);},[userId,service?.actorId]);
  useEffect(()=>{if(!allowed)setOpen(false);},[allowed]);
  if(!media)return children;
  return <><button type="button" className="profile-avatar-open" aria-label={`View ${name || 'user'}'s profile photo`} disabled={!allowed} onClick={()=>setOpen(true)}>{children}</button>
    <Dialog open={open && allowed} onOpenChange={setOpen}><DialogContent className="profile-avatar-dialog">
      <DialogTitle>{name || 'User'}'s profile photo</DialogTitle>
      <DialogDescription>{service.localPreview?'Local preview only — original delivery is simulated.':'Profile photo'}</DialogDescription>
      {error?<p role="alert">{error}</p>:image?<img src={image} alt={`${name || 'User'}'s enlarged profile photo`}/>:<p role="status">Loading photo…</p>}
    </DialogContent></Dialog>
  </>;
}

export function ProfileAvatarPreference({userId,actorId}) {
  const service=useContext(AvatarAccess), media=service?.profiles?.[userId];
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const generation=useRef({active:true});
  useEffect(()=>{const scope={active:true};generation.current=scope;return()=>{scope.active=false;};},[userId,actorId]);
  if(!service?.savePreference || !media?.canEdit || userId!==actorId || service.actorId!==actorId)return null;
  const save=async enabled=>{
    if(busy)return;
    const scope=generation.current;setBusy(true);setError('');
    try{await service.savePreference(userId,enabled);}
    catch{if(scope.active)setError('Could not save this setting. Your previous choice is unchanged.');}
    finally{if(scope.active)setBusy(false);}
  };
  return <div className="profile-avatar-preference">
    {service.localPreview && <p className="profile-avatar-preview">Local demo — this setting is not saved to your Famo account.</p>}
    <label><input type="checkbox" checked={media.manifest?.avatar?.canEnlarge===true} disabled={busy} onChange={e=>save(e.target.checked)}/>Allow opening my profile photo</label>
    <p>Your gallery remains public. This setting controls the profile photo viewer.</p>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

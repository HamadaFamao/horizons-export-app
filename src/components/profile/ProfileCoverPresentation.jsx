import React, {useEffect, useRef, useState} from 'react';
import {Camera} from 'lucide-react';
import {Dialog, DialogContent, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import {validateCover, coverPlacement} from '@/lib/profileCover';
import './profile-cover.css';

export function ProfileCover({url, placement, onEdit}) {
  const position = coverPlacement(placement);
  return <div className="profile-media-cover">
    {url ? <img src={url} alt="Profile cover" style={{objectFit:position.fit, objectPosition:`${position.x}% ${position.y}%`}}/> : <span className="profile-media-cover__wordmark" aria-hidden="true">FAMO</span>}
    {onEdit && <button type="button" className="profile-media-cover__edit" onClick={onEdit} aria-label="Change cover" title="Change cover"><Camera size={17} aria-hidden="true"/></button>}
  </div>;
}

export function ProfileCoverEditor({open, onOpenChange, current, onSave, localPreview = false}) {
  const input = useRef(null);
  const [draft, setDraft] = useState(null);
  const [placement, setPlacement] = useState(coverPlacement());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const ownedUrl = useRef(null);
  const releaseUrl = () => {if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current); ownedUrl.current = null;};
  useEffect(() => {
    if (open) {setDraft(null); setPlacement(coverPlacement(current?.placement)); setError('');}
    else releaseUrl();
  }, [open, current]);
  useEffect(() => () => releaseUrl(), []);
  const choose = event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try {validateCover(file); releaseUrl(); const url=URL.createObjectURL(file); ownedUrl.current=url; setDraft({file,url}); setError('');}
    catch (e) {setError(e.message);}
  };
  const save = async () => {
    if (saving || !(draft?.url || current?.url)) return;
    setSaving(true); setError('');
    try {await onSave({file:draft?.file || null, placement}); onOpenChange(false);}
    catch (e) {setError(e.message || 'Could not save the cover. Try again.');}
    finally {setSaving(false);}
  };
  return <Dialog open={open} onOpenChange={value=>{if(!saving)onOpenChange(value);}}><DialogContent className="profile-media-editor">
    <DialogTitle>Make this space yours</DialogTitle>
    <DialogDescription>Choose a cover and position the part you want people to see.</DialogDescription>
    {localPreview && <p className="profile-media-preview-notice">Local preview only. This image and placement are not uploaded or saved to your account.</p>}
    <ProfileCover url={draft?.url || current?.url} placement={placement}/>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} className="sr-only" tabIndex={-1}/>
    <button type="button" className="profile-media-action" disabled={saving} onClick={()=>input.current?.click()}>Choose image</button>
    <div className="profile-media-options"><label>Image fit<select value={placement.fit} disabled={saving} onChange={e=>setPlacement(p=>({...p,fit:e.target.value}))}><option value="cover">Fill the cover</option><option value="contain">Show the whole image</option></select></label>
    {placement.fit==='cover' && <><label>Horizontal position<input type="range" min="0" max="100" value={placement.x} disabled={saving} onChange={e=>setPlacement(p=>({...p,x:Number(e.target.value)}))}/></label><label>Vertical position<input type="range" min="0" max="100" value={placement.y} disabled={saving} onChange={e=>setPlacement(p=>({...p,y:Number(e.target.value)}))}/></label></>}
    </div>{error && <p role="alert">{error}</p>}
    <div className="profile-media-editor__footer"><button type="button" disabled={saving} onClick={()=>onOpenChange(false)}>Cancel</button><button type="button" className="profile-media-action" disabled={saving || !(draft?.url || current?.url)} onClick={save}>{saving?'Saving…':localPreview?'Apply local preview':'Save cover'}</button></div>
  </DialogContent></Dialog>;
}


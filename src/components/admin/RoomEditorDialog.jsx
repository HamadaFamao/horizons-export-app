import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { qualityError, ROOM_COVER_MESSAGE } from '@/lib/qualityGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

function RoomImage({ label, value, file, onChange }) {
  const [preview, setPreview] = useState(value);
  useEffect(() => {
    if (!file) { setPreview(value); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value, file]);
  return <label className="block space-y-2 text-sm font-medium">{label}
    {preview && <img src={preview} alt={`${label} preview`} className="h-28 w-full rounded-md object-cover" />}
    <Input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => onChange(e.target.files?.[0] || null)} />
    <span className="block text-xs font-normal text-slate-500">JPEG, PNG or WebP · up to 5 MB</span>
  </label>;
}

export default function RoomEditorDialog({ room, mode, onClose, onSaved }) {
  const [id] = useState(() => room?.id || crypto.randomUUID());
  const [values, setValues] = useState(() => ({ title: room?.title || '', description: room?.description || '', category: room?.category || '', status: room?.status || 'draft', visibility: room?.visibility || 'public', avatar_url: room?.avatar_url || null, background_url: room?.background_url || null }));
  const [owner, setOwner] = useState(room?.owner || null);
  const [ownerSearch, setOwnerSearch] = useState('');
  const [owners, setOwners] = useState([]);
  const [searching, setSearching] = useState(false);
  const [files, setFiles] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedAttempt, setSavedAttempt] = useState(false);
  const uploaded = useRef({});
  const busy = useRef(false);
  const searchVersion = useRef(0);
  const set = (key, value) => setValues(v => ({ ...v, [key]: value }));

  function selectOwner(user) {
    if (!user?.id) return;
    setOwner(user);
    setError('');
  }

  async function findOwners() {
    const version = ++searchVersion.current;
    setSearching(true); setError('');
    try {
      let query = supabase.from('v_user_profile_public').select('id,name,profile_id').limit(20);
      const term = ownerSearch.trim();
      if (!term) { setOwners([]); return; }
      query = /^\d+$/.test(term) ? query.eq('profile_id', term) : query.ilike('name', `%${term}%`);
      const { data, error: failure } = await query;
      if (failure) throw failure;
      if (version === searchVersion.current) setOwners(data || []);
    } catch (e) { setError(e.message); } finally { setSearching(false); }
  }

  async function save(e) {
    e.preventDefault(); if (busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try {
      if ((mode === 'create' || mode === 'transfer') && !owner?.id) throw new Error('Choose the room owner first.');
      if (mode === 'create' && !files.avatar_url && !values.avatar_url) throw new Error('room_cover_required');
      // A timed-out create may already have committed. Reconcile the SAME ID; never mint another.
      if (mode === 'create' && savedAttempt) {
        const { data, error: failure } = await supabase.from('live_rooms').select('id').eq('id', id).maybeSingle();
        if (failure) throw failure;
        if (data) { onSaved(); return; }
      }
      const payload = mode === 'transfer' ? { owner_user_id: owner.id } : { ...values, title: values.title.trim(), category: values.category.trim() || null };
      if (mode !== 'transfer') {
        for (const [field, bucket] of [['avatar_url', 'room_avatars'], ['background_url', 'room_backgrounds']]) {
          const file = files[field]; if (!file) continue;
          if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a JPEG, PNG or WebP image up to 5 MB.');
          if (uploaded.current[field]?.file !== file) {
            const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
            const path = `${id}/${crypto.randomUUID()}.${extension}`;
            const { error: failure } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });
            if (failure) throw new Error(`${field === 'avatar_url' ? 'Cover' : 'Background'} upload could not finish. Please try again.`);
            uploaded.current[field] = { file, url: supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl };
          }
          payload[field] = uploaded.current[field].url;
        }
      }
      if (mode === 'create') { payload.owner_user_id = owner.id; setSavedAttempt(true); }
      const { error: failure } = await supabase.rpc('admin_manage_room', { p_action: mode === 'edit' ? 'update' : mode, p_room_id: id, p_values: payload, p_expected_updated_at: room?.updated_at || null });
      if (failure) throw failure;
      onSaved();
    } catch (e) {
      const message = e.message?.includes('profile_quality_required') ? 'This owner needs a profile photo and display name before a room can be created for them.' : qualityError(e, e.message?.includes('upload could not finish') || e.message === 'Choose the room owner first.' || e.message?.includes('live_rooms_one_active_owner') || e.message?.includes('room_changed_reload') ? e.message : 'The room could not be saved yet. Please try again.');
      setError(message.includes('live_rooms_one_active_owner') ? 'This owner already has an Active room. Use Draft or choose another owner.' : message.includes('room_changed_reload') ? 'This room changed while you were editing. Close and reopen it to review the latest version.' : message);
    } finally { busy.current = false; setSaving(false); }
  }

  return <Dialog open onOpenChange={open => !open && !saving && onClose()}>
    <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{mode === 'create' ? 'Create Room' : mode === 'transfer' ? 'Transfer Room Ownership' : 'Edit Room'}</DialogTitle></DialogHeader>
      <form onSubmit={save} className="space-y-4">
        {(mode === 'create' || mode === 'transfer') && <fieldset className="space-y-2" disabled={saving}>
          <legend className="text-sm font-medium">Owner</legend>
          {mode === 'transfer' && <p className="text-sm text-slate-500">Current owner: {room?.owner?.name}. Their owner permissions will be removed after transfer.</p>}
          <div className="flex gap-2"><Input aria-label="Find owner by name or profile ID" placeholder="Name or profile ID" value={ownerSearch} onChange={e => setOwnerSearch(e.target.value)} /><Button type="button" variant="outline" disabled={searching} onClick={findOwners}>{searching ? 'Searching…' : 'Find'}</Button></div>
          {owners.length > 0 && <p className="text-xs text-slate-500">Choose a search result to assign the room owner.</p>}
          <div className="max-h-36 overflow-y-auto space-y-1">{owners.map(user => <button key={user.id} type="button" aria-pressed={owner?.id === user.id} aria-label={`Select Owner: ${user.name || 'Unnamed user'} (#${user.profile_id})`} className={`flex min-h-11 w-full items-center justify-between gap-3 rounded border px-3 py-2 text-left text-sm ${owner?.id === user.id ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 hover:bg-slate-50'}`} onClick={() => selectOwner(user)}><span>{user.name || 'Unnamed user'} · #{user.profile_id}</span><span className="shrink-0 font-medium">{owner?.id === user.id ? '✓ Selected' : 'Select Owner'}</span></button>)}</div>
          <p role="status" aria-live="polite" className={`rounded-md p-3 text-sm ${owner?.id ? 'bg-green-50 font-medium text-green-800' : 'text-slate-500'}`}>{owner?.id ? `✅ Selected Owner: ${owner.name || 'Unnamed user'} (#${owner.profile_id})` : 'No owner selected — use Select Owner above before saving.'}</p>
        </fieldset>}
        {mode !== 'transfer' && <fieldset disabled={saving} className="space-y-4">
          <div><Label htmlFor="room-name">Room Name</Label><Input id="room-name" required maxLength={120} value={values.title} onChange={e => set('title', e.target.value)} /></div>
          <div><Label htmlFor="room-description">Description</Label><textarea id="room-description" maxLength={2000} rows={3} className="w-full rounded-md border p-3 text-sm" value={values.description} onChange={e => set('description', e.target.value)} /></div>
          <div><Label htmlFor="room-category">Category</Label><Input id="room-category" placeholder="music, games, conversation…" pattern="[a-z][a-z0-9_-]{0,63}" maxLength={64} value={values.category} onChange={e => set('category', e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium">Status<select className="mt-1 h-10 w-full rounded-md border px-2" value={values.status} onChange={e => set('status', e.target.value)}><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option></select></label>
            <label className="text-sm font-medium">Visibility<select className="mt-1 h-10 w-full rounded-md border px-2" value={values.visibility} onChange={e => set('visibility', e.target.value)}><option value="public">Public</option><option value="hidden">Hidden</option></select></label>
          </div>
          <p className="text-xs text-slate-500">Draft and Archived preserve all room data and prevent new entry. Hidden rooms are accessible only to the owner and authorized staff.</p>
          {mode === 'create' && <p className="text-sm text-slate-600">{ROOM_COVER_MESSAGE} Background is optional.</p>}
          <div className="grid gap-4 sm:grid-cols-2">{[['avatar_url','Cover'],['background_url','Background']].map(([field,label]) => <div key={field}><RoomImage label={label} value={values[field]} file={files[field]} onChange={file => setFiles(f => ({ ...f, [field]: file }))} />{(values[field] || files[field]) && <Button type="button" variant="ghost" size="sm" onClick={() => { set(field, null); setFiles(f => ({ ...f, [field]: null })); }}>Remove {label.toLowerCase()}</Button>}</div>)}</div>
        </fieldset>}
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : mode === 'transfer' ? 'Confirm Transfer' : 'Save Room'}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

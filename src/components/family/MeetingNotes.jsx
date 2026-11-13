import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MeetingDeleteAction from './MeetingDeleteAction';
import { Copy, Save } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { callMeetingAssets, meetingAssetMessage } from '@/lib/familyMeetingAssets';
import { noteLinks } from '@/lib/meetingNotes';

function NoteText({ content }) {
  return <div className="meeting-notes__text" dir="auto">{content.split('\n').map((line, index) => {
    const bullet = /^\s*[-*•]\s+/.test(line);
    const text = bullet ? line.replace(/^\s*[-*•]\s+/, '') : line;
    const children = noteLinks(text).map((part, i) => part.href ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a> : <React.Fragment key={i}>{part.text}</React.Fragment>);
    return bullet ? <ul key={index}><li>{children}</li></ul> : <p key={index}>{children.length ? children : '\u00a0'}</p>;
  })}</div>;
}

export default function MeetingNotes({ familyId, meetingId, onVersion, archive = false }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const key = `famo-meeting-notes:${user?.id}:${familyId}:${meetingId}`;
  const [server, setServer] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [messageKey, setMessageKey] = useState('');
  const [conflict, setConflict] = useState(null);
  const [reload, setReload] = useState(0);
  const current = useRef({ content: '', version: 0, dirty: false });
  const generation = useRef(0);
  const latestVersion = useRef(0);
  const onVersionRef = useRef(onVersion);
  onVersionRef.current = onVersion;
  const persist = () => {
    try {
      if (current.current.dirty) sessionStorage.setItem(key, JSON.stringify(current.current));
      else sessionStorage.removeItem(key);
    } catch {
      /* The unsaved draft remains in this tab. */
    }
  };
  useEffect(() => {
    const gen = generation;
    const epoch = ++gen.current;
    let pending = false;
    latestVersion.current = 0;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* Ignore invalid local drafts. */ }
    current.current = saved && typeof saved.content === 'string' && Number.isInteger(saved.version) ? { ...saved, dirty: true } : { content: '', version: 0, dirty: false };
    setDraft(current.current.content);
    setServer(null);
    setError(null);
    setBusy(false);
    setConflict(null);
    setMessageKey('');
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await callMeetingAssets(supabase, { familyId, meetingId, action: 'notes_read' });
        if (epoch !== gen.current || result.version < latestVersion.current) return;
        latestVersion.current = result.version;
        onVersionRef.current?.(result.content ? result.version : 0);
        setServer(result);
        setError(null);
        if (!current.current.dirty) {
          current.current = { content: result.content, version: result.version, dirty: false };
          setDraft(result.content);
        }
      } catch (e) {
        if (epoch === gen.current) {
          setError(e.message);
          if (['family_membership_required', 'meeting_removed', 'meeting_audience_denied', 'meeting_changed'].includes(e.message)) setServer(null);
        }
      } finally {
        pending = false;
      }
    };
    const warn = event => { if (current.current.dirty) { event.preventDefault(); event.returnValue = ''; } };
    void load();
    const timer = setInterval(load, 5000);
    window.addEventListener('beforeunload', warn);
    window.addEventListener('online', load);
    return () => {
      ++gen.current;
      clearInterval(timer);
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('online', load);
    };
  }, [familyId, meetingId, key, reload]);
  const change = value => {
    current.current = { ...current.current, content: value, dirty: true };
    setDraft(value);
    setMessageKey('');
    persist();
  };
  const save = async () => {
    if (busy || !server?.can_edit) return;
    const epoch = generation.current;
    const content = current.current.content;
    const version = conflict?.version ?? current.current.version;
    setBusy(true);
    setError(null);
    try {
      const result = await callMeetingAssets(supabase, { familyId, meetingId, action: 'notes_save', content, version });
      if (epoch !== generation.current) return;
      latestVersion.current = Math.max(latestVersion.current, result.version);
      onVersion?.(result.content ? result.version : 0);
      setServer(result);
      if (result.conflict) {
        setConflict(result);
        return;
      }
      setConflict(null);
      current.current = { content: current.current.content, version: result.version, dirty: current.current.content !== content };
      persist();
      setMessageKey('saved');
    } catch (e) {
      if (epoch === generation.current) setError(e.message);
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(server?.can_edit ? draft : server?.content || '');
      setMessageKey('copied');
    } catch {
      setError('meeting_copy_failed');
    }
  };
  return <section className="meeting-notes" aria-label={t('s4.familyMeet.notes.sharedNotes')}>
    <header><h3>{t('s4.familyMeet.notes.sharedNotes')}</h3><button className="meeting-button" disabled={!server} onClick={copy}><Copy size={16}/>{t('s4.familyMeet.notes.copy')}</button></header>
    {archive && server?.can_delete && <MeetingDeleteAction familyId={familyId} meetingId={meetingId} kind="notes" label={t('s4.familyMeet.notes.deleteNotes')} onDeleted={() => { sessionStorage.removeItem(key); setReload(value => value + 1); }}/>}
    {error && <p role="alert">{meetingAssetMessage(error)}</p>}
    {!server ? <p role="status">{t('s4.familyMeet.notes.loading')}</p> : <>
      {server.can_edit ? <>
        <label htmlFor={`notes-${meetingId}`}>{t('s4.familyMeet.notes.editorLabel')}</label>
        <textarea id={`notes-${meetingId}`} maxLength={50000} value={draft} onChange={e => change(e.target.value)} dir="auto" rows={8}/>
        {conflict && <div role="alert"><p>{t('s4.familyMeet.notes.conflictWarning')}</p><NoteText content={conflict.content}/></div>}
        <button className="meeting-button meeting-button--primary" disabled={busy || !current.current.dirty} onClick={save}><Save size={16}/>{busy ? t('s4.familyMeet.notes.saving') : conflict ? t('s4.familyMeet.notes.saveMyVersion') : t('s4.familyMeet.notes.saveNotes')}</button>
        {current.current.dirty && <small role="status">{t('s4.familyMeet.notes.unsavedDraft')}</small>}
        {draft && <><h4>{t('s4.familyMeet.notes.preview')}</h4><NoteText content={draft}/></>}
      </> : server.content ? <NoteText content={server.content}/> : <p>{t('s4.familyMeet.notes.emptyHint')}</p>}
    </>}
    {messageKey && <p role="status">{t(`s4.familyMeet.notes.${messageKey}`)}</p>}
  </section>;
}

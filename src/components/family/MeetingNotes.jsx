import React,{useEffect,useRef,useState} from 'react';
import MeetingDeleteAction from './MeetingDeleteAction';
import {Copy,Save} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets,meetingAssetMessage} from '@/lib/familyMeetingAssets';
import {noteLinks} from '@/lib/meetingNotes';

function NoteText({content}) {
 return <div className="meeting-notes__text" dir="auto">{content.split('\n').map((line,index)=>{
   const bullet=/^\s*[-*•]\s+/.test(line),text=bullet?line.replace(/^\s*[-*•]\s+/,''):line;
   const children=noteLinks(text).map((part,i)=>part.href?<a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>:<React.Fragment key={i}>{part.text}</React.Fragment>);
   return bullet?<ul key={index}><li>{children}</li></ul>:<p key={index}>{children.length?children:'\u00a0'}</p>;
 })}</div>;
}

export default function MeetingNotes({familyId,meetingId,ar=false,onVersion,archive=false}) {
 const {user}=useAuth(),t=(en,arabic)=>ar?arabic:en;
 const key=`famo-meeting-notes:${user?.id}:${familyId}:${meetingId}`;
 const [server,setServer]=useState(null),[draft,setDraft]=useState(''),[error,setError]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[conflict,setConflict]=useState(null);
 const [reload,setReload]=useState(0);
 const current=useRef({content:'',version:0,dirty:false}),generation=useRef(0),latestVersion=useRef(0);
 const persist=()=>{try{if(current.current.dirty)sessionStorage.setItem(key,JSON.stringify(current.current));else sessionStorage.removeItem(key);}catch{/* The unsaved draft remains in this tab. */}};
 useEffect(()=>{
  const epoch=++generation.current;let pending=false;latestVersion.current=0;
  let saved=null;try{saved=JSON.parse(sessionStorage.getItem(key));}catch{/* Ignore invalid local drafts. */}
  current.current=saved&&typeof saved.content==='string'&&Number.isInteger(saved.version)?{...saved,dirty:true}:{content:'',version:0,dirty:false};
  setDraft(current.current.content);setServer(null);setError(null);setBusy(false);setConflict(null);setMessage('');
  const load=async()=>{if(pending)return;pending=true;try{const result=await callMeetingAssets(supabase,{familyId,meetingId,action:'notes_read'});if(epoch!==generation.current||result.version<latestVersion.current)return;latestVersion.current=result.version;onVersion?.(result.content?result.version:0);setServer(result);setError(null);if(!current.current.dirty){current.current={content:result.content,version:result.version,dirty:false};setDraft(result.content);}}catch(e){if(epoch===generation.current){setError(e.message);if(['family_membership_required','meeting_removed','meeting_audience_denied','meeting_changed'].includes(e.message))setServer(null);}}finally{pending=false;}};
  const warn=event=>{if(current.current.dirty){event.preventDefault();event.returnValue='';}};
  void load();const timer=setInterval(load,5000);window.addEventListener('beforeunload',warn);window.addEventListener('online',load);
  return()=>{++generation.current;clearInterval(timer);window.removeEventListener('beforeunload',warn);window.removeEventListener('online',load);};
 },[familyId,meetingId,key,reload]);
 const change=value=>{current.current={...current.current,content:value,dirty:true};setDraft(value);setMessage('');persist();};
 const save=async()=>{
  if(busy||!server?.can_edit)return;const epoch=generation.current,content=current.current.content,version=conflict?.version??current.current.version;
  setBusy(true);setError(null);try{
   const result=await callMeetingAssets(supabase,{familyId,meetingId,action:'notes_save',content,version});if(epoch!==generation.current)return;
   latestVersion.current=Math.max(latestVersion.current,result.version);onVersion?.(result.content?result.version:0);setServer(result);if(result.conflict){setConflict(result);return;}
   setConflict(null);current.current={content:current.current.content,version:result.version,dirty:current.current.content!==content};persist();setMessage(t('Saved','تم الحفظ'));
  }catch(e){if(epoch===generation.current)setError(e.message);}finally{if(epoch===generation.current)setBusy(false);}
 };
 const copy=async()=>{try{await navigator.clipboard.writeText(server?.can_edit?draft:server?.content||'');setMessage(t('Copied','تم النسخ'));}catch{setError('meeting_copy_failed');}};
 return <section className="meeting-notes" aria-label={t('Shared Notes','الملاحظات المشتركة')}>
  <header><h3>{t('Shared Notes','الملاحظات المشتركة')}</h3><button className="meeting-button" disabled={!server} onClick={copy}><Copy size={16}/>{t('Copy','نسخ')}</button></header>
  {archive&&server?.can_delete&&<MeetingDeleteAction familyId={familyId} meetingId={meetingId} kind="notes" label={t('Delete notes','حذف الملاحظات')} ar={ar} onDeleted={()=>{sessionStorage.removeItem(key);setReload(value=>value+1);}}/>}
  {error&&<p role="alert">{meetingAssetMessage(error,ar)}</p>}
  {!server?<p role="status">{t('Loading notes…','جاري تحميل الملاحظات…')}</p>:<>
   {server.can_edit?<><label htmlFor={`notes-${meetingId}`}>{t('Text, bullet lists and links. Save your changes to share them.','نصوص وقوائم وروابط. احفظ التعديلات لمشاركتها.')}</label><textarea id={`notes-${meetingId}`} maxLength={50000} value={draft} onChange={e=>change(e.target.value)} dir="auto" rows={8}/>
    {conflict&&<div role="alert"><p>{t('Someone else updated these notes. Your draft is safe. Review their version below before saving yours. Both saved versions are retained.','شخص تاني عدّل الملاحظات. مسودتك محفوظة. راجع نسخته بالأسفل قبل حفظ نسختك. النسخ المحفوظة لا تُحذف.')}</p><NoteText content={conflict.content}/></div>}
    <button className="meeting-button meeting-button--primary" disabled={busy||!current.current.dirty} onClick={save}><Save size={16}/>{busy?t('Saving…','جاري الحفظ…'):conflict?t('Save my version','حفظ نسختي'):t('Save notes','حفظ الملاحظات')}</button>
    {current.current.dirty&&<small role="status">{t('Unsaved draft kept in this tab.','مسودة غير منشورة محفوظة في هذا التبويب.')}</small>}
    {draft&&<><h4>{t('Preview','معاينة')}</h4><NoteText content={draft}/></>}
   </>:server.content?<NoteText content={server.content}/>:<p>{t('Meeting notes will appear here.','ملاحظات اللقاء هتظهر هنا.')}</p>}
  </>}{message&&<p role="status">{message}</p>}
 </section>;
}

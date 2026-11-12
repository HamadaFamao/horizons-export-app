import React,{useEffect,useRef,useState} from 'react';
import MeetingDeleteAction from './MeetingDeleteAction';
import { Download,File,Upload } from 'lucide-react';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets,uploadMeetingFile,meetingAssetMessage,MEETING_FILE_ACCEPT} from '@/lib/familyMeetingAssets';
export default function MeetingFiles({familyId,meetingId,canUpload=false,ar=false,onFilesCount}) {
  const [state,setState]=useState({files:[],loading:true,error:null}),[busy,setBusy]=useState(false),[downloading,setDownloading]=useState(null);
  const input=useRef(null),generation=useRef(0),attempt=useRef(null),t=(en,arabic)=>ar?arabic:en;
  const [failed,setFailed]=useState(false),[renaming,setRenaming]=useState(null),[name,setName]=useState('');
  useEffect(()=>{
    const epoch=++generation.current;let pending=false;
    setState({files:[],loading:true,error:null});
    const load=async()=>{if(pending)return;pending=true;try{const result=await callMeetingAssets(supabase,{familyId,meetingId});if(epoch===generation.current){onFilesCount?.(result.files.length);setState({...result,loading:false,error:null});}}catch(error){if(epoch===generation.current)setState(previous=>({...previous,loading:false,error:error.message}));}finally{pending=false;}};
    void load();const timer=setInterval(load,7000);return()=>{++generation.current;clearInterval(timer);};
  },[familyId,meetingId]);
  const upload=async event=>{
    if(event){const file=event.target.files?.[0];event.target.value='';if(!file||busy)return;attempt.current={file,uploadId:crypto.randomUUID()};}
    if(!attempt.current||busy)return;
    const epoch=generation.current;setBusy(true);setState(previous=>({...previous,error:null}));
    try{const result=await uploadMeetingFile(supabase,{familyId,meetingId,...attempt.current});if(epoch===generation.current){setState({...result,loading:false,error:null});setFailed(false);attempt.current=null;}}
    catch(error){if(epoch===generation.current){setState(previous=>({...previous,error:error.message}));setFailed(true);}}
    finally{if(epoch===generation.current)setBusy(false);}
  };
  const manage=async(action,file)=>{const epoch=generation.current;setBusy(true);try{const result=await callMeetingAssets(supabase,{familyId,meetingId,action,fileId:file.id,name});if(epoch===generation.current){onFilesCount?.(result.files.length);setState({...result,loading:false,error:null});setRenaming(null);}}catch(error){if(epoch===generation.current)setState(previous=>({...previous,error:error.message}));}finally{if(epoch===generation.current)setBusy(false);}};
  const download=async file=>{const epoch=generation.current;setDownloading(file.id);try{const result=await callMeetingAssets(supabase,{familyId,meetingId,fileId:file.id,action:'download'});if(epoch!==generation.current)return;const link=document.createElement('a');link.href=result.url;link.download=file.name;link.rel='noopener';document.body.appendChild(link);link.click();link.remove();}catch(error){if(epoch===generation.current)setState(previous=>({...previous,error:error.message}));}finally{if(epoch===generation.current)setDownloading(null);}};
  return <section className="meeting-files" aria-label={t('Meeting files','ملفات اللقاء')}>
    {canUpload&&<div className="meeting-files__upload"><input type="file" accept={MEETING_FILE_ACCEPT} ref={input} hidden onChange={upload}/><button className="meeting-button" disabled={busy} onClick={()=>input.current?.click()}><Upload size={16}/>{busy?t('Uploading…','جاري الرفع…'):t('Share a file','مشاركة ملف')}</button><small>{t('Up to 25 MB. Saved in this meeting’s archive.','لحد 25 ميجابايت. بيتحفظ في أرشيف اللقاء.')}</small></div>}
    {state.error&&<p role="alert">{meetingAssetMessage(state.error,ar)}</p>}
    {failed&&<button className="meeting-button" disabled={busy} onClick={()=>upload()}>{t('Retry upload','إعادة الرفع')}</button>}
    <p>{t('Documents, PDF, Office, images and ZIP · up to 25 MB.','مستندات وPDF وOffice وصور وZIP · حتى 25 ميجابايت.')}</p>
    {state.loading?<p role="status">{t('Loading files…','جاري تحميل الملفات…')}</p>:state.files.length?<ul>{state.files.map(file=><li key={file.id}><File size={20}/><div><strong dir="auto">{file.name}{file.hidden?' · '+t('Hidden','مخفي'):''}</strong><small>{file.uploaded_by} · {(file.size/1048576).toFixed(1)} MB</small></div><button className="meeting-button" disabled={!!downloading} aria-label={`${t('Download','تحميل')} ${file.name}`} onClick={()=>download(file)}><Download size={17}/></button>{state.can_manage&&<div className="meeting-files__manage">{renaming===file.id?<><input aria-label={t('File name','اسم الملف')} value={name} maxLength={180} onChange={e=>setName(e.target.value)}/><button className="meeting-button" disabled={busy} onClick={()=>manage('file_rename',file)}>{t('Save name','حفظ الاسم')}</button><button className="meeting-button" onClick={()=>setRenaming(null)}>{t('Cancel','إلغاء')}</button></>:<button className="meeting-button" disabled={busy} onClick={()=>{setName(file.name);setRenaming(file.id);}}>{t('Rename','تعديل الاسم')}</button>}<button className="meeting-button" disabled={busy} onClick={()=>manage(file.hidden?'file_restore':'file_hide',file)}>{file.hidden?t('Restore','استعادة'):t('Hide','إخفاء')}</button></div>}{state.can_delete&&state.meeting?.ended_at&&<MeetingDeleteAction familyId={familyId} meetingId={meetingId} itemId={file.id} kind="file" label={t('Delete file','حذف الملف')} ar={ar} onDeleted={()=>{setState(previous=>({...previous,files:previous.files.filter(item=>item.id!==file.id)}));onFilesCount?.(state.files.length-1);}}/>}</li>)}</ul>:<p>{t('Files shared here stay with this meeting.','الملفات اللي تشاركوها هنا هتفضل مع اللقاء.')}</p>}
  </section>;
}

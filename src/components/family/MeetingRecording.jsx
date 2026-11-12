import React,{useState} from 'react';
import {Disc,Download,Square} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import MeetingDeleteAction from './MeetingDeleteAction';
import useMeetingRecording from '@/hooks/useMeetingRecording';
export function recordingMessage(code,ar=false){
 const messages={
  starting:['Starting recording… Everyone in this meeting will be recorded.','جاري بدء التسجيل… كل الموجودين في اللقاء هيتم تسجيلهم.'],
  active:['Recording · Voice, camera and shared screen are being recorded.','جاري التسجيل · الصوت والكاميرا والشاشة المشتركة بيتم تسجيلهم.'],
  stopping:['Finishing the recording…','جاري إنهاء التسجيل…'],
  ready:['Recording saved. It will be available in the archive after this meeting ends.','التسجيل اتحفظ. هيكون متاح في الأرشيف بعد انتهاء اللقاء.'],
  failed:['Recording could not be saved. The meeting continues normally.','التسجيل ما اتحفظش. اللقاء مستمر بشكل طبيعي.'],
  recording_not_configured:['Recording storage is not connected yet.','مخزن التسجيلات لسه مش متصل.'],
  recording_start_pending:['Recording was requested. We are checking its status; please wait before trying again.','تم طلب التسجيل. بنتحقق من حالته؛ انتظر قبل المحاولة تاني.'],
  recording_not_ready:['The recording is still processing. Try again shortly.','التسجيل لسه بيتجهز. حاول بعد شوية.'],
  family_leader_required:['Meeting recording is controlled by the Leader, or a Moderator while the Leader is away.','تسجيل اللقاء للقائد، أو للمشرف أثناء غياب القائد.'],
 };
 return (messages[code]||['Could not update recording status. Please retry.','مش قادرين نحدّث حالة التسجيل. حاول تاني.'])[ar?1:0];
}
export function MeetingRecordingNotice({recording,ar=false}) {
 const current=recording?.data?.recordings?.[0],message=recording?.error||current?.status;
 return message?<p className={`family-meeting__notice meeting-recording-notice${current?.status==='active'?' meeting-recording-notice--active':''}`} role="status"><Disc size={16}/>{recordingMessage(message,ar)}</p>:null;
}
export function MeetingRecordingControl({recording,host,connected,ar=false}) {
 const [confirm,setConfirm]=useState(false),t=(en,arabic)=>ar?arabic:en;
 const active=recording?.data?.recordings?.find(r=>['starting','active','stopping'].includes(r.status));
 const busy=recording?.pending||active?.status==='stopping';
 return <><button className="meeting-button" disabled={!host||!connected||busy||!recording?.data?.available} title={recording?.data&&!recording.data.available?t('Recording has not been enabled yet.','تسجيل اللقاءات لسه مش مفعّل.'):undefined} onClick={()=>active?recording.run('recording_stop',active.id):setConfirm(true)}>{active?<Square size={16}/>:<Disc size={16}/>}<span>{active?t('Stop recording','إيقاف التسجيل'):recording?.data?.available===false?t('Recording unavailable','التسجيل غير متاح'):t('Record meeting','تسجيل اللقاء')}</span></button>
 <Dialog open={confirm&&host&&connected} onOpenChange={setConfirm}><DialogContent dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Record this meeting?','تسجيل اللقاء؟')}</DialogTitle><DialogDescription>{t('Voice, camera video and the shared screen will be recorded. Everyone will see a recording indicator. The recording will be saved privately for your Family in the Meeting Archive after the meeting ends.','الصوت والكاميرا والشاشة المشتركة هيتم تسجيلهم. كل المشاركين هيشوفوا علامة التسجيل. التسجيل هيتحفظ لعيلتكم بشكل خاص في أرشيف اللقاء بعد انتهائه.')}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" onClick={()=>setConfirm(false)}>{t('Cancel','إلغاء')}</button><button className="meeting-button meeting-button--primary" disabled={busy} onClick={()=>{setConfirm(false);void recording.run('recording_start',crypto.randomUUID());}}>{t('Start recording','ابدأ التسجيل')}</button></DialogFooter></DialogContent></Dialog></>;
}
export function MeetingArchivedRecordings({familyId,meetingId,ar=false,canDelete=false}) {
 const recording=useMeetingRecording(familyId,meetingId),t=(en,arabic)=>ar?arabic:en;
 const download=async record=>{const result=await recording.run('recording_download',record.id);if(result?.url){const link=document.createElement('a');link.href=result.url;link.download='Famo-meeting.mp4';link.rel='noopener';document.body.appendChild(link);link.click();link.remove();}};
 if(!recording.data?.recordings?.length&&!recording.error)return null;
 return <section className="meeting-archive__recordings" aria-label={t('Recordings','التسجيلات')}><h3>{t('Recordings','التسجيلات')}</h3>{recording.error&&<p role="alert">{recordingMessage(recording.error,ar)}</p>}{recording.data?.recordings?.map(record=><div key={record.id}><Disc size={18}/><span>{new Date(record.created_at).toLocaleTimeString(ar?'ar':'en',{hour:'2-digit',minute:'2-digit'})} · {record.status==='ready'?t('Ready','جاهز'):recordingMessage(record.status,ar)}</span>{record.downloadable&&<button className="meeting-button" disabled={recording.pending} onClick={()=>download(record)}><Download size={16}/>{t('Download','تحميل')}</button>}{canDelete&&<MeetingDeleteAction familyId={familyId} meetingId={meetingId} itemId={record.id} kind="recording" label={t('Delete recording entry','حذف إدخال التسجيل')} ar={ar} onDeleted={()=>recording.run('recording_read')}/>}</div>)}</section>;
}

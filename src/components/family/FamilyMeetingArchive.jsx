import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowLeft,Archive} from 'lucide-react';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets,meetingAssetMessage} from '@/lib/familyMeetingAssets';
import {FAMILY_STUDIO_PATH} from '@/lib/familyStudio';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingFiles from './MeetingFiles';
import {MeetingArchivedRecordings} from './MeetingRecording';
import './family-meeting.css';
function ArchivedMeeting({familyId,meeting,ar}) {
 const [open,setOpen]=useState(false);
 return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary><strong dir="auto">{meeting.title}</strong><span>{new Date(meeting.started_at).toLocaleString(ar?'ar':'en')} · {meeting.files} {ar?'ملفات':'files'}</span></summary>{open&&<><MeetingArchivedRecordings familyId={familyId} meetingId={meeting.id} ar={ar}/><MeetingFiles familyId={familyId} meetingId={meeting.id} ar={ar}/></>}</details>;
}
export default function FamilyMeetingArchive({family}) {
  const {i18n}=useTranslation(),ar=i18n.language?.startsWith('ar'),t=(en,arabic)=>ar?arabic:en;
  const [items,setItems]=useState([]),[pending,setPending]=useState(false),[error,setError]=useState(null),[more,setMore]=useState(false),[before,setBefore]=useState(null),[retry,setRetry]=useState(0);
  useEffect(()=>{if(!family?.id)return;let valid=true;setPending(true);setError(null);callMeetingAssets(supabase,{familyId:family.id,action:'archive',before}).then(result=>{if(valid){setItems(previous=>before?[...previous,...result.meetings.filter(m=>!previous.some(old=>old.id===m.id))]:result.meetings);setMore(result.meetings.length===30);}}).catch(error=>{if(valid)setError(error.message);}).finally(()=>{if(valid)setPending(false);});return()=>{valid=false;};},[family?.id,before,retry]);
  if(!family)return <FamilyHeadquarters family={null}/>;
  return <main className="family-meeting" dir={ar?'rtl':'ltr'}><div className="family-meeting__shell"><header className="family-meeting__navigation"><Link to={FAMILY_STUDIO_PATH}><ArrowLeft size={16}/>{t('Back to Studio','الرجوع للاستوديو')}</Link><span>FAMILY STUDIO</span></header><section className="family-meeting__room meeting-archive"><header><p className="family-meeting__eyebrow" dir="auto">{family.name}</p><h1><Archive size={25}/>{t('Meeting Archive','أرشيف اللقاءات')}</h1><p>{t('Your conversations, and what you shared along the way.','لقاءاتكم، والحاجات اللي شاركتوها سوا.')}</p></header>{error&&<p role="alert">{meetingAssetMessage(error,ar)} <button className="meeting-button" onClick={()=>setRetry(value=>value+1)}>{t('Retry','حاول تاني')}</button></p>}{!items.length&&!pending&&!error&&<p>{t('Finished meetings will appear here automatically.','اللقاءات المنتهية هتظهر هنا تلقائيًا.')}</p>}{items.map(meeting=><ArchivedMeeting key={meeting.id} familyId={family.id} meeting={meeting} ar={ar}/>)}{pending&&<p role="status">{t('Loading meetings…','جاري تحميل اللقاءات…')}</p>}{more&&!pending&&<button className="meeting-button" onClick={()=>setBefore(items.at(-1).ended_at)}>{t('Older meetings','لقاءات أقدم')}</button>}</section></div></main>;
}

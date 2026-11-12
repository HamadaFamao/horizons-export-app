import React,{useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowLeft,Archive} from 'lucide-react';
import {supabase} from '@/lib/supabaseClient';
import {callMeetingAssets,meetingAssetMessage} from '@/lib/familyMeetingAssets';
import {FAMILY_STUDIO_PATH} from '@/lib/familyStudio';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingCard from './MeetingCard';
import MeetingDeleteAction from './MeetingDeleteAction';
import './family-meeting.css';
export default function FamilyMeetingArchive({family}) {
  const {i18n}=useTranslation(),ar=i18n.language?.startsWith('ar'),t=(en,arabic)=>ar?arabic:en;
  const [search]=useSearchParams(),selected=search.get('meeting');
  const [deletions,setDeletions]=useState([]);
  const [canDelete,setCanDelete]=useState(false);
  const [items,setItems]=useState([]),[pending,setPending]=useState(false),[error,setError]=useState(null),[more,setMore]=useState(false),[before,setBefore]=useState(null),[retry,setRetry]=useState(0);
  useEffect(()=>{if(!family?.id)return;let valid=true;setPending(true);setError(null);if(!before||selected)setItems([]);callMeetingAssets(supabase,{familyId:family.id,action:selected?'card':'archive',meetingId:selected||undefined,before}).then(result=>{if(valid){setCanDelete(result.can_delete===true);setDeletions(result.pending_deletions||[]);if(selected)result={meetings:[result]};setItems(previous=>before&&!selected?[...previous,...result.meetings.filter(m=>!previous.some(old=>old.id===m.id))]:result.meetings);setMore(!selected&&result.meetings.length===30);}}).catch(error=>{if(valid)setError(error.message);}).finally(()=>{if(valid)setPending(false);});return()=>{valid=false;};},[family?.id,before,retry,selected]);
  if(!family)return <FamilyHeadquarters family={null}/>;
  return <main className="family-meeting" dir={ar?'rtl':'ltr'}><div className="family-meeting__shell"><header className="family-meeting__navigation"><Link to={FAMILY_STUDIO_PATH}><ArrowLeft size={16}/>{t('Back to Studio','الرجوع للاستوديو')}</Link><span>FAMILY STUDIO</span></header><section className="family-meeting__room meeting-archive"><header><p className="family-meeting__eyebrow" dir="auto">{family.name}</p><h1><Archive size={25}/>{t('Meeting Archive','أرشيف اللقاءات')}</h1><p>{t('Your conversations, and what you shared along the way.','لقاءاتكم، والحاجات اللي شاركتوها سوا.')}</p></header>{error&&<p role="alert">{meetingAssetMessage(error,ar)} <button className="meeting-button" onClick={()=>setRetry(value=>value+1)}>{t('Retry','حاول تاني')}</button></p>}{!items.length&&!pending&&!error&&<p>{t('Finished meetings will appear here automatically.','اللقاءات المنتهية هتظهر هنا تلقائيًا.')}</p>}{selected&&<Link className="meeting-button" to="/profile?space=family-archive" onClick={()=>setBefore(null)}>{t('All meetings','كل اللقاءات')}</Link>}{canDelete&&!selected&&<MeetingDeleteAction familyId={family.id} kind="history" label={t('Delete entire meeting history','حذف سجل اللقاءات بالكامل')} ar={ar} onDeleted={()=>{setItems([]);setBefore(null);setRetry(value=>value+1);}}/>}{deletions.map(job=><MeetingDeleteAction key={job.id} familyId={family.id} meetingId={job.meeting_id} itemId={job.item_id} operationId={job.id} kind={job.kind} label={t('Resume unfinished deletion','أكمل عملية حذف غير مكتملة')} ar={ar} onDeleted={()=>setRetry(value=>value+1)}/>)}{items.map(meeting=><MeetingCard key={meeting.id} expanded={!!selected} familyId={family.id} meeting={meeting} ar={ar} onDeleted={()=>{setItems(previous=>previous.filter(item=>item.id!==meeting.id));setRetry(value=>value+1);}}/>)}{pending&&<p role="status">{t('Loading meetings…','جاري تحميل اللقاءات…')}</p>}{more&&!pending&&<button className="meeting-button" onClick={()=>setBefore(items.at(-1).ended_at)}>{t('Older meetings','لقاءات أقدم')}</button>}</section></div></main>;
}

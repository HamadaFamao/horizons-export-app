import React,{useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import {X,Link as LinkIcon,Share2,MessageCircle,LockKeyhole} from 'lucide-react';
import FriendsPicker from './FriendsPicker';
import {externalSharePayload} from '@/lib/contentShare';
import './famo-share-sheet.css';
import useShareViewport from '@/hooks/useShareViewport';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {getOrCreateThread} from '@/lib/messageUtils';
import {sendLiveIndividualShare} from '@/lib/liveIndividualShare';
export default function ContentShareDialog({open,onOpenChange,content,ar=false,onShared,actions=[],children}) {
 const navigate=useNavigate(),[notice,setNotice]=useState(''),searchRef=useRef(null);
 const {user}=useAuth(),[recipient,setRecipient]=useState(null),[sending,setSending]=useState(false),[sentRecipient,setSentRecipient]=useState(null),sendLock=useRef(false);
 const inPlace=content?.kind==='live';
 const viewport=useShareViewport(open,searchRef);
 const t=(en,aa)=>ar?aa:en;
 const payload=externalSharePayload(content,window.location.origin),url=payload?.url;
 const close=value=>{if(sendLock.current)return;if(!value){setNotice('');setRecipient(null);setSentRecipient(null);}onOpenChange(value);};
 async function send(){if(sendLock.current||!recipient||sentRecipient===recipient.id)return;sendLock.current=true;setSending(true);setNotice('');try{await sendLiveIndividualShare({client:supabase,getThread:getOrCreateThread,actor:user?.id,recipient:recipient.id,content});setSentRecipient(recipient.id);setNotice(t('✓ Live shared successfully.','✓ تمت مشاركة البث.'));onShared?.();}catch(e){setNotice(e.message);}finally{sendLock.current=false;setSending(false);}}
 async function copy(){try{await navigator.clipboard.writeText(url);setNotice(t('Link copied.','الرابط اتنسخ.'));onShared?.();}catch{setNotice(t('Could not copy the link. Try again.','تعذر نسخ الرابط. حاول تاني.'));}}
 async function external(){if(!navigator.share)return copy();try{await navigator.share(payload);onShared?.();}catch(e){if(e.name!=='AbortError')setNotice(t('Sharing did not finish. Try again.','المشاركة مكملتش. حاول تاني.'));}}
 const shareActions=[{id:'friends',label:t('Share inside Famo','داخل Famo'),icon:MessageCircle,onClick:()=>searchRef.current?.focus()},{id:'copy',label:t('Copy Link','نسخ الرابط'),icon:LinkIcon,onClick:copy},{id:'external',label:t('Share externally','مشاركة خارجية'),icon:Share2,onClick:external},...actions];
 return <Dialog.Root open={open} onOpenChange={close}><Dialog.Portal><Dialog.Overlay className="famo-share-backdrop"/><Dialog.Content className="famo-share-sheet" data-keyboard={viewport.typing || undefined} style={viewport.style} dir={ar?'rtl':'ltr'} onOpenAutoFocus={e=>{e.preventDefault();e.currentTarget?.focus?.();}}>
 <div className="famo-share-handle" aria-hidden="true"/>
 <header className="famo-share-header"><Dialog.Title>{t('Share','مشاركة')}</Dialog.Title><Dialog.Close className="famo-share-close" aria-label={t('Close','إغلاق')}><X size={20}/></Dialog.Close></header>
 {!payload?<p role="alert">{t('This content cannot be shared right now.','المحتوى ده مش متاح للمشاركة دلوقتي.')}</p>:<>
 <FriendsPicker selectedId={recipient?.id} variant="share" disabled={sending} hint={inPlace?t('Choose a friend, then Send. You stay in Live.','اختار صديق واضغط إرسال. هتفضل داخل البث.'):undefined} searchRef={searchRef} ar={ar} actionLabel={t('Share with','شارك مع')} onSelect={person=>{if(inPlace){setRecipient(person);setNotice('');return;}close(false);navigate(`/messages/${person.id}`,{state:{contentShare:{kind:content.kind,id:String(content.id),recipient:person.id}}});}}/>
 {inPlace&&recipient&&<button className="famo-share-send" type="button" disabled={sending||sentRecipient===recipient.id} aria-busy={sending} onClick={send}>{sending?t('Sending…','جاري الإرسال…'):sentRecipient===recipient.id?t('✓ Sent','✓ تم الإرسال'):t(`Send to ${recipient.name}`,`إرسال إلى ${recipient.name}`)}</button>}
 <div className="famo-share-actions" aria-label={t('Sharing actions','طرق المشاركة')}>{shareActions.map(({id,label,icon:Icon=Share2,onClick,disabled})=><button type="button" key={id} disabled={disabled} onClick={onClick}><span className={`famo-share-action-icon famo-share-action-${id}`}><Icon size={23} aria-hidden="true"/></span><span>{label}</span></button>)}</div></>}
 {children}
 <Dialog.Description className="famo-share-privacy"><LockKeyhole size={14} aria-hidden="true"/><span>{inPlace?t('Chat and Live access rules still apply.','صلاحيات الشات والبث تظل مطبقة.'):t('Access rules still apply. Opening chat leaves this page.','صلاحيات الدخول زي ما هي. فتح الشات هيخرجك من الصفحة دي.')}</span></Dialog.Description>
 <div className="famo-share-status" role="status" aria-live="polite">{notice}</div>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}


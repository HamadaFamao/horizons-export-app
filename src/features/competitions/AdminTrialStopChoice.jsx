import React,{useRef,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {useCompetition} from './CompetitionContext';
export default function AdminTrialStopChoice({cycle,canAward,onChanged}){
 const {adapter,arabic:ar}=useCompetition();const [open,setOpen]=useState(false),[choice,setChoice]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const intent=useRef(adapter.draftContinuity?.read()?.stopIntent||null),alive=useRef(true);
 React.useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const stop=async()=>{
  if(!choice||busy)return;
  const context={competitionId:cycle.id,expectedRevision:cycle.revision,decision:choice};
  if(!intent.current||JSON.stringify(intent.current.context)!==JSON.stringify(context))intent.current={context,requestId:crypto.randomUUID()};
  adapter.draftContinuity?.write({...adapter.draftContinuity?.read(),stopIntent:intent.current});
  setBusy(true);setError('');
  try{await adapter.stopTrial({...context,requestId:intent.current.requestId});if(alive.current){setOpen(false);onChanged();}}
  catch(e){if(alive.current)setError(e.status===409?(ar?'قد تكون الحالة تغيّرت أو الخدمة مشغولة. أعد المحاولة بنفس الاختيار أو حدّث الصفحة لمعرفة الحالة.':'The state may have changed or the service is busy. Retry the same choice or refresh to check the result.'):e.message);}
  finally{if(alive.current)setBusy(false);}
 };
 return <Dialog.Root open={open} onOpenChange={v=>{if(!busy){setOpen(v);if(v){setChoice('');setError('');}}}}>
 <Dialog.Trigger asChild><button type="button" className="champ-button champ-button--quiet">{ar?'إيقاف المسابقة…':'Stop competition…'}</button></Dialog.Trigger>
 <Dialog.Portal><Dialog.Overlay className="champ-dialog-overlay"/><Dialog.Content className="champ-explainer champ-stop-dialog" dir={ar?'rtl':'ltr'}>
 <Dialog.Title className="champ-explainer-title">{ar?'كيف تريد إنهاء هذه المسابقة؟':'How should this competition end?'}</Dialog.Title>
 <Dialog.Description className="champ-explainer-description">{cycle.title}<br/>{ar?'اختر القرار يدويًا. بعد نجاح التنفيذ، يُحفظ القرار ولا يمكن تبديله.':'Choose explicitly. Once completed, this decision is saved and cannot be changed.'}</Dialog.Description>
 <fieldset className="champ-stop-options" disabled={busy}><legend>{ar?'القرار':'Decision'}</legend>
 <label><input type="radio" name="stop-choice" value="award" checked={choice==='award'} disabled={!canAward} onChange={()=>setChoice('award')}/><span><strong>{ar?'إنهاء ومنح الجوائز':'Finish and grant awards'}</strong><small>{ar?'تثبيت الترتيب الآن وصرف الجوائز المقررة للمستحقين، مرة واحدة فقط.':'Freeze the rankings now and grant configured awards to eligible winners, once only.'}</small></span></label>
 <label><input type="radio" name="stop-choice" value="cancel" checked={choice==='cancel'} onChange={()=>setChoice('cancel')}/><span><strong>{ar?'إلغاء دون منح جوائز':'Cancel without awards'}</strong><small>{ar?'إغلاق احتساب النقاط وحفظ السجل، دون فائزين أو أي صرف.':'Close scoring and preserve history, with no winners or awards.'}</small></span></label>
 </fieldset>
 {!canAward&&<p className="champ-warning">{ar?'المنح يحتاج حساب Admin مع صلاحية Championships & Rewards وفق سلطة VIP الحالية.':'Granting requires an authorized Admin with Championships & Rewards permission under the existing VIP authority.'}</p>}
 {error&&<p className="champ-error" role="alert">{error}</p>}
 <div className="champ-stop-actions"><button className="champ-button" disabled={busy||!choice} onClick={stop}>{busy?(ar?'جاري التنفيذ…':'Working…'):choice==='award'?(ar?'تأكيد الإنهاء ومنح الجوائز':'Confirm finish and grant awards'):choice==='cancel'?(ar?'تأكيد الإلغاء دون جوائز':'Confirm cancel without awards'):(ar?'اختر طريقة الإيقاف':'Choose a stop option')}</button>
 <Dialog.Close asChild><button className="champ-button champ-button--quiet" disabled={busy}>{ar?'رجوع':'Back'}</button></Dialog.Close></div>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

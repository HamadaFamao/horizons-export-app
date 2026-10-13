import React,{useEffect,useRef,useState} from 'react';
import {useCompetition} from './CompetitionContext';
import AdminGiftIdentity,{giftOption} from './AdminGiftIdentity';
import AdminTrialStopChoice from './AdminTrialStopChoice';
import {RewardsView} from './CompetitionViews';
export default function AdminTrialControls({workspace,onChanged}){
 const {adapter,arabic:ar}=useCompetition(),cfg=workspace.weekly_settings?.configuration;
 const current=workspace.competitions.find(c=>c.is_trial&&!c.cancellation_reason&&['active','scheduled','settlement_pending'].includes(c.state));
 const [giftId,setGiftId]=useState(()=>adapter.draftContinuity?.read()?.trialGiftId||'');
 const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const active=useRef(true),intent=useRef(adapter.draftContinuity?.read()?.trialIntent||null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const gift=workspace.gift_catalog.find(g=>g.id===Number(giftId));
 const maximum=(cfg?.reward_tiers||[]).reduce((sum,t)=>sum+(t.rank_to-t.rank_from+1)*t.rewards.reduce((n,r)=>n+(r.kind==='coins'?r.amount:0),0),0);
 const start=async()=>{
  if(busy||!cfg||!gift||!review)return;
  const body={giftId:gift.id,expectedRevision:workspace.weekly_settings.revision,coinsBudget:maximum};
  if(!window.confirm(ar?'نشر دورة التجربة وبدؤها الآن بالإعدادات المحفوظة؟ عند الإيقاف، تختار منح الجوائز أو الإلغاء بدونها.':'Publish and start the trial now using these saved settings? At stop, choose to grant awards or cancel without awards.'))return;
  if(!intent.current||JSON.stringify(intent.current.body)!==JSON.stringify(body))intent.current={body,requestId:crypto.randomUUID()};
  adapter.draftContinuity?.write({...adapter.draftContinuity?.read(),trialIntent:intent.current,trialGiftId:giftId});
  setBusy(true);setError('');
  try{await adapter.startTrial({...body,requestId:intent.current.requestId});if(!active.current)return;setReview(false);onChanged();}
  catch(e){if(active.current){setError(e.message);onChanged();}}finally{if(active.current)setBusy(false);}
 };
 return <section className="champ-form-section champ-trial-controls" aria-label="Trial competition controls">
 <h2>{ar?'تشغيل دورة تجريبية':'Run a trial competition'}</h2>
 <p>{ar?'البداية فورية، والنهاية عند الاثنين القادم 00:00 أوسلو. يظهر للمشارك عداد تنازلي. عند الإيقاف تختار منح الجوائز أو الإلغاء بدونها. الإطلاق الأسبوعي المعتاد مستقل عن التجربة.':'Starts immediately and ends next Monday at 00:00 Oslo. Participants see a countdown. At stop, choose to grant awards or cancel without awards. Regular weekly launch is separate.'}</p>
 {current?<><strong>{current.title}</strong><p>{ar?'التجربة منشورة. إعداداتها مجمّدة.':'The trial is published. Its settings are frozen.'}</p><AdminTrialStopChoice key={current.id} cycle={current} canAward={workspace.trial_awards_available} onChanged={onChanged}/></>:!cfg?<p className="champ-warning">{ar?'احفظ إعدادات الجوائز ومجموعة الهدايا أولًا.':'Save the reward settings and Gift pool first.'}</p>:<>
 <label>{ar?'هدية التجربة':'Trial Gift'}<select aria-label="Trial Gift" disabled={busy} value={giftId} onChange={e=>{setGiftId(e.target.value);setReview(false);}}><option value="">{ar?'اختر الهدية':'Choose Gift'}</option>{workspace.gift_catalog.filter(g=>g.is_active&&workspace.gift_pool.some(p=>p.enabled&&p.gift_id===g.id)).map(g=><option key={g.id} value={g.id}>{giftOption(g,ar)}</option>)}</select></label>
 {gift&&<div className="champ-selected-gift"><AdminGiftIdentity gift={gift}/></div>}
 <details><summary>{ar?'مراجعة الإعدادات المحفوظة قبل البدء':'Review saved settings before starting'}</summary><h3>{cfg.title}</h3><p>{cfg.eligibility_text}</p><RewardsView cycle={{...cfg,is_trial:true}} mode="sender"/><RewardsView cycle={{...cfg,is_trial:true}} mode="receiver"/></details>
 <p><strong>{ar?'ميزانية Coins الترويجية: ':'Promotional Coins budget: '}{maximum.toLocaleString(ar?'ar':'en')} Coins</strong></p>
 <label className="champ-trial-review"><input type="checkbox" checked={review} disabled={busy} onChange={e=>setReview(e.target.checked)}/>{ar?'راجعت الإعدادات المحفوظة وميزانية هذه الدورة.':'I reviewed the saved settings and this cycle’s budget.'}</label>
 <button type="button" className="champ-button" disabled={busy||!gift||!review} onClick={start}>{ar?'نشر وبدء التجربة الآن':'Publish and start trial now'}</button></>}
 {error&&<p className="champ-error" role="alert">{error}</p>}
 </section>;
}

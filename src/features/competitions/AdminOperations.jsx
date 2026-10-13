import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { rewardName } from './model';
const failures = {
 competition_busy_retry: ['التنفيذ مشغول. حدّث الحالة وأعد المحاولة.', 'Execution is busy. Refresh and retry.'],
 competition_budget_insufficient: ['الميزانية أقل من إجمالي الجوائز المحددة.', 'The budget must cover all configured Coin prizes.'],
 competition_budget_approval_required: ['اعتمد ميزانية نسخة المسودة الحالية أولًا.', 'Approve the current saved draft budget first.'],
 competition_budget_conflict: ['الاعتماد محفوظ بقيمة مختلفة. احفظ إصدارًا جديدًا قبل تغييره.', 'This revision already has a different approval. Save a new revision to change it.'],
 competition_publication_start_passed: ['موعد البداية فات؛ عدّل التوقيت واحفظ واعتمد من جديد.', 'The start time passed. Save a new schedule and approve it again.'],
 competition_reward_adapter_unavailable: ['مسار صرف نوع من الجوائز غير متاح.', 'A configured reward authority is unavailable.'],
 competition_reward_configuration_required: ['أكمل جوائز المُرسل والمُستقبل قبل النشر.', 'Configure both Sender and Receiver rewards before publishing.'],
 competition_rewards_incomplete: ['لسه فيه جوائز بدون إيصال صرف. أعد تحميل الحالة.', 'Some rewards have no receipt yet. Refresh the status.'],
 competition_gift_snapshot_stale: ['بيانات الهدية اتغيرت؛ احفظ المسودة واعتمدها من جديد.', 'The Gift changed. Save and approve the draft again.'],
};
const actions = {
 approve_budget: ['اعتماد الميزانية محليًا', 'Approve local budget'], publish: ['نشر البطولة محليًا', 'Publish locally'],
 start: ['بدء الدورة', 'Start cycle'], freeze: ['تجميد النتائج', 'Freeze results'],
 prepare: ['تجهيز سجل الجوائز', 'Prepare reward records'], finish: ['تأكيد اكتمال الصرف', 'Confirm rewards complete'],
 archive: ['أرشفة الدورة', 'Archive cycle'],
};
export default function AdminOperations({ cycle, dirty, disabled, onChanged, onBusy, launchPaused = false }) {
 const { adapter, arabic: ar } = useCompetition();
 const load = useCallback(signal => adapter.getOperations(cycle.id, { signal }), [adapter, cycle.id, cycle.revision]);
 const query = useCompetitionQuery(load, 'operations:' + cycle.id);
 const now = useServerNow(query.data?.server_time, query.receivedAt);
 const [limit, setLimit] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
 const active = useRef(true), inFlight = useRef(false);
 useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
 const s = query.data;
 useEffect(() => { setLimit(s?.approval?.coins_limit ?? s?.configured_maximum ?? ''); }, [s?.approval?.coins_limit, s?.configured_maximum]);
 const stale = !s || s.revision !== cycle.revision || s.state !== cycle.state;
 const blocked = busy || disabled || dirty || stale || !!query.error || query.refreshing;
 const execute = async (operation, grantId) => {
  if (blocked || inFlight.current || launchPaused && ['publish','start'].includes(operation)) return;
  inFlight.current = true; setBusy(true); onBusy(true); setError(''); setNotice('');
  try {
   await adapter.executeOperation({ competitionId: cycle.id, operation,
    ...(['approve_budget','publish'].includes(operation) ? { expectedRevision: cycle.revision } : {}),
    ...(operation === 'approve_budget' ? { coinsLimit: limit } : {}), ...(grantId ? { grantId } : {}) });
   if (!active.current) return;
   setNotice(ar ? 'تم تأكيد العملية على السيرفر المحلي.' : 'Confirmed by the local server.'); onChanged();
  } catch (e) {
   if (active.current) setError(failures[e.reason]?.[ar ? 0 : 1] || (ar ? 'تعذر تأكيد العملية. حدّث الحالة قبل إعادة المحاولة؛ الإيصال المحفوظ يمنع تكرار الصرف.' : 'Could not confirm this operation. Refresh before retrying; saved receipts prevent duplicate rewards.'));
  } finally {
   inFlight.current = false;
   if (active.current) { setBusy(false); onBusy(false); query.refresh(); }
  }
 };
 const button = (op, enabled = true) => <button type="button" className="champ-button champ-button--quiet" disabled={blocked || !enabled || launchPaused && ['publish','start'].includes(op)} onClick={() => execute(op)}>{actions[op][ar ? 0 : 1]}</button>;
 const paid = s?.grants.filter(g => g.state === 'granted').length ?? 0;
 return <section className="champ-form-section champ-operations" aria-label="Competition operations">
  <div className="champ-operations-heading"><div><small className="champ-eyebrow">LOCAL ONLY</small><h2>{ar ? 'اعتماد الميزانية وتشغيل البطولة' : 'Budget approval & competition operations'}</h2></div>
   <button type="button" className="champ-button champ-button--quiet" disabled={busy} onClick={() => { query.refresh(); onChanged(); }}>{ar ? 'تحديث الحالة' : 'Refresh status'}</button></div>
  <p className="champ-muted">{ar ? 'تنفيذ على السيرفر المحلي ببيانات الاختبار. الميزانية رصيد ترويجي من النظام. التشغيل من هذه الواجهة يدوي حاليًا.' : 'Local server execution with test data. Coins use a system promotional budget. Lifecycle operations are manual here.'}</p>
  {dirty && <p className="champ-warning">{ar ? 'احفظ التعديلات أولًا. أي حفظ جديد يحتاج إعادة اعتماد الميزانية.' : 'Save your changes first. Each new saved revision needs a new budget approval.'}</p>}
  {query.loading && <p role="status">{ar ? 'جاري قراءة الحالة…' : 'Loading operation status…'}</p>}
  {query.error && <p role="alert">{ar ? 'تعذر التحقق من الحالة؛ الأوامر متوقفة حتى التحديث.' : 'Status could not be verified. Refresh before running commands.'}</p>}
  {s && <>
   <div className="champ-operations-metrics">
    <div><span>{ar ? 'حالة الدورة' : 'Cycle state'}</span><strong data-testid="operation-state">{s.state}</strong></div>
    <div><span>{ar ? 'أقصى Coins للجوائز' : 'Maximum configured Coins'}</span><strong>{s.configured_maximum}</strong></div>
    <div><span>{ar ? 'الميزانية المعتمدة' : 'Approved budget'}</span><strong>{s.approval?.coins_limit ?? '—'}</strong></div>
    <div><span>{ar ? 'Coins المصروفة' : 'Coins paid'}</span><strong>{s.budget?.spent ?? '0'}</strong></div>
   </div>
   <p role="status" data-testid="budget-state">{s.approval?.current ? (ar ? 'الميزانية معتمدة لهذه النسخة' : 'Budget approved for this version') :
    s.approval ? (ar ? 'الاعتماد السابق قديم؛ مطلوب اعتماد النسخة الحالية' : 'Approval is stale; approve the current version') : (ar ? 'الميزانية لم تُعتمد بعد' : 'Budget not approved yet')}</p>
   {stale && <p className="champ-warning">{ar ? 'حالة الدورة اتغيرت. حدّث مساحة العمل.' : 'The cycle changed. Refresh the workspace.'}</p>}
   {s.unsupported_rewards.length > 0 && <p className="champ-warning">{ar ? 'النشر متوقف لعدم توفر صرف: ' : 'Publication blocked by unavailable reward authority: '}{s.unsupported_rewards.join(', ')}</p>}
   <div className="champ-operations-actions">
    {s.state === 'draft' && <>
     {s.can_approve_budget && <label>{ar ? 'حد ميزانية Coins' : 'Coin budget limit'}<input aria-label="Coin budget limit" inputMode="numeric" pattern="[0-9]+" value={limit} disabled={blocked} onChange={e => setLimit(e.target.value)}/></label>}
     {s.can_approve_budget && button('approve_budget', /^\d{1,18}$/.test(limit))}
     {s.can_publish && button('publish', s.approval?.current === true && s.unsupported_rewards.length === 0 && now < Date.parse(s.starts_at))}
    </>}
    {s.state === 'scheduled' && s.can_publish && now < Date.parse(s.ends_at) && button('start', now >= Date.parse(s.starts_at))}
    {['scheduled','active'].includes(s.state) && s.can_review && button('freeze', now >= Date.parse(s.ends_at))}
    {s.state === 'settlement_pending' && s.can_grant && button('prepare')}
    {s.state === 'settlement_pending' && s.can_review && button('finish', BigInt(paid) === BigInt(s.expected_grants) && !!s.closed_at)}
    {s.state === 'settled' && s.can_review && button('archive')}
   </div>
   {s.closed_at && <div className="champ-grant-status">
    <h3>{ar ? 'حالة صرف الجوائز' : 'Reward execution status'}</h3>
    <p>{ar ? 'إيصالات الصرف: ' : 'Reward receipts: '}<strong data-testid="grant-count">{paid} / {s.expected_grants}</strong></p>
    {BigInt(s.expected_grants) > BigInt(s.grants.length) && <p className="champ-warning">{ar ? 'سجلات جوائز لم تُجهّز بعد.' : 'Some reward records have not been prepared yet.'}</p>}
    <ul>{s.grants.map(g => <li key={g.grant_id} data-grant-id={g.grant_id}>
     <div><strong>{g.mode === 'sender' ? (ar ? 'مُرسل' : 'Sender') : (ar ? 'مُستقبل' : 'Receiver')} · #{g.rank}</strong><span>{rewardName(g.reward, ar)}{g.reward.kind === 'coins' ? ' · ' + g.reward.amount : g.reward.kind === 'vip' ? ' · L' + g.reward.tier + ' · ' + g.reward.days + (ar ? ' أيام' : ' days') : ''}</span></div>
     <span className={g.state === 'granted' ? 'champ-success' : 'champ-muted'}>{g.state === 'granted' ? (ar ? 'تم الصرف' : 'Granted') : g.state === 'pending' ? (ar ? 'بانتظار الصرف' : 'Pending') : (ar ? 'الصلاحية غير متاحة' : 'Authority unavailable')}</span>
     {g.granted_at && <time dateTime={g.granted_at}>{new Date(g.granted_at).toLocaleString(ar ? 'ar' : 'en')}</time>}
     {g.state === 'pending' && s.can_grant && s.state === 'settlement_pending' && <button type="button" className="champ-button champ-button--quiet" disabled={blocked} onClick={() => execute('grant', g.grant_id)}>{ar ? 'صرف محلي / إعادة محاولة' : 'Grant locally / retry'}</button>}
    </li>)}</ul>
   </div>}
   {s.events.length > 0 && <details><summary>{ar ? 'سجل تشغيل الدورة' : 'Lifecycle history'}</summary><ol>{s.events.map(e => <li key={e.operation}>{e.operation} · <time dateTime={e.occurred_at}>{new Date(e.occurred_at).toLocaleString(ar ? 'ar' : 'en')}</time></li>)}</ol></details>}
  </>}
  {notice && <p className="champ-success" role="status">{notice}</p>}
  {error && <p className="champ-error" role="alert">{error}</p>}
 </section>;
}

import RewardCatalogPicker from './RewardCatalogPicker';
import AdminTrialControls from './AdminTrialControls';
import AdminGiftIdentity, {giftOption} from './AdminGiftIdentity';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AdminChampionshipsHub, { championshipAdminLink } from './AdminChampionshipsHub';
import WeeklyDefaultsEditor from './WeeklyDefaultsEditor';
import { periodText } from './model';
import { Eye, Plus, Save, Trash2, Trophy, LockKeyhole } from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { CycleStatus, GiftArtwork, ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import CompetitionLeaderboard from './CompetitionLeaderboard';
import AdminOperations from './AdminOperations';
import CycleTargetCard from './CycleTargetCard';
import { restoreAdminWorkspace } from './admin-continuity';
import { CompetitionAdminAccessStatus, useCompetitionAdminAccess, canShowCompetitionAdmin } from './CompetitionAdminSession';
import { clone, MODES, newDraft, REWARD_KINDS, rewardName, safeArtwork, validateDraft, winnerCount } from './model';

function RewardEditor({ reward, onChange, onRemove, catalog, disabled, label }) {
  const { arabic: ar } = useCompetition();
  const number = event => event.target.value === '' ? null : Number(event.target.value);
  const set = (field, value) => onChange({ ...reward, [field]: value });
  return <div className="champ-reward-editor"><div className="champ-reward-editor-heading"><strong>{rewardName(reward, ar)}</strong><button type="button" className="champ-icon-button" disabled={disabled} aria-label={'Remove ' + label} onClick={onRemove}><Trash2 size={16}/></button></div>
    {reward.kind === 'coins' ? <label>{ar ? 'قيمة Coins' : 'Coin amount'}<input aria-label={'Coin amount ' + label} type="number" min="1" max="999999999" step="1" value={reward.amount ?? ''} onChange={e => set('amount', number(e))}/></label> :
      reward.kind === 'vip' ? <div className="champ-form-grid"><label>{ar ? 'مستوى VIP' : 'VIP level'}<select aria-label={'VIP level ' + label} value={reward.tier ?? ''} onChange={e => set('tier', number(e))}><option value="">{ar ? 'حدد المستوى' : 'Choose level'}</option>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label><label>{ar ? 'المدة بالأيام' : 'Duration in days'}<input aria-label={'VIP days ' + label} type="number" min="1" max="999" value={reward.days ?? ''} onChange={e => set('days', number(e))}/></label></div> :
        <div className="champ-form-grid"><RewardCatalogPicker catalog={catalog} kind={reward.kind} value={reward.item_id} label={label} ar={ar} disabled={disabled} onChange={item=>onChange({...reward,item_id:item?.id||'',revision:item?.revision??null})}/><label>{ar ? 'مدة اختيارية بالأيام' : 'Duration days (optional)'}<input aria-label={'Duration days ' + label} type="number" min="1" max="9999" value={reward.duration_days ?? ''} onChange={e => { const next = { ...reward }; if (!e.target.value) delete next.duration_days; else next.duration_days = number(e); onChange(next); }}/></label></div>}
  </div>;
}
export function TierEditor({ tier, index, onChange, onRemove, catalog, disabled, kind, onKindChange }) {
  const { arabic: ar } = useCompetition();
  const label = tier.mode + ' tier ' + (index + 1);
  const changeReward = (i, reward) => onChange({ ...tier, rewards: tier.rewards.map((r, at) => at === i ? reward : r) });
  const add = () => onChange({ ...tier, rewards: [...tier.rewards, kind === 'coins' ? { kind, amount: null } : kind === 'vip' ? { kind, tier: null, days: 7 } : { kind, item_id: '', revision: null }] });
  return <fieldset className="champ-tier-editor" disabled={disabled}><legend><span className="champ-tier-number">{ar ? 'فئة الجوائز ' : 'Reward tier '}{index + 1}</span></legend><div className="champ-tier-context"><strong className="champ-tier-position">{ar ? 'المركز ' : 'Winner position '}{tier.rank_from === tier.rank_to ? tier.rank_from : tier.rank_from + '–' + tier.rank_to}</strong><span className="champ-tier-mode">{tier.mode === 'sender' ? (ar ? 'جوائز المُرسلين' : 'Sender rewards') : (ar ? 'جوائز المُستقبلين' : 'Receiver rewards')}</span></div><p className="champ-tier-help">{ar ? 'كل الحقول والجوائز داخل هذا الكارت تخص المراكز الموضحة أعلاه فقط.' : 'Every field and reward in this card applies only to the positions shown above.'}</p>
    <div className="champ-tier-range"><label>{ar ? 'من المركز' : 'From rank'}<input aria-label={'From rank ' + label} type="number" min="1" max="10000" value={tier.rank_from} onChange={e => onChange({ ...tier, rank_from: Number(e.target.value) })}/></label><label>{ar ? 'إلى المركز' : 'Through rank'}<input aria-label={'Through rank ' + label} type="number" min="1" max="10000" value={tier.rank_to} onChange={e => onChange({ ...tier, rank_to: Number(e.target.value) })}/></label><button className="champ-icon-button" type="button" aria-label={'Remove ' + label} onClick={onRemove}><Trash2 size={17}/></button></div>
    {tier.rewards.map((reward, i) => <RewardEditor key={i} reward={reward} label={label + ' reward ' + (i + 1)} catalog={catalog} disabled={disabled} onChange={r => changeReward(i, r)} onRemove={() => onChange({ ...tier, rewards: tier.rewards.filter((_, n) => i !== n) })}/>)}
    {tier.rewards.some(r => catalog.some(item => item.id === r.item_id && item.grant_available === false)) && <p className="champ-warning">{ar ? 'يمكن حفظ هذه الجوائز في الإعدادات. تشغيلها ينتظر توصيل مسار الصرف المعتمد.' : 'These rewards can be configured. Execution awaits the approved grant adapter.'}</p>}
    {!tier.rewards.length && <p className="champ-muted">{ar ? 'مسودة بدون جوائز حتى الآن.' : 'Draft has no rewards yet.'}</p>}
    <div className="champ-add-reward"><select aria-label={'Reward type ' + label} value={kind} onChange={e => onKindChange(e.target.value)}>{REWARD_KINDS.map(k => <option key={k} value={k} disabled={!['coins','vip'].includes(k) && !catalog.some(item => item.kind === k)}>{rewardName({ kind: k }, ar)}</option>)}</select><button type="button" className="champ-button champ-button--quiet" onClick={add} disabled={disabled || tier.rewards.length >= 32}><Plus size={16}/>{ar ? 'أضف جائزة' : 'Add reward'}</button></div>
  </fieldset>;
}
export default function AdminCompetitions() {
 const {search}=useLocation();
 const {adapter}=useCompetition(), access=useCompetitionAdminAccess();
 if(adapter.kind!=='local-preview'&&!canShowCompetitionAdmin(access)) return <main className="champ-page"><CompetitionAdminAccessStatus/></main>;
 if(new URLSearchParams(search).get('competition')!=='weekly-gift') return <AdminChampionshipsHub/>;
 return <WeeklyAdmin/>;
}
function WeeklyAdmin() {
  const {search}=useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const load = useCallback(signal => adapter.getDraftWorkspace({ signal }), [adapter]);
  // Reconcile accepted writes across a token refresh and lifecycle changes made by another Staff session.
  const query = useCompetitionQuery(load, 'admin-workspace', { poll: true });
  return <main className="champ-page champ-admin" dir={ar ? 'rtl' : 'ltr'}><Link className="champ-back" to={championshipAdminLink(search,null)}>{ar ? '← البطولات والجوائز' : '← Championships & Rewards'}</Link><PreviewNotice/>{adapter.kind !== 'local-preview' && <CompetitionAdminAccessStatus/>}
    <QueryState query={query} admin>{query.data?.available && <AdminWorkspace key={String(query.data.can_edit_drafts)} workspace={query.data} refreshWorkspace={query.refresh}/>}</QueryState>
  </main>;
}
// Replacing the adapter still unmounts old callbacks. The provider may restore form data
// only after it verifies the same session and capabilities; revisions are never rebased.
function AdminWorkspace({ workspace, refreshWorkspace }) {
  const { adapter, arabic: ar } = useCompetition();
  const drafts = adapter.draftContinuity;
  const [restored] = useState(() => {
    const saved = workspace.can_edit_drafts ? drafts?.read() : null;
    return restoreAdminWorkspace(saved,workspace);
  });
  const mounted = useRef(true), saveInFlight = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [results, setResults] = useState(false);
  const [operationBusy, setOperationBusy] = useState(false);
  const [creating, setCreating] = useState(restored?.creating ?? false), [createDate, setCreateDate] = useState(restored?.createDate ?? ''), [createOverride, setCreateOverride] = useState(restored?.createOverride ?? '');
  const [draft, setDraft] = useState(restored?.draft ?? null), [original, setOriginal] = useState(restored?.original ?? ''), [expectedPool, setExpectedPool] = useState(restored?.expectedPool ?? []);
  const [mode, setMode] = useState(restored?.mode ?? 'sender'), [preview, setPreview] = useState(restored?.preview ?? false);
  const [rewardKinds, setRewardKinds] = useState(restored?.rewardKinds ?? {});
  useLayoutEffect(() => {
    if (!workspace.can_edit_drafts) { drafts?.discard(); return; }
    drafts?.write({ ...drafts?.read(), draft, original, expectedPool, mode, preview, rewardKinds, creating, createDate, createOverride });
  }, [drafts, workspace.can_edit_drafts, draft, original, expectedPool, mode, preview, rewardKinds, creating, createDate, createOverride]);
  const [errors, setErrors] = useState([]), [notice, setNotice] = useState(''), [saving, setSaving] = useState(false);
  const dirty = draft && JSON.stringify(draft) !== original;
  const editable = Boolean(workspace?.can_edit_drafts && draft?.state === 'draft');
  const open = useCallback(cycle => {
    const next = { ...clone(cycle), gift_pool: clone(workspace?.gift_pool || []) };
    setDraft(next); setOriginal(JSON.stringify(next)); setExpectedPool(clone(workspace?.gift_pool || []));
    setErrors([]); setNotice(''); setPreview(false); setResults(false);
  }, [workspace]);
  useEffect(() => { if (!draft && workspace?.competitions?.length) open(workspace.competitions.find(c => c.state === 'active') || workspace.competitions.find(c => c.state === 'draft') || workspace.competitions[0]); }, [draft, workspace, open]);
  useEffect(() => {
    const before = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', before); return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);
  useEffect(() => {
    const current = workspace.competitions.find(c => c.id === draft?.id);
    if (current && !dirty && !operationBusy && (current.revision > draft.revision)) open(current);
  }, [workspace, draft, dirty, operationBusy, open]);
  const canLeave = () => !operationBusy && !saveInFlight.current && (!dirty || window.confirm(ar ? 'تجاهل تعديلات المسودة غير المحفوظة؟' : 'Discard unsaved draft changes?'));
  const patch = fields => { setDraft(old => ({ ...old, ...fields })); setNotice(''); setErrors([]); };
  const create = () => {
    if (!canLeave()) return;
    if (adapter.createWeeklyDraft) { setCreating(true); setErrors([]); return; }
    const next = newDraft(workspace.server_time, workspace.gift_catalog);
    // Read-only series policy from the adapter; the form cannot choose a scoring contract.
    if (workspace.contract_version != null) next.contract_version = workspace.contract_version;
    next.gift_pool = clone(workspace.gift_pool);
    next.featured_gift_id = workspace.gift_pool.find(p => p.enabled && workspace.gift_catalog.some(g => g.id === p.gift_id && g.is_active))?.gift_id ?? null;
    setDraft(next); setOriginal(''); setExpectedPool(clone(workspace.gift_pool)); setPreview(false); setResults(false); setErrors([]); setNotice('');
  };
  const save = async () => {
    if (!editable || operationBusy || saveInFlight.current) return;
    const issues = validateDraft(draft, workspace.gift_catalog);
    if (issues.length) { setErrors(issues); return; }
    saveInFlight.current = true; setSaving(true); setErrors([]);
    try {
      const result = await adapter.saveDraft(clone(draft), { expectedRevision: draft.revision, expectedPool: clone(expectedPool) });
      if (!mounted.current) return;
      setDraft(result.draft); setOriginal(JSON.stringify(result.draft)); setExpectedPool(clone(result.draft.gift_pool));
      setNotice(adapter.kind === 'local-preview' ? (ar ? 'اتحفظت في ذاكرة المعاينة المحلية فقط.' : 'Saved in local preview memory only.') : (ar ? 'تم حفظ المسودة.' : 'Draft saved.'));
      refreshWorkspace();
    } catch (error) { if (mounted.current) setErrors([error.message || 'Draft could not be saved.']); }
    finally { saveInFlight.current = false; if (mounted.current) setSaving(false); }
  };
  const createOnServer = async event => {
    event.preventDefault();
    if (!workspace.can_edit_drafts || saveInFlight.current) return;
    saveInFlight.current = true; setSaving(true); setErrors([]);
    try {
      const result = await adapter.createWeeklyDraft({ cycleDate: createDate, overrideId: createOverride ? Number(createOverride) : null });
      if (!mounted.current) return;
      open(result.draft); setCreating(false); refreshWorkspace();
    } catch (error) { if (mounted.current) setErrors([error.message]); }
    finally { saveInFlight.current = false; if (mounted.current) setSaving(false); }
  };
  const gift = draft?.state === 'draft' ? workspace?.gift_catalog?.find(g => g.id === draft?.featured_gift_id) : draft?.gift_snapshot;
  const previewCycle = draft ? { ...draft, gift_snapshot: gift || { name_en: 'Gift not selected' } } : null;
  return <>
    <header className="champ-admin-heading"><div><small className="champ-eyebrow">FAMO / {ar ? 'الإدارة' : 'ADMIN'}</small><h1>{ar ? 'بطولة الهدايا الأسبوعية' : 'Weekly Gift Championship'}</h1><p>{ar ? 'جهّز أسبوعًا يستحق المشاركة.' : 'Prepare a week worth being part of.'}</p></div>{workspace?.can_edit_drafts && <button type="button" className="champ-button" onClick={create} disabled={saving}><Plus size={18}/>{ar ? 'مسودة جديدة' : 'New draft'}</button>}</header>
    {workspace.trial_operations_available && <AdminTrialControls workspace={workspace} onChanged={refreshWorkspace}/>}
    {workspace.weekly_settings && <WeeklyDefaultsEditor workspace={workspace} sourceDraft={draft} sourceDirty={dirty} onSaved={refreshWorkspace}/>}
    {creating && <form className="champ-form-section" onSubmit={createOnServer} aria-label="Create weekly draft">
      <h2>{ar ? 'اختيار أسبوع جديد' : 'Choose the competition week'}</h2>
      <p className="champ-muted">{ar ? 'يبدأ الأسبوع في يوم ' : 'The week starts on '}{(ar ? ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'] : ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[workspace.series?.week_day]} · {workspace.series?.timezone}</p>
      <div className="champ-form-grid"><label>{ar ? 'تاريخ بداية الأسبوع' : 'Week start date'}<input type="date" aria-label="Week start date" required value={createDate} disabled={saving} onChange={e => setCreateDate(e.target.value)}/></label>
      <label>{ar ? 'هدية خاصة للأسبوع' : 'Weekly Gift override'}<select aria-label="Creation Gift override" disabled={saving} value={createOverride} onChange={e => setCreateOverride(e.target.value)}><option value="">{ar ? 'الاختيار بالدوران المعتمد' : 'Use weekly rotation'}</option>{workspace.gift_catalog.filter(g => g.is_active && workspace.gift_pool.some(p => p.enabled && p.gift_id === g.id)).map(g => <option key={g.id} value={g.id}>{giftOption(g,ar)}</option>)}</select></label></div>{createOverride && <div className="champ-selected-gift"><AdminGiftIdentity gift={workspace.gift_catalog.find(g=>g.id===Number(createOverride))}/></div>}
      {!draft && errors.length > 0 && <p role="alert">{errors.join(' ')}</p>}
      <button type="submit" className="champ-button" disabled={saving}>{ar ? 'إنشاء المسودة' : 'Create weekly draft'}</button>{' '}
      <button type="button" className="champ-button champ-button--quiet" disabled={saving} onClick={() => setCreating(false)}>{ar ? 'إلغاء' : 'Cancel'}</button>
    </form>}
    <div className="champ-admin-layout">
      <aside className="champ-admin-sidebar"><h2>{ar ? 'الدورات' : 'Competition cycles'}</h2><nav aria-label={ar ? 'دورات البطولة' : 'Competition cycles'}>{workspace?.competitions?.map(c => <button type="button" key={c.id} disabled={saving} aria-current={draft?.id === c.id ? 'page' : undefined} onClick={() => { if (canLeave()) open(c); }}><strong>{c.title}</strong><CycleStatus cycle={c}/></button>)}</nav>{draft && <CycleTargetCard key={draft.id} cycle={draft} savedCycle={workspace.competitions.find(c => c.id === draft.id)} giftCatalog={workspace.gift_catalog}/>}<div className="champ-authority-note"><LockKeyhole size={20}/><strong>{workspace.trial_operations_available ? (ar ? 'دورة تجريبية موثّقة' : 'Authenticated trial') : workspace.operations_available ? (ar ? 'تشغيل محلي موثّق' : 'Authenticated local operations') : (ar ? 'النشر ومنح الجوائز غير متاحين' : 'Publishing & grants unavailable')}</strong><p>{workspace.trial_operations_available ? (ar ? 'البدء والإلغاء بصلاحية البطولات والجوائز. إلغاء التجربة لا يصرف جوائز.' : 'Start and choose how to stop through Championships & Rewards: grant awards or cancel without awards.') : workspace.operations_available ? (ar ? 'اعتماد الميزانية والنشر والصرف على السيرفر المحلي فقط. لا يوجد نشر Production.' : 'Budget approval, publication and rewards run only on the local server. Production is disconnected.') : (workspace.settings_only ? (ar ? 'الإعدادات تُحفظ على السيرفر بصلاحية البطولات والجوائز من Staff. التشغيل متوقف حتى اعتماد إطلاق الدورة.' : 'Settings are saved on the server through Staff’s Championships & Rewards permission. Launch remains paused.') : (ar ? 'بانتظار عقود Gift وStaff وتسوية الجوائز المعتمدة. يمكنك تجهيز المسودات محليًا.' : 'Trusted Gift timestamps, Staff permissions and server reward execution remain external gates. This preview only prepares drafts.'))}</p></div></aside>
      {draft && <section className="champ-admin-editor" aria-label={ar ? 'محرر المسودة' : 'Draft editor'}><div className="champ-editor-top"><CycleStatus cycle={draft}/><span>{ar ? 'إصدار ' : 'Revision '}{draft.revision}{dirty ? (ar ? ' · تعديلات غير محفوظة' : ' · Unsaved changes') : ''}</span><button type="button" className="champ-button champ-button--quiet" disabled={saving} aria-pressed={preview} onClick={() => { setResults(false); setPreview(p => !p); }}><Eye size={16}/>{preview ? (ar ? 'رجوع للتعديل' : 'Back to editor') : (ar ? 'معاينة القواعد والجوائز' : 'Preview rules & rewards')}</button>{draft.state !== 'draft' && <button type="button" className="champ-button champ-button--quiet" aria-pressed={results} onClick={() => { setPreview(false); setResults(r => !r); }}><Trophy size={16}/>{results ? (ar ? 'رجوع للإعدادات' : 'Back to configuration') : (ar ? 'عرض ترتيب المنافسين' : 'View leaderboard')}</button>}</div>
        {workspace.operations_available && <AdminOperations launchPaused={workspace.weekly_settings?.launch_enabled === false} key={draft.id + ':' + draft.revision} cycle={draft} dirty={dirty} disabled={saving} onBusy={setOperationBusy} onChanged={refreshWorkspace}/>}
        {!editable && <p className="champ-warning">{draft.state === 'draft' ? (ar ? 'يمكنك عرض المسودة؛ صلاحية التعديل غير متاحة.' : 'You can view this draft. Editing permission is unavailable.') : (ar ? 'الدورة للعرض فقط. الإعدادات مجمّدة بعد المسودة.' : 'Read-only cycle. Configuration is frozen after the draft stage.')}</p>}
        {errors.length > 0 && <div className="champ-error" role="alert"><strong>{ar ? 'راجع المسودة قبل الحفظ' : 'Check the draft before saving'}</strong><ul>{errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
        {notice && <p className="champ-success" role="status">{notice}</p>}
        {results ? <div className="champ-admin-results"><h2>{draft.title}</h2>
          <p className="champ-muted">{ar ? 'عرض الترتيب والجوائز المحددة فقط. لا يتم تنفيذ تسوية أو منح جوائز.' : 'Ranking and configured rewards only. Viewing results does not settle or grant rewards.'}</p>
          <ModeTabs mode={mode} onChange={setMode}/>
          <section id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>
            <CompetitionLeaderboard cycle={draft} mode={mode}/>
          </section>
          {!draft.cancellation_reason && draft.state !== 'cancelled' && <RewardsView cycle={draft} mode={mode} catalog={workspace.reward_catalog}/>}
        </div> : preview ? <div className="champ-admin-preview"><div className="champ-preview-title"><GiftArtwork gift={previewCycle.gift_snapshot} small/><div><h2>{draft.title}</h2><p>{gift?.name_en}</p></div></div><RulesView cycle={previewCycle}/>{MODES.map(m => <RewardsView key={m} cycle={previewCycle} mode={m} catalog={workspace.reward_catalog}/>)}</div> :
          <form onSubmit={e => { e.preventDefault(); save(); }}><fieldset disabled={!editable || saving || operationBusy} className="champ-form-body">
            <section className="champ-form-section"><h2>{ar ? 'التفاصيل والتوقيت' : 'Details & schedule'}</h2><div className="champ-form-grid">
              <label>{ar ? 'عنوان البطولة' : 'Competition title'}<input name="title" maxLength={160} value={draft.title} onChange={e => patch({ title: e.target.value })}/></label>
              <label>{ar ? 'نوع البطولة' : 'Competition type'}<select value="weekly_gift" disabled><option value="weekly_gift">Weekly Gift Championship</option></select></label>
              {draft.is_trial ? <div className="champ-wide champ-weekly-schedule"><strong>{ar?'دورة تجربة · بداية فورية':'Trial · immediate start'}</strong><p>{periodText(draft,ar)}</p></div> : workspace.weekly_settings ? <div className="champ-wide champ-weekly-schedule"><strong>{ar ? 'كل اثنين 00:00 بتوقيت أوسلو' : 'Every Monday at 00:00, Europe/Oslo'}</strong><p>{periodText(draft,ar)}</p><small>{ar ? 'الأسبوع ينتهي عند بداية الاثنين التالي. يظهر للمشارك عداد تنازلي فقط.' : 'Ends at the following Monday. Participants see a countdown.'}</small></div> : <>              <label>{ar ? 'البداية (UTC)' : 'Starts at (UTC)'}<input type="datetime-local" value={draft.starts_at?.slice(0, 16) || ''} onChange={e => patch({ starts_at: e.target.value ? e.target.value + ':00.000Z' : '' })}/></label>
              <label>{ar ? 'النهاية (UTC)' : 'Ends at (UTC)'}<input type="datetime-local" value={draft.ends_at?.slice(0, 16) || ''} onChange={e => patch({ ends_at: e.target.value ? e.target.value + ':00.000Z' : '' })}/></label>
              <label>{ar ? 'المنطقة الزمنية للعرض' : 'Display timezone'}<input value={draft.timezone} onChange={e => patch({ timezone: e.target.value })}/></label>
</>}
              <label>{ar ? 'عدد المنافسين المعروضين' : 'Leaderboard display limit'}<input type="number" min="50" max="200" value={draft.leaderboard_display_limit} onChange={e => patch({ leaderboard_display_limit: Number(e.target.value) })}/></label>
              <label className="champ-wide">{ar ? 'شروط المشاركة' : 'Eligibility / rules notes'}<textarea rows={3} value={draft.eligibility_text || ''} onChange={e => patch({ eligibility_text: e.target.value })}/></label>
            </div></section>
            <section className="champ-form-section"><h2>{ar ? 'صورة البانر' : 'Banner artwork'}</h2><p className="champ-muted">{ar ? 'خلّي النص داخل الواجهة وسيب مساحات آمنة حول الصورة.' : 'Keep important text in the interface and leave generous safe margins around the artwork.'}</p><div className="champ-form-grid"><label>{ar ? 'رابط الصورة' : 'Banner image URL'}<input type="text" value={draft.banner?.image_url || ''} placeholder="/approved-artwork.webp" onChange={e => patch({ banner: { ...draft.banner, image_url: e.target.value } })}/></label><label>{ar ? 'وصف الصورة' : 'Banner artwork description'}<input value={draft.banner?.alt || ''} onChange={e => patch({ banner: { ...draft.banner, alt: e.target.value } })}/></label></div>{safeArtwork(draft.banner?.image_url) && <img className="champ-banner-preview" src={draft.banner.image_url} alt={draft.banner.alt || ''}/>}</section>
            <section className="champ-form-section"><h2>{ar ? 'مجموعة هدايا الأسبوع' : 'Weekly Gift pool'}</h2><p className="champ-muted">{ar ? 'اختيارات الدورات القادمة. هدية الدورات السابقة لا تتغير.' : 'Choices for future cycles. Past cycles keep their original Gift.'}</p><div className="champ-gift-pool">{workspace.gift_catalog.map(g => {
              const member = draft.gift_pool.find(p => p.gift_id === g.id);
              return <label className="champ-pool-item" key={g.id}><input type="checkbox" checked={Boolean(member?.enabled)} disabled={!g.is_active} onChange={e => patch({ gift_pool: member ? draft.gift_pool.map(p => p.gift_id === g.id ? { ...p, enabled: e.target.checked } : p) : [...draft.gift_pool, { gift_id: g.id, enabled: true, rotation_order: draft.gift_pool.length }] })}/><AdminGiftIdentity gift={g}/></label>;
            })}</div><label>{ar ? 'هدية هذه الدورة' : 'Featured Gift'}<select aria-label={ar ? 'هدية هذه الدورة' : 'Featured Gift'} value={draft.featured_gift_id ?? ''} onChange={e => patch({ featured_gift_id: Number(e.target.value), gift_override_id: Number(e.target.value) })}><option value="">{ar ? 'اختر الهدية' : 'Select Gift'}</option>{workspace.gift_catalog.filter(g => g.is_active).map(g => <option key={g.id} value={g.id}>{giftOption(g,ar)}</option>)}</select></label><div className="champ-selected-gift"><AdminGiftIdentity gift={workspace.gift_catalog.find(g=>g.id===draft.featured_gift_id)}/></div><label>{ar ? 'اختيار خاص لهذا الأسبوع' : 'Specific-week Gift override'}<select aria-label={ar ? 'اختيار خاص لهذا الأسبوع' : 'Specific-week Gift override'} value={draft.gift_override_id ?? ''} onChange={e => { const id = e.target.value ? Number(e.target.value) : null; patch({ gift_override_id: id, ...(id ? { featured_gift_id: id } : {}) }); }}><option value="">{ar ? 'بدون تغيير الهدية المختارة' : 'No new override · keep selected Gift'}</option>{workspace.gift_catalog.filter(g => g.is_active && draft.gift_pool.some(p => p.gift_id === g.id && p.enabled)).map(g => <option key={g.id} value={g.id}>{giftOption(g,ar)}</option>)}</select></label></section>
            <section className="champ-form-section"><h2>{ar ? 'مراكز الفوز والجوائز' : 'Winner positions & rewards'}</h2><div className="champ-mode-buttons">{MODES.map(m => <button type="button" key={m} className={'champ-button ' + (mode === m ? '' : 'champ-button--quiet')} aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'sender' ? (ar ? 'جوائز المُرسلين' : 'Sender rewards') : (ar ? 'جوائز المُستقبلين' : 'Receiver rewards')}</button>)}</div>
              <p className="champ-muted">{winnerCount(draft.reward_tiers, mode)} {ar ? 'مركز جوائز · القائمة تعرض ' : 'prize positions · leaderboard displays '}{draft.leaderboard_display_limit}. {mode === 'receiver' && (ar ? 'Coins ليست مطلوبة.' : 'Coins are not required.')}</p>
              {draft.reward_tiers.filter(t => t.mode === mode).map((t, i) => <TierEditor key={t.id} tier={t} index={i} kind={rewardKinds[t.id] || 'coins'} onKindChange={kind => setRewardKinds(old => ({ ...old, [t.id]: kind }))} disabled={!editable || saving} catalog={workspace.reward_catalog} onChange={next => patch({ reward_tiers: draft.reward_tiers.map(x => x.id === t.id ? next : x) })} onRemove={() => patch({ reward_tiers: draft.reward_tiers.filter(x => x.id !== t.id) })}/>)}
              <button type="button" className="champ-button champ-button--quiet" onClick={() => { const end = Math.max(0, ...draft.reward_tiers.filter(t => t.mode === mode).map(t => t.rank_to)); patch({ reward_tiers: [...draft.reward_tiers, { id: crypto.randomUUID(), mode, rank_from: end + 1, rank_to: end + 1, rewards: [] }] }); }}><Plus size={16}/>{ar ? 'أضف فئة فوز' : 'Add winner tier'}</button>
              <p className="champ-vip-contract"><Trophy size={17}/>{workspace.trial_operations_available ? (ar ? 'VIP يحتفظ بالمستوى الأعلى والوقت المتبقي؛ المنح يتم عند اختيار الإنهاء مع الجوائز فقط.' : 'VIP preserves the higher active tier and remaining time; grants run only when you choose to finish with awards.') : workspace.operations_available ? (ar ? 'عقد VIP مقفول: الحفاظ على المستوى الأعلى وتمديد الوقت المتبقي. الصرف المحلي بإيصال ثابت.' : 'VIP contract closed: preserve the higher active tier and extend remaining time. Local grants use durable receipts.') : (ar ? 'عقد VIP مقفول: الحفاظ على المستوى الأعلى وتمديد الوقت المتبقي. منح VIP غير متصل.' : 'VIP contract closed: preserve the higher active tier and extend remaining time. VIP granting is not connected.')}</p>
            </section>
          </fieldset><div className="champ-editor-actions"><span>{ar ? 'المسودات لا تنشر بطولة ولا تمنح جوائز.' : 'Drafts do not publish a competition or grant rewards.'}</span><button className="champ-button" type="submit" disabled={!editable || saving || operationBusy || !dirty}><Save size={17}/>{saving ? (ar ? 'جاري الحفظ…' : 'Saving…') : (ar ? 'حفظ المسودة' : 'Save draft')}</button></div></form>}
      </section>}
    </div>
  </>;
}

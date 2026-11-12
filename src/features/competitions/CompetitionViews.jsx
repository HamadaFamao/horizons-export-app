import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Gift, Crown, Coins, Car, Gem, Frame, BadgeCheck, ArrowUpRight, Info, Clock3, Pause, Play } from 'lucide-react';
import { competitionPath, countdown, durationText, quantityText, rewardDetail, rewardName, safeArtwork, scoringContract, GIFT_ACCEPTANCE_V1, rankingPresentation, statusText, tierForRank, winnerCount } from './model';
import { useCompetition } from './CompetitionContext';
import './competitions.css';
import CompetitorAvatar from './CompetitorAvatar';
import AvatarFrame from '../accessories/AvatarFrame';
import './championship-stage.css';
import {competitorProfilePath} from './identities';
const rewardIcons = { coins: Coins, vip: Crown, vehicle: Car, accessory: Gem, profile_frame: Frame, title_badge: BadgeCheck };
export function PreviewNotice() {
  const { adapter, arabic: ar } = useCompetition();
  return adapter.kind === 'local-preview' ? <aside className="champ-preview" role="note"><Info size={16} aria-hidden="true"/>{ar ? 'معاينة محلية · مشاركون وجوائز تجريبية. لا جوائز حقيقية ولا نشر.' : 'Local preview · Sample competitors and rewards. No real awards or publishing.'}</aside> : null;
}
export function QueryState({ query, children, admin = false }) {
  const { arabic: ar } = useCompetition();
  if (query.loading) return <div className="champ-empty" role="status">{ar ? 'جاري تحميل البطولة…' : 'Loading championships…'}</div>;
  if (query.error && !query.data) return <div className="champ-empty" role="alert"><h2>{ar ? 'تعذّر تحميل البطولة' : 'Could not load championships'}</h2><p>{ar ? 'حاول مرة أخرى.' : 'Please try again.'}</p><button className="champ-button" onClick={query.refresh}>{ar ? 'إعادة المحاولة' : 'Retry'}</button></div>;
  if (!query.data?.available) return <div className="champ-empty"><Trophy size={38}/><h2>{ar ? 'البطولات في الطريق' : 'Championships are on their way'}</h2><p>{admin ? (ar ? 'إدارة المسودات غير متاحة حتى توصيل الصلاحيات المعتمدة.' : 'Draft management is unavailable until approved Competition authority is connected.') : (ar ? 'البطولات الرسمية هتظهر هنا لما تكون جاهزة. مفيش بطولة مفتوحة حاليًا.' : 'Official competitions will appear here when ready. No championship is open here yet.')}</p><button className="champ-button champ-button--quiet" onClick={query.refresh}>{ar ? 'تحديث' : 'Refresh'}</button></div>;
  return <>{query.error && <p className="champ-warning" role="alert">{ar ? 'تعذّر التحديث. آخر بيانات متاحة معروضة.' : 'Refresh failed. Showing the last available update.'}<button onClick={query.refresh}>{ar ? 'حاول مجددًا' : 'Retry'}</button></p>}{children}</>;
}
export function GiftArtwork({ gift, small = false }) {
  const [failed, setFailed] = useState(false);
  const { arabic: ar } = useCompetition();
  const image = safeArtwork(gift?.icon_url);
  return <div className={'champ-gift-art' + (small ? ' champ-gift-art--small' : '')}>
    {image && !failed ? <img src={image} alt={ar ? gift.name_ar || gift.name_en : gift.name_en} onError={() => setFailed(true)}/> :
      gift?.preview_symbol ? <span className="champ-gift-symbol" role="img" aria-label={(ar ? 'رسم تجريبي: ' : 'Sample artwork: ') + gift.name_en}>{gift.preview_symbol}</span> : <Gift size={small ? 38 : 84} aria-label={ar ? 'صورة الهدية غير متاحة' : 'Gift artwork unavailable'}/>}
  </div>;
}
export function BannerArtwork({ banner, className }) {
  const src = safeArtwork(banner?.image_url);
  return src ? <img className={className} src={src} alt="" aria-hidden="true" onError={e => { e.currentTarget.hidden = true; }}/> : null;
}
export function CycleStatus({ cycle }) {
  const { arabic: ar } = useCompetition();
  return <span className={'champ-status champ-status--' + cycle.state}>{cycle.state === 'active' && <span className="champ-live-dot"/>}{scoringContract(cycle) === GIFT_ACCEPTANCE_V1 && cycle.state === 'settlement_pending' && !cycle.cancellation_reason ? (ar ? 'انتهت · حالة النتائج بالأسفل' : 'Ended · see ranking status') : statusText(cycle.cancellation_reason ? 'cancelled' : cycle.state, ar)}</span>;
}
export function Countdown({ cycle, now }) {
  const { arabic: ar } = useCompetition();
  const value = countdown(cycle, now);
  const labels = {
    starts: ar ? 'تبدأ خلال' : 'Starts in', ends: ar ? 'تنتهي خلال' : 'Ends in', refresh: ar ? 'بانتظار تحديث الحالة' : 'Awaiting status update',
    draft: ar ? 'لم تُجدول بعد' : 'Not scheduled', syncing: ar ? 'جاري مزامنة الوقت' : 'Syncing time',
    settlement_pending: scoringContract(cycle) === GIFT_ACCEPTANCE_V1 ? (ar ? 'انتهت · حالة النتائج بالأسفل' : 'Ended · see ranking status') : (ar ? 'انتهت · النتائج قيد المراجعة' : 'Ended · results pending'),
    settled: ar ? 'النتائج النهائية' : 'Final results', archived: ar ? 'محفوظة في الأرشيف' : 'Saved in history', cancelled: ar ? 'البطولة ملغاة' : 'Competition cancelled',
  };
  return <div className="champ-countdown" data-countdown={value.kind}><Clock3 size={16} aria-hidden="true"/><span>{labels[value.kind]}</span>{value.seconds > 0 && <strong dir="ltr">{durationText(value.seconds, ar)}</strong>}</div>;
}
export function CompetitionCard({ cycle, now }) {
  const { arabic: ar } = useCompetition();
  return <Link className={'champ-card champ-card--' + cycle.state} to={competitionPath(cycle.id)}>
    <div className="champ-card-top"><CycleStatus cycle={cycle}/><ArrowUpRight size={19} aria-hidden="true"/></div>
    <div className="champ-card-content"><GiftArtwork key={cycle.gift_snapshot.icon_url} gift={cycle.gift_snapshot} small/><div><small>{ar ? 'بطولة الهدايا الأسبوعية' : 'WEEKLY GIFT CHAMPIONSHIP'}</small><h3>{cycle.title}</h3><p>{ar ? cycle.gift_snapshot.name_ar || cycle.gift_snapshot.name_en : cycle.gift_snapshot.name_en}</p></div></div>
    <Countdown cycle={cycle} now={now}/><span className="champ-card-cta">{ar ? 'اكتشف البطولة' : !cycle.cancellation_reason && ['settled', 'archived'].includes(cycle.state) ? 'View results' : 'Explore championship'} <span aria-hidden="true">↗</span></span>
  </Link>;
}
export function RewardPackage({ rewards, catalog = [] }) {
  const { arabic: ar } = useCompetition();
  if (!rewards?.length) return <p className="champ-muted">{ar ? 'الجوائز لم تُحدد بعد' : 'Rewards not configured yet'}</p>;
  return <ul className="champ-reward-list">{rewards.map((r, i) => {
    const Icon = rewardIcons[r.kind] || Gift, item = catalog.find(x => x.id === r.item_id && x.revision === r.revision);
    const src = safeArtwork(item?.image_url);
    return <li key={i} data-reward-kind={r.kind}><span className="champ-reward-art">{src ? <img src={src} alt="" onError={e => { e.currentTarget.hidden = true; }}/>: <Icon size={23} aria-hidden="true"/>}</span><span><strong>{item ? (ar ? item.name_ar || item.name : item.name) : rewardName(r, ar)}</strong><small>{rewardDetail(r, ar)}</small>{!src && !['coins', 'vip'].includes(r.kind) && <small>{ar ? 'صورة توضيحية للنوع' : 'Artwork placeholder'}</small>}</span></li>;
  })}</ul>;
}
export function RewardsView({ cycle, mode, catalog = [] }) {
  const { arabic: ar } = useCompetition();
  const tiers = (cycle.reward_tiers || []).filter(t => t.mode === mode);
  return <div className="champ-rewards"><h3>{mode === 'sender' ? (ar ? 'جوائز المُرسلين' : 'Sender rewards') : (ar ? 'جوائز المُستقبلين' : 'Receiver rewards')}</h3>
    {mode === 'receiver' && tiers.length > 0 && <p className="champ-muted">{ar ? 'جوائز مستقلة؛ ليس شرطًا أن تشمل Coins.' : 'A separate reward collection. Coins are not required.'}</p>}
    <div className="champ-reward-tiers">{tiers.map(t => <section className="champ-reward-tier" key={t.id}><h4><Trophy size={16} aria-hidden="true"/>{ar ? 'المركز ' : 'Rank '}{t.rank_from === t.rank_to ? t.rank_from : t.rank_from + '–' + t.rank_to}</h4><RewardPackage rewards={t.rewards} catalog={catalog}/></section>)}</div>
    {!tiers.length && <p className="champ-muted">{cycle.is_trial ? (ar?'هذا الترتيب بلا جوائز في دورة التجربة.':'This leaderboard has no rewards in the trial round.') : (ar ? 'مراكز الفوز لم تُحدد بعد.' : 'Winner positions have not been configured.')}</p>}
  </div>;
}
export function RulesView({ cycle }) {
  const { arabic: ar } = useCompetition();
  return <div className="champ-rules"><h3>{ar ? 'كل هدية لها قيمة' : 'Every Gift counts'}</h3>
    <p>{ar ? 'x10 من هدية الأسبوع = 10 نقاط. النقاط هي كمية الهدايا التي تمت تسويتها بنجاح، وليست عدد مرات الإرسال.' : 'x10 of the weekly Gift = 10 points. Your score is the quantity of successfully settled Gifts, not the number of sends.'}</p>
    {scoringContract(cycle) === GIFT_ACCEPTANCE_V1 ? <>
      <p>{ar ? 'تُحتسب هدية الأسبوع إذا قبلها السيرفر من بداية البطولة وحتى قبل لحظة النهاية، بشرط نجاح حفظ العملية. القبول قبل النهاية يُحتسب حتى لو اكتمل الحفظ بعدها. بدء الإرسال وحده لا يكفي.' : 'The weekly Gift counts if the server accepts it from the start until, but not including, the deadline, and the transaction succeeds. Acceptance before the deadline counts even if saving completes afterwards. Starting the send alone is not enough.'}</p>
      <p>{ar ? 'يظل الترتيب مؤقتًا حتى تنتهي عمليات الهدايا التي دخلت مرحلة القبول، بالنجاح أو الفشل. تثبيت الترتيب لا يعني صرف الجوائز.' : 'Rankings remain provisional until Gifts already in acceptance have succeeded or failed. Finalizing rankings does not mean rewards have been granted.'}</p>
    </> : scoringContract(cycle) === 'settled_at' ? <p>{ar ? 'تُحسب التسوية الناجحة من بداية البطولة وحتى قبل لحظة النهاية. بدء الإرسال قبل النهاية لا يكفي إذا اكتملت التسوية بعدها.' : 'Successful settlements count from the start until, but not including, the end. Starting a send before the deadline does not qualify it if settlement succeeds afterwards.'}</p> : <p className="champ-warning">{ar ? 'قواعد احتساب هذه البطولة غير متاحة حاليًا.' : 'Scoring rules for this competition are currently unavailable.'}</p>}

    <p>{ar ? 'عند التعادل: الأسبق للوصول للنقاط النهائية، ثم مُعرّف ثابت للمشارك. المراكز المعروضة منفصلة عن مراكز الجوائز.' : 'Ties: earliest to reach the final score, then stable participant ID. Displayed ranks and prize positions are separate.'}</p>
    <p>{ar ? 'VIP: يحتفظ المستوى الأعلى بمدته المتبقية ويُمدّد بمدة الجائزة. الترقية لا تُنقص الوقت المتبقي.' : 'VIP: keep a higher active level and add the reward duration. Upgrades preserve remaining active time.'}</p>
    <p>{ar ? 'حسابات Staff لا تدخل المنافسة ولا تحصل على جوائز جديدة. الهدايا التي يكون أحد طرفيها حساب Staff لا تضيف نقاطًا لأي طرف.' : 'Staff accounts cannot compete or receive new competition rewards. Gifts involving a Staff account add no competition points to either participant.'}</p>
    {cycle.eligibility_text && <p>{cycle.eligibility_text}</p>}
  </div>;
}
export function ModeTabs({ mode, onChange }) {
  const { arabic: ar } = useCompetition();
  const modes = ['sender', 'receiver'];
  return <div className="champ-tabs" role="tablist" aria-label={ar ? 'نوع ترتيب البطولة' : 'Leaderboard mode'}>
    {modes.map((m, i) => <button key={m} id={'champ-tab-' + m} role="tab" type="button" tabIndex={mode === m ? 0 : -1} aria-selected={mode === m} aria-controls="champ-leaderboard-panel" onClick={() => onChange(m)} onKeyDown={e => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); const next = e.key === 'Home' ? 'sender' : e.key === 'End' ? 'receiver' : modes[1 - i]; onChange(next); document.getElementById('champ-tab-' + next)?.focus(); }
    }}>{m === 'sender' ? (ar ? 'المُرسلون' : 'Senders') : (ar ? 'المُستقبلون' : 'Receivers')}</button>)}
  </div>;
}
export function Leaderboard({ result, cycle, mode, tools = null, active = true }) {
  const [motionPaused,setMotionPaused]=useState(false);
  const { arabic: ar } = useCompetition();
  const { final, rewards } = rankingPresentation(cycle, result);
  const label = mode === 'sender' ? (ar ? 'هدية مُرسلة' : 'Gifts sent') : (ar ? 'هدية مُستقبَلة' : 'Gifts received');
  const count = winnerCount(cycle.reward_tiers, mode);
  const own = result.my_entry;
  const row = (r, mine = false, podium = false) => {
    const tier = tierForRank(cycle.reward_tiers, mode, r.rank), name = r.display_name || (ar ? 'مشارك' : 'Competitor');
    const profile = result.identity_state === 'available' && r.display_name && r.profile_path === competitorProfilePath(r.user_id) ? r.profile_path : null;
    const Person = profile ? Link : 'div';
    return <div key={r.user_id} className={'champ-rank-row' + (tier ? ' champ-rank-row--prize' : '') + (mine ? ' champ-rank-row--mine' : '') + (podium ? ' champ-rank-row--stage' : '')} data-rank={r.rank} data-prize={Boolean(tier)}>
      {!podium && <span className={'champ-rank-number' + (r.rank <= 3 ? ' champ-rank-number--podium' : '')}>{r.rank <= 3 ? <><Trophy size={17} aria-hidden="true"/>{r.rank}</> : r.rank}</span>}
      <Person className="champ-competitor" {...(profile ? {to:profile,'aria-label':ar?'فتح بروفايل '+name:'View '+name+' profile'} : {})}>
      {podium || (tier && r.rank <= 10) ? <AvatarFrame rank={r.rank} animated={podium} compact={!podium}><CompetitorAvatar preview={result.identity_state === 'available' ? r.avatar_preview : null} priority={podium?'podium':undefined} active={active} revision={result.identity_valid_until} name={name} src={result.identity_state === 'available' ? r.avatar_url : null}/></AvatarFrame> : <CompetitorAvatar preview={result.identity_state === 'available' ? r.avatar_preview : null} priority={podium?'podium':undefined} active={active} revision={result.identity_valid_until} name={name} src={result.identity_state === 'available' ? r.avatar_url : null}/>}

      {podium && <span className="champ-rank-number champ-rank-number--podium">{r.rank}</span>}
      <span className="champ-person"><strong title={name}><bdi dir="auto">{name}</bdi>{mine && <span> · {ar ? 'أنت' : 'You'}</span>}</strong><small>{tier ? (final ? (ar ? 'فائز' : 'Winner') : (ar ? 'داخل مراكز الجوائز · مؤقت' : 'Prize position · provisional')) : (ar ? 'خارج مراكز الجوائز' : 'Outside prize positions')}</small></span>
      </Person>
      <span className="champ-score"><strong>{quantityText(r.score, ar)}</strong><small>{label}</small></span>
    </div>;
  };
  return <div className="champ-board" data-motion={motionPaused ? 'paused' : 'playing'}>
    <div className="champ-board-heading sr-only"><div><h2>{final ? (ar ? 'الترتيب النهائي' : 'Final leaderboard') : (ar ? 'ترتيب المنافسين' : 'Leaderboard')}</h2><p>{ar ? 'أول ' : 'Top '}{cycle.leaderboard_display_limit}{ar ? ' مشارك ظاهر' : ' visible competitors'} · {count}{ar ? ' مركز جوائز' : ' prize positions'}</p></div><span className="champ-board-caption"><Trophy size={15}/>{count ? (ar ? 'مراكز الجوائز' : 'Prize zone') : (ar?'ترتيب بلا جوائز':'Ranking only')}</span></div>
    {final && <p className="champ-final-note" data-reward-status={rewards}>{rewards === 'granted' ? (ar ? 'الترتيب نهائي · تم تأكيد صرف الجوائز.' : 'Rankings are final · reward execution is confirmed.') : rewards === 'pending' ? (ar ? 'الترتيب نهائي · الجوائز لم تُصرف بعد. علامة الفائز تؤكد المركز فقط.' : 'Rankings are final · rewards have not been granted. Winner labels confirm placement only.') : (ar ? 'الترتيب نهائي · حالة صرف الجوائز غير مؤكدة هنا.' : 'Rankings are final · reward delivery is not confirmed here.')}</p>}
    <div className="champ-place-strip">
      <section className="champ-own-line" aria-label={ar ? 'ترتيبك' : 'Your rank'} data-rank={own?.rank}>
        <h3>{ar ? 'مكانك في البطولة' : 'Your place in the championship'}</h3>
        {own ? <span className="champ-own-facts"><strong>#{own.rank}</strong><span>{quantityText(own.score, ar)} {label}</span>{own.rank > cycle.leaderboard_display_limit && <span className="sr-only">{ar ? 'ترتيبك خارج القائمة المعروضة؛ نقاطك لسه محسوبة.' : 'Your rank is outside the visible list. Your points still count.'}</span>}</span> : <span className="champ-unranked" title={ar ? 'يظهر بعد أول هدية مؤهلة، عند توفر حسابك' : 'Appears after your first eligible Gift, when your account is available'}>—</span>}
      </section>
      <div className="champ-board-actions">{result.rows.some(r=>r.rank<=3) && <button type="button" className="champ-motion-button" aria-label={motionPaused ? (ar?'تشغيل الحركة':'Play animation') : (ar?'إيقاف الحركة':'Pause animation')} title={motionPaused ? (ar?'تشغيل الحركة':'Play animation') : (ar?'إيقاف الحركة':'Pause animation')} aria-pressed={motionPaused} onClick={()=>setMotionPaused(v=>!v)}>{motionPaused ? <Play size={15}/> : <Pause size={15}/>}</button>}{tools}</div>
    </div>
    <p className="sr-only">{ar ? 'النقاط = كمية الهدايا المُسوّاة بنجاح. الظهور في القائمة لا يعني الفوز.' : 'Score = settled Gift quantity. Appearing in this list does not make you a winner.'}</p>
    <ol className="champ-rank-list" data-has-podium={result.rows.some(r=>r.rank<=3)} aria-label={ar ? 'ترتيب المنافسين' : 'Ranked competitors'}>{result.rows.map(r => <li key={r.user_id} value={r.rank} className={r.rank<=3 ? 'champ-podium-entry champ-podium-entry--'+r.rank : 'champ-standing-entry'}>{row(r, own?.user_id === r.user_id,r.rank<=3)}</li>)}</ol>
    {!result.rows.length && <div className="champ-empty"><Gift size={30}/><h3>{ar ? 'البداية لسه قدامك' : 'A fresh start awaits'}</h3><p>{ar ? 'الهدايا المؤهلة هتظهر هنا بعد التسوية الناجحة.' : 'Eligible Gifts appear here after successful settlement.'}</p></div>}
  </div>;
}

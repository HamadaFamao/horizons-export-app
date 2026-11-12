import React from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Info, Gift, ArrowUpRight, Send, Heart, Crown, Sparkles, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useCompetition } from './CompetitionContext';
import { GiftArtwork, BannerArtwork, Countdown, CycleStatus, RewardsView } from './CompetitionViews';
import './championship-public.css';
import './championship-banner.css';

export const WEEKLY_PATH = '/championships/weekly-gift';
// Only approved read adapters supply cycles. This introduction is not a draft or a synthetic cycle.
export {featuredWeekly} from './public-selection';
export function ChampionshipInfo({ cycle = null, mode = 'sender' }) {
  const { arabic: ar } = useCompetition();
  const steps = [
    [Gift, ar ? 'هدية واحدة كل أسبوع' : 'One Gift. One week.', ar ? 'هدية الأسبوع هي نجمة البطولة. تُعلن الهدية والجوائز قبل البداية.' : 'The featured Gift is the star of the championship. The Gift and rewards are announced before the start.'],
    [Send, ar ? 'طريقان للمنافسة' : 'Two ways to take part', ar ? 'ترتيب للمُرسلين وترتيب مستقل للمُستقبلين. كل هدية مؤهلة تمت بنجاح تساوي نقطة.' : 'Senders and Receivers have separate leaderboards. Each eligible, successful Gift counts as one point.'],
    [Trophy, ar ? 'تابع مكانك' : 'Follow your place', ar ? 'اعرض أفضل 50 منافسًا. مراكز الجوائز مميزة، والظهور في القائمة وحده لا يعني الفوز.' : 'See the Top 50. Prize positions are highlighted; appearing in the list alone does not make you a winner.'],
  ];
  return <Dialog.Root><Dialog.Trigger asChild><button type="button" className="champ-how-button" aria-label={ar ? 'شرح المسابقة' : 'How the championship works'}><Info size={19}/><span>{ar ? 'إزاي تنافس؟' : 'How it works'}</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="champ-dialog-overlay"/><Dialog.Content className="champ-explainer" dir={ar ? 'rtl' : 'ltr'}>
      <div className="champ-explainer-icon"><Trophy size={27}/></div>
      <Dialog.Title className="champ-explainer-title">{ar ? 'أسبوع جديد. فرصة جديدة.' : 'A new week. A new chance.'}</Dialog.Title>
      <Dialog.Description className="champ-explainer-description">{ar ? 'بطولة الهدايا الأسبوعية، في خطوات بسيطة.' : 'Your quick guide to the Weekly Gift Championship.'}</Dialog.Description>
      <ol className="champ-explainer-steps">{steps.map(([Icon,title,text]) => <li key={title}><Icon size={21}/><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
      <p className="champ-explainer-note">{ar ? 'الجوائز والتفاصيل المعتمدة تظهر مع كل دورة. حسابات Staff للإدارة فقط ولا تشارك في المنافسة.' : 'Approved rewards and details appear with each cycle. Staff accounts manage the platform and do not compete.'}</p>
      {cycle && <RewardsView cycle={cycle} mode={mode}/>}
      <Dialog.Close asChild><button className="champ-explainer-done">{ar ? 'تمام، فهمت' : 'Got it'}</button></Dialog.Close>
      <Dialog.Close asChild><button className="champ-explainer-close" aria-label={ar ? 'إغلاق الشرح' : 'Close guide'}><X size={20}/></button></Dialog.Close>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
export function ChampionshipHero({ cycle = null, now, compact = false, detail = false, mode = 'sender' }) {
  const { arabic: ar } = useCompetition();
  const title = cycle?.title || (ar ? 'بطولة الهدايا الأسبوعية' : 'Weekly Gift Championship');
  const gift = cycle?.gift_snapshot;
  return <div className={'champ-showcase' + (compact ? ' champ-showcase--compact' : '') + (detail ? ' champ-showcase--detail' : '')} data-champ-state={cycle?.state || 'preparing'}>
    {cycle && <BannerArtwork banner={cycle.banner} className="champ-showcase-backdrop"/>}
    <div className="champ-showcase-copy">
      <span className="champ-showcase-eyebrow"><Trophy size={16}/>{ar ? 'بطولات FAMO' : 'FAMO CHAMPIONSHIPS'}</span>
      <div className="champ-showcase-status">{cycle?.is_trial&&<span className="champ-coming">{ar?'دورة تجريبية':'Trial round'}</span>}{cycle ? <CycleStatus cycle={cycle}/> : <span className="champ-coming"><span/>{ar ? 'قريبًا · نستعد للجولة الأولى' : 'Coming soon · preparing the first round'}</span>}</div>
      {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
      <p>{cycle ? (ar ? 'أرسل، استقبل، وخلّي لك مكان بين الأبطال.' : 'Send, receive, and make your way up.') : (ar ? 'هدية تتغيّر. منافسة تتجدّد. ومكان يستناك.' : 'A new Gift. A fresh challenge. A place for you.')}</p>

    </div>
    <div className="champ-showcase-gift">
      <div className="champ-gift-halo"><span className="champ-gift-orbit" aria-hidden="true"/><Sparkles className="champ-gift-spark" size={23} aria-hidden="true"/><GiftArtwork key={gift?.icon_url || gift?.id || 'pending'} gift={gift}/></div>
      <div className="champ-featured-label"><small>{ar ? 'هدية الأسبوع' : 'GIFT OF THE WEEK'}</small><strong>{gift ? (ar ? gift.name_ar || gift.name_en : gift.name_en) : (ar ? 'مفاجأة في الطريق' : 'A surprise is on its way')}</strong></div>
    </div>
    <div className="champ-showcase-footer">      <div className="champ-showcase-time">{cycle ? <Countdown cycle={cycle} now={now}/> : <div className="champ-waiting-time"><span>{ar ? 'العد التنازلي' : 'THE COUNTDOWN'}</span><strong>{ar ? 'يبدأ مع إعلان الموعد' : 'Begins when the date is announced'}</strong></div>}</div>
      {detail && <ChampionshipInfo cycle={cycle} mode={mode}/>}
      {compact && <span className="champ-showcase-cta">{ar ? 'اكتشف البطولة والترتيب' : 'Explore the championship'} <ArrowUpRight size={18}/></span>}</div>
  </div>;
}
export function PreparingLeaderboard({ mode }) {
  const { arabic: ar } = useCompetition();
  return <section className="champ-preparing-board" id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-'+mode} tabIndex={0}>
    <header><h2>{mode === 'sender' ? (ar ? 'ترتيب المُرسلين' : 'Sender leaderboard') : (ar ? 'ترتيب المُستقبلين' : 'Receiver leaderboard')}</h2><span>{ar ? 'أفضل 50' : 'TOP 50'}</span></header>
    <div className="champ-podium-preview" aria-hidden="true"><span>2</span><span><Crown size={23}/>1</span><span>3</span></div>
    <h3>{ar ? 'مكان الأبطال لسه مستني' : 'The stage is yours to fill'}</h3>
    <p>{ar ? 'لا توجد دورة مفتوحة حاليًا. مع البداية، هتظهر النقاط والترتيب هنا.' : 'No round is open yet. Scores and rankings will appear here when the championship begins.'}</p>
    <div className="champ-preparing-own"><Heart size={18}/><span>{ar ? 'مكانك يظهر بعد أول هدية مؤهلة' : 'Your place appears after your first eligible Gift'}</span></div>
  </section>;
}
export function ChampionshipIntroCard() {
  const { arabic: ar } = useCompetition();
  return <Link to={WEEKLY_PATH} className="champ-intro-link" aria-label={ar ? 'اكتشف بطولة الهدايا الأسبوعية' : 'Explore Weekly Gift Championship'}><ChampionshipHero compact/></Link>;
}

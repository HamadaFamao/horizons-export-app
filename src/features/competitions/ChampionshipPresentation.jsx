import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Info, Gift, ArrowUpRight, Send, Heart, Crown, Sparkles, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useCompetition } from './CompetitionContext';
import { GiftArtwork, BannerArtwork, Countdown, CycleStatus, RewardsView } from './CompetitionViews';
import './championship-public.css';
import './championship-banner.css';

export const WEEKLY_PATH = '/championships/weekly-gift';
export const CHAMPIONSHIPS_HUB_PATH = '/championships';
// Only approved read adapters supply cycles. This introduction is not a draft or a synthetic cycle.
export {featuredWeekly} from './public-selection';
export function ChampionshipInfo({ cycle = null, mode = 'sender', catalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = arabic ? 'rtl' : i18n.dir();
  const steps = [
    [Gift, t('s3.competitions.explainer.step1Title', langOpts), t('s3.competitions.explainer.step1Body', langOpts)],
    [Send, t('s3.competitions.explainer.step2Title', langOpts), t('s3.competitions.explainer.step2Body', langOpts)],
    [Trophy, t('s3.competitions.explainer.step3Title', langOpts), t('s3.competitions.explainer.step3Body', langOpts)],
  ];
  return <Dialog.Root><Dialog.Trigger asChild><button type="button" className="champ-how-button" aria-label={t('s3.competitions.explainer.triggerAria', langOpts)}><Info size={19}/><span>{t('s3.competitions.explainer.triggerLabel', langOpts)}</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="champ-dialog-overlay"/><Dialog.Content className="champ-explainer" dir={dir}>
      <div className="champ-explainer-icon"><Trophy size={27}/></div>
      <Dialog.Title className="champ-explainer-title">{t('s3.competitions.explainer.title', langOpts)}</Dialog.Title>
      <Dialog.Description className="champ-explainer-description">{t('s3.competitions.explainer.description', langOpts)}</Dialog.Description>
      <ol className="champ-explainer-steps">{steps.map(([Icon, title, text], idx) => <li key={idx}><Icon size={21}/><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
      <p className="champ-explainer-note">{t('s3.competitions.explainer.note', langOpts)}</p>
      {cycle && <RewardsView cycle={cycle} mode={mode} catalog={catalog}/>}
      <Dialog.Close asChild><button className="champ-explainer-done">{t('s3.competitions.explainer.gotIt', langOpts)}</button></Dialog.Close>
      <Dialog.Close asChild><button className="champ-explainer-close" aria-label={t('s3.competitions.explainer.closeAria', langOpts)}><X size={20}/></button></Dialog.Close>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
export function ChampionshipHero({ cycle = null, now, compact = false, detail = false, mode = 'sender', catalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const title = cycle?.title || t('s3.competitions.common.weeklyGiftChampionship', langOpts);
  const gift = cycle?.gift_snapshot;
  const giftName = gift
    ? ((arabic || i18n.language?.startsWith('ar')) ? (gift.name_ar || gift.name_en) : (gift.name_en || gift.name_ar))
    : t('s3.competitions.hero.surpriseOnWay', langOpts);
  return <div className={'champ-showcase' + (compact ? ' champ-showcase--compact' : '') + (detail ? ' champ-showcase--detail' : '')} data-champ-state={cycle?.state || 'preparing'}>
    {cycle && <BannerArtwork banner={cycle.banner} className="champ-showcase-backdrop"/>}
    <div className="champ-showcase-copy">
      <span className="champ-showcase-eyebrow"><Trophy size={16}/>{t('s3.competitions.common.famoChampionships', langOpts)}</span>
      <div className="champ-showcase-status">{cycle?.is_trial && <span className="champ-coming">{t('s3.competitions.hero.trialRound', langOpts)}</span>}{cycle ? <CycleStatus cycle={cycle}/> : <span className="champ-coming"><span/>{t('s3.competitions.hero.comingSoonPreparing', langOpts)}</span>}</div>
      {compact ? <h2>{title}</h2> : <h1>{title}</h1>}
      <p>{cycle ? t('s3.competitions.hero.activeSubtitle', langOpts) : t('s3.competitions.hero.preparingSubtitle', langOpts)}</p>

    </div>
    <div className="champ-showcase-gift">
      <div className="champ-gift-halo"><span className="champ-gift-orbit" aria-hidden="true"/><Sparkles className="champ-gift-spark" size={23} aria-hidden="true"/><GiftArtwork key={gift?.icon_url || gift?.id || 'pending'} gift={gift}/></div>
      <div className="champ-featured-label"><small>{t('s3.competitions.hero.giftOfTheWeek', langOpts)}</small><strong>{giftName}</strong></div>
    </div>
    <div className="champ-showcase-footer">      <div className="champ-showcase-time">{cycle ? <Countdown cycle={cycle} now={now}/> : <div className="champ-waiting-time"><span>{t('s3.competitions.hero.theCountdown', langOpts)}</span><strong>{t('s3.competitions.hero.countdownWhenAnnounced', langOpts)}</strong></div>}</div>
      {detail && <ChampionshipInfo cycle={cycle} mode={mode} catalog={catalog}/>}
      {compact && <span className="champ-showcase-cta">{t('s3.competitions.hero.exploreCta', langOpts)} <ArrowUpRight size={18}/></span>}</div>
  </div>;
}
export function PreparingLeaderboard({ mode }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  return <section className="champ-preparing-board" id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-'+mode} tabIndex={0}>
    <header><h2>{mode === 'sender' ? t('s3.competitions.preparing.senderLeaderboard', langOpts) : t('s3.competitions.preparing.receiverLeaderboard', langOpts)}</h2><span>{t('s3.competitions.preparing.top50', langOpts)}</span></header>
    <div className="champ-podium-preview" aria-hidden="true"><span>2</span><span><Crown size={23}/>1</span><span>3</span></div>
    <h3>{t('s3.competitions.preparing.stageTitle', langOpts)}</h3>
    <p>{t('s3.competitions.preparing.stageBody', langOpts)}</p>
    <div className="champ-preparing-own"><Heart size={18}/><span>{t('s3.competitions.preparing.ownHint', langOpts)}</span></div>
  </section>;
}
export function ChampionshipIntroCard() {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  return <Link to={WEEKLY_PATH} className="champ-intro-link" aria-label={t('s3.competitions.hero.introCardAria', langOpts)}><ChampionshipHero compact/></Link>;
}

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Target, Coins, Gift } from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import { coinPrizeTotal, exactGiftProgress } from './cycle-target';
import { safeArtwork } from './model';

export default function CycleTargetCard({cycle,savedCycle,giftCatalog=[]}) {
 const {arabic}=useCompetition();
 const {t,i18n}=useTranslation();
 const langOpts=arabic&&!i18n.language?.startsWith('ar')?{lng:'ar'}:undefined;
 const q=savedCycle?.target_economics;
 const unchanged=q&&String(coinPrizeTotal(cycle?.reward_tiers))===q.prize_coins&&String(cycle.featured_gift_id)===q.gift_id;
 const ready=unchanged&&q.version==='conservative-v1'&&q.status==='ready'&&/^\d+$/.test(q.target_gifts||'');
 const target=ready?BigInt(q.target_gifts):null;
 const {sent,remaining,percent}=exactGiftProgress(savedCycle,target);
 const fmt=v=>v==null?'—':BigInt(v).toLocaleString('en-US');
 const usd=(v,d=4)=>v==null||!Number.isFinite(Number(v))?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:d,maximumFractionDigits:d}).format(Number(v));
 const gift=cycle.gift_snapshot||giftCatalog.find(g=>String(g.id)===String(cycle.featured_gift_id))||{};
 const giftName=(arabic||i18n.language?.startsWith('ar'))?(gift.name_ar||gift.name_en):(gift.name_en||gift.name_ar);
 const art=safeArtwork(gift.icon_url);
 const title=t('s3.competitions.target.title',langOpts);
 const coinsUnit=t('s3.competitions.target.coinsUnit',langOpts);
 const unavailableNote=!unchanged
  ?t('s3.competitions.target.saveAndRefresh',langOpts)
  :q.status==='non_positive_margin'
   ?t('s3.competitions.target.nonPositiveMargin',langOpts)
   :q.status==='no_coin_prizes'
    ?t('s3.competitions.target.noCoinPrizes',langOpts)
    :t('s3.competitions.target.pricingIncomplete',langOpts);
 return <section className="champ-cycle-target" aria-label={title} data-testid="cycle-target">
  <header><span className="champ-cycle-target-icon"><Target size={23}/></span><div><h3>{title}</h3><p>{t('s3.competitions.target.subtitle',langOpts)}</p></div></header>
  <p className="champ-cycle-target-title">{cycle.title}</p>
  <div className="champ-target-stats">
   <div><Coins size={20}/><span>{t('s3.competitions.target.totalCoinPrizes',langOpts)}</span><strong data-testid="target-prizes"><bdi>{fmt(coinPrizeTotal(cycle.reward_tiers))}</bdi> <small>{coinsUnit}</small></strong>{unchanged&&<small>{t('s3.competitions.target.referenceValueAmount',{amount:usd(q.prize_value_usd,2),...langOpts})}</small>}</div>
   <div>{art?<img src={art} alt=""/>:<Gift size={20}/>}<span>{t('s3.competitions.target.giftPrice',langOpts)}</span><strong data-testid="target-price"><bdi>{fmt(gift.cost)}</bdi> <small>{coinsUnit}</small></strong><small>{giftName}</small></div>
  </div>
  {ready?<>
   <div className="champ-target-cost-breakdown">
    <div><span>{t('s3.competitions.target.giftReferenceValue',langOpts)}</span><strong dir="ltr">{usd(q.gross_usd_per_gift)}</strong></div>
    <div><span>{t('s3.competitions.target.withdrawalReserve',langOpts)}</span><strong dir="ltr">− {usd(q.withdrawal_reserve_usd_per_gift)}</strong></div>
    <div className="champ-target-net"><span>{t('s3.competitions.target.estimatedNetPerGift',langOpts)}</span><strong data-testid="target-net" dir="ltr">{usd(q.net_usd_per_gift)}</strong></div>
   </div>
   <div className="champ-target-goal"><span>{t('s3.competitions.target.conservativeTarget',langOpts)}</span><strong data-testid="target-goal"><bdi>{fmt(target)}</bdi> <small>{t('s3.competitions.target.giftsUnit',langOpts)}</small></strong><p>{t('s3.competitions.target.formulaHint',langOpts)}</p></div>
   <div className="champ-target-progress"><span>{t('s3.competitions.target.acceptedGifts',langOpts)}</span><strong className="champ-target-ratio" data-testid="target-ratio" dir="ltr">{fmt(sent)} <small>/ {fmt(target)}</small></strong>
   {sent!=null?<><span className="champ-target-percent" dir="ltr">{percent.toFixed(1)}%</span><div className="champ-cycle-target-track" role="progressbar" aria-label={t('s3.competitions.target.progressAria',langOpts)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}/></div><div className="champ-target-remaining" role="status"><strong data-testid="target-remaining">{fmt(remaining)}</strong><span>{remaining===0n?t('s3.competitions.target.targetReached',langOpts):t('s3.competitions.target.giftsRemaining',langOpts)}</span></div></>:<p role="status">{t('s3.competitions.target.verifiedTotalUnavailable',langOpts)}</p>}</div>
   <details className="champ-target-assumptions"><summary>{t('s3.competitions.target.assumptionsSummary',langOpts)}</summary><p>{t('s3.competitions.target.assumptionsPerGift',{giftGems:fmt(q.gift_gems),familyGems:fmt(q.family_reserve_gems),...langOpts})}</p><p>{t('s3.competitions.target.conversionPrefix',langOpts)} <bdi>{t('s3.competitions.target.coinConversion',{rate:usd(q.usd_per_coin,6),...langOpts})}</bdi> · <bdi>{t('s3.competitions.target.gemConversion',{rate:usd(q.max_usd_per_gem,6),...langOpts})}</bdi></p><p>{t('s3.competitions.target.assumptionsCatalogNote',langOpts)}</p></details>
  </>:<p className="champ-cycle-target-note" role="status">{unavailableNote}</p>}
  <footer>{t('s3.competitions.target.footer',langOpts)}</footer>
 </section>;
}

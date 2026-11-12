import React from 'react';
import { Target, Coins, Gift } from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import { coinPrizeTotal, exactGiftProgress } from './cycle-target';
import { safeArtwork } from './model';

export default function CycleTargetCard({cycle,savedCycle,giftCatalog=[]}) {
 const {arabic:ar}=useCompetition();
 const q=savedCycle?.target_economics;
 const unchanged=q&&String(coinPrizeTotal(cycle?.reward_tiers))===q.prize_coins&&String(cycle.featured_gift_id)===q.gift_id;
 const ready=unchanged&&q.version==='conservative-v1'&&q.status==='ready'&&/^\d+$/.test(q.target_gifts||'');
 const target=ready?BigInt(q.target_gifts):null;
 const {sent,remaining,percent}=exactGiftProgress(savedCycle,target);
 const fmt=v=>v==null?'—':BigInt(v).toLocaleString('en-US');
 const usd=(v,d=4)=>v==null||!Number.isFinite(Number(v))?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:d,maximumFractionDigits:d}).format(Number(v));
 const gift=cycle.gift_snapshot||giftCatalog.find(g=>String(g.id)===String(cycle.featured_gift_id))||{};
 const art=safeArtwork(gift.icon_url);
 return <section className="champ-cycle-target" aria-label="Cycle Target" data-testid="cycle-target">
  <header><span className="champ-cycle-target-icon"><Target size={23}/></span><div><h3>Cycle Target</h3><p>{ar?'تغطية جوائز Coins بعد مخصص السحب':'Cover Coin prizes after the withdrawal reserve'}</p></div></header>
  <p className="champ-cycle-target-title">{cycle.title}</p>
  <div className="champ-target-stats">
   <div><Coins size={20}/><span>{ar?'إجمالي جوائز Coins':'Total Coin prizes'}</span><strong data-testid="target-prizes"><bdi>{fmt(coinPrizeTotal(cycle.reward_tiers))}</bdi> <small>Coins</small></strong>{unchanged&&<small>{usd(q.prize_value_usd,2)} {ar?'قيمة مرجعية':'reference value'}</small>}</div>
   <div>{art?<img src={art} alt=""/>:<Gift size={20}/>}<span>{ar?'سعر الهدية':'Gift price'}</span><strong data-testid="target-price"><bdi>{fmt(gift.cost)}</bdi> <small>Coins</small></strong><small>{ar?gift.name_ar||gift.name_en:gift.name_en||gift.name_ar}</small></div>
  </div>
  {ready?<>
   <div className="champ-target-cost-breakdown">
    <div><span>{ar?'قيمة الهدية المرجعية':'Gift reference value'}</span><strong dir="ltr">{usd(q.gross_usd_per_gift)}</strong></div>
    <div><span>{ar?'مخصص سحب المستقبِل والعائلة':'Receiver + family withdrawal reserve'}</span><strong dir="ltr">− {usd(q.withdrawal_reserve_usd_per_gift)}</strong></div>
    <div className="champ-target-net"><span>{ar?'صافي المساهمة التقديري لكل هدية':'Estimated net contribution per Gift'}</span><strong data-testid="target-net" dir="ltr">{usd(q.net_usd_per_gift)}</strong></div>
   </div>
   <div className="champ-target-goal"><span>{ar?'تارجت محافظ للدورة':'Conservative cycle target'}</span><strong data-testid="target-goal"><bdi>{fmt(target)}</bdi> <small>{ar?'هدية':'Gifts'}</small></strong><p>{ar?'قيمة جوائز Coins ÷ صافي المساهمة لكل هدية، مقربًا لأعلى':'Coin prize reference value ÷ net contribution per Gift, rounded up'}</p></div>
   <div className="champ-target-progress"><span>{ar?'الهدايا المقبولة في الدورة':'Accepted Gifts in this cycle'}</span><strong className="champ-target-ratio" data-testid="target-ratio" dir="ltr">{fmt(sent)} <small>/ {fmt(target)}</small></strong>
   {sent!=null?<><span className="champ-target-percent" dir="ltr">{percent.toFixed(1)}%</span><div className="champ-cycle-target-track" role="progressbar" aria-label={ar?'التقدم نحو التارجت':'Target progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}/></div><div className="champ-target-remaining" role="status"><strong data-testid="target-remaining">{fmt(remaining)}</strong><span>{remaining===0n?(ar?'تم بلوغ التارجت التقديري':'Estimated target reached'):(ar?'هدية متبقية لتحقيق التارجت':'Gifts remaining')}</span></div></>:<p role="status">{ar?'إجمالي الهدايا الموثق غير متاح حاليًا.':'Verified Gift total is currently unavailable.'}</p>}</div>
   <details className="champ-target-assumptions"><summary>{ar?'افتراضات الحساب وحدوده':'Calculation assumptions and limits'}</summary><p>{ar?`لكل هدية: ${fmt(q.gift_gems)} Gem للمستقبِل + احتياطي ${fmt(q.family_reserve_gems)} Gem للعائلة. نحجز أعلى تكلفة في شرائح السحب للطرفين، ونفترض أهلية كل الهدايا لعمولة العائلة.`:`Per Gift: ${fmt(q.gift_gems)} receiver Gems + ${fmt(q.family_reserve_gems)} family reserve Gems. Uses the highest withdrawal-tier rate for both and assumes every Gift qualifies for family commission.`}</p><p>{ar?'سعر التحويل المرجعي من باقات الشحن الحالية:':'Current recharge-package reference conversion:'} <bdi>1 Coin = {usd(q.usd_per_coin,6)}</bdi> · <bdi>1 Gem ≤ {usd(q.max_usd_per_gem,6)}</bdi></p><p>{ar?'أرقام Gems من الكتالوج الحالي. هذا تقدير تخطيطي وليس ربحًا نقديًا مثبتًا؛ لا يشمل رسوم الدفع أو VIP أو العناصر الأخرى. لا يخصم عمولة العائلة من المستقبِل.':'Gem values use the current catalog. This is a planning estimate, not verified cash profit; it excludes payment fees, VIP and other items. Family commission is additional, not deducted from the receiver.'}</p></details>
  </>:<p className="champ-cycle-target-note" role="status">{!unchanged?(ar?'احفظ الإعدادات وحدّث بيانات الدورة لعرض الحساب المعتمد.':'Save settings and refresh this cycle to load its verified calculation.'):q.status==='non_positive_margin'?(ar?'صافي الهدية غير موجب؛ لا يوجد تارجت محدود يغطي الجوائز بهذه الإعدادات.':'Gift net contribution is not positive; these settings have no finite target.'):q.status==='no_coin_prizes'?(ar?'لا توجد جوائز Coins لتغطيتها في هذه الدورة.':'This cycle has no Coin prizes to cover.'):(ar?'بيانات التسعير غير مكتملة؛ لا يمكن حساب التارجت.':'Pricing data is incomplete; the target is unavailable.')}</p>}
  <footer>{ar?'تقدير محافظ قابل للتحديث مع الأسعار والشرائح. تُحتسب كل هدية مقبولة مرة واحدة.':'Conservative estimate updates with prices and tiers. Each accepted Gift counts once.'}</footer>
 </section>;
}

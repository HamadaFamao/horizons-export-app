import PremiumIdAuction from '@/components/PremiumIdAuction';
const auctionEnabled=import.meta.env.VITE_PREMIUM_AUCTION_ENABLED==='true';
const auctionRpc=(method,params)=>supabase.rpc(method,params);
import PremiumIdDialog from '@/components/PremiumIdDialog';
import PremiumIdCatalog from '@/components/PremiumIdCatalog';
import React,{useMemo,useState,useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {createPremiumIdClient} from '@/lib/premiumIdClient';
import {premiumIdEnabled} from '@/lib/premiumIdFeature';
import './premium-id.css';
export default function PremiumIdPage(){const {user}=useAuth();if(!premiumIdEnabled)return <main className="premium-shop"><h1>Premium ID</h1><p>This feature is not available yet.</p><Link to="/store">Back to store</Link></main>;return user?.id?<AccountShop key={user.id} accountId={user.id}/>:null;}
function AccountShop({accountId}){
 const client=useMemo(()=>createPremiumIdClient({accountId,rpc:async(method,params)=>{
  if(method==='premium_id_write')params={...params,p_data:{...params.p_data,expectedActor:accountId}};
  const r=await supabase.rpc(method,params);

  return r;
 }}),[accountId]);
 const paymentLock=useRef(false);
 const [success,setSuccess]=useState(null);
 const [auctionSearch,setAuctionSearch]=useState('');
 const [revision,setRevision]=useState(0);
 const [loaded,setLoaded]=useState(false);
 const [mine,setMine]=useState(null),[days,setDays]=useState(30),[quote,setQuote]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[pending,setPending]=useState(()=>client.pending());
 async function refresh(){const m=await client.read('mine');setMine(m);setRevision(n=>n+1);setPending(client.pending());}
 useEffect(()=>{let alive=true;client.read('mine').then(m=>{if(alive){setMine(m);setLoaded(true);}}).catch(e=>{if(alive){setMessage(e.message);setLoaded(true);}});return()=>{alive=false}},[client]);
 async function send(retry=false){
  if(paymentLock.current)return;
  paymentLock.current=true;setBusy(true);setMessage('Confirming your request…');
  try {
   const intent=retry?client.pending()?.data?.intent:quote?.intent;
   const receipt=retry?await client.retry():await client.write('purchase',quote);
   setQuote(null);setSuccess({...receipt,intent});setMessage('Payment confirmed.');
   try { await refresh(); } catch { setMessage('Payment confirmed. Account details could not refresh. Reload to see your updated ID; do not pay again.'); }
  } catch(e) {
   if(e.definitive){client.clearRejected();setQuote(null);setRevision(n=>n+1);}
   setMessage(e.message.includes('number_unavailable')?'That number is no longer available. Please choose another number below.':e.message);
  } finally {setPending(client.pending());setBusy(false);paymentLock.current=false;}
 }
 const select=(number,cost,term,offerId)=>setQuote({number,expectedCoins:cost,days:term,intent:mine?.leases.some(l=>l.number===number)?'renew':'purchase',...(offerId?{offerId}:{priceVersion:1})});
 return <main className="premium-shop"><Link to="/store">← Back to store</Link><header className="premium-brand-heading"><span className="store-eyebrow">FAMO STORE · PREMIUM ID</span><h1>Your golden signature.</h1></header><p>Your number. Your signature. Your original account ID stays yours.</p><p role="status" aria-live="polite">{message||(!loaded?'Loading your account…':'')}</p>
 {pending&&<p>Your previous purchase needs a result before another purchase can be confirmed. Resolve it below; this is not a number search.</p>}
 {pending&&<button disabled={busy} onClick={()=>send(true)}>↻ Resolve previous purchase</button>}

 <PremiumIdCatalog onSearch={setAuctionSearch} rpc={(method,params)=>supabase.rpc(method,params)} days={days} setDays={setDays} onSelect={select} busy={busy} pending={pending} revision={revision}/>
 {mine&&<details className="premium-owned"><summary>Manage my current ID &amp; renewals</summary><section><p>This is your activated number. Browse available numbers below to choose a different one.</p><p>Original ID: {mine.canonicalId}</p>{mine.leases.map(l=><article key={l.id}><strong className="premium-number">{l.number}</strong><p>{l.expiresAt==='infinity'?(l.suspended?'Suspended · permanent':'Permanent · no expiry'):l.suspended?'Suspended · expires':l.active?'Active until':'Expired · reserved until'} {l.expiresAt==='infinity'?'':new Date(l.active||l.suspended?l.expiresAt:l.reservedUntil).toLocaleString()}</p>{[30,365].map(d=>l['coins'+d]?<button disabled={busy||!!pending||l.suspended} key={d} onClick={()=>select(l.number,l['coins'+d],d)}>Renew {d} days · {l['coins'+d].toLocaleString()} Coins</button>:null)}{!l.coins30&&l.expiresAt!=='infinity'&&<p>Contact administration for a renewal quote.</p>}</article>)}
 {mine.offers.map(o=><article key={o.id}><h3>Private offer · {o.number}</h3><p>{o.days} days · {o.coins.toLocaleString()} Coins</p><button disabled={busy||!!pending} onClick={()=>select(o.number,o.coins,o.days,o.id)}>Review offer</button></article>)}<p>At expiry your original ID returns immediately. You have 7 days of renewal priority. No automatic renewal. Buying another ID after expiry ends your old renewal priority only when the purchase succeeds.</p></section></details>}
 {auctionEnabled?<PremiumIdAuction accountId={accountId} rpc={auctionRpc} searchNumber={auctionSearch} onPay={select} checkoutBusy={busy||!!pending}/>:<section><h2>Exclusive IDs</h2><p>Selected numbers are managed privately by Famo administration. Agreed offers appear in My ID for your confirmation.</p></section>}
 {quote&&<PremiumIdDialog title={quote.intent==='renew'?'Confirm renewal':'Confirm your Premium ID'} busy={busy} onClose={()=>setQuote(null)}><strong className="premium-number">{quote.number}</strong><p>{quote.expectedCoins.toLocaleString()} Coins · {quote.days} days from activation{mine?.leases.some(l=>l.number===quote.number&&l.active)?' or your current expiry when renewing':''}.</p><p>No automatic renewal. Your original ID remains unchanged.</p>{mine?.leases.some(l=>l.number!==quote.number&&!l.active&&!l.suspended)&&<p>After this purchase succeeds, your expired ID will be released and its renewal priority will end.</p>}<p role="status">{busy?'Processing payment…':message}</p><button autoFocus disabled={busy} onClick={()=>setQuote(null)}>Cancel</button>{pending&&<p>Resolve your previous purchase first. Your new selection will not be charged.</p>}{pending&&<button disabled={busy} onClick={()=>send(true)}>Resolve previous purchase</button>}<button className="premium-pay" disabled={busy||!!pending} onClick={()=>send()}>Confirm · Pay {quote.expectedCoins.toLocaleString()} Coins</button></PremiumIdDialog>}
 {success&&<PremiumIdDialog title={success.intent==='renew'?'Your Premium ID is renewed!':'Congratulations!'} onClose={()=>setSuccess(null)}><p>{success.intent==='renew'?'You have renewed Premium ID':'Your Premium ID is now active'}</p><strong className="premium-number">{success.number}</strong><p>Active until {new Date(success.expiresAt).toLocaleString()}</p><p>Your original ID stays unchanged.</p><button autoFocus className="premium-pay" onClick={()=>setSuccess(null)}>Done</button></PremiumIdDialog>}
 </main>;
}


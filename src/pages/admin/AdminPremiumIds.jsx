import PremiumIdAuction from '@/components/PremiumIdAuction';
const auctionEnabled=import.meta.env.VITE_PREMIUM_AUCTION_ENABLED==='true';
const auctionRpc=(method,params)=>supabase.rpc(method,params);
import PremiumIdDialog from '@/components/PremiumIdDialog';
import React,{useEffect,useMemo,useState,useRef} from 'react';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import {useAdminPermissions} from '@/contexts/AdminPermissionsContext';
import {supabase} from '@/lib/supabaseClient';
import {createPremiumIdClient} from '@/lib/premiumIdClient';
import {premiumIdEnabled} from '@/lib/premiumIdFeature';
import {adminSearchUsersLookup} from '@/lib/economyService';
import '../premium-id.css';
export default function AdminPremiumIds(){
 const {t}=useTranslation();
 const {user}=useAuth();
 const {permissions,loading:permLoading}=useAdminPermissions()||{};
 const canManageStore=permissions?.can_manage_store===true;
 if(!premiumIdEnabled||!user?.id)return <p>{t('phase6.admin.store_unavailable',{defaultValue:'Premium ID management is not available yet.'})}</p>;
 if(permLoading)return <p className="p-6 text-sm text-gray-500">{t('phase6.admin.loading_permissions',{defaultValue:'Loading permissions...'})}</p>;
 if(!canManageStore)return <p className="p-6 text-sm font-medium text-red-600">{t('phase6.admin.store_no_permission',{defaultValue:'You do not have permission to access Store Administration.'})}</p>;
 return <Panel key={user.id} accountId={user.id}/>;
}
function Panel({accountId}){

 const lookupSequence=useRef(0), sending=useRef(false);
 const [mode,setMode]=useState('award'),[permanent,setPermanent]=useState(false),[modalError,setModalError]=useState(''),[offers,setOffers]=useState([]),[offersError,setOffersError]=useState(''),[success,setSuccess]=useState(null);
 const expiry=value=>value==='infinity'?'Permanent · no expiry':new Date(value).toLocaleString();
 const [recipientId,setRecipientId]=useState(''),[recipient,setRecipient]=useState(null),[recipientMatches,setRecipientMatches]=useState([]),[lookupBusy,setLookupBusy]=useState(false),[lookupMessage,setLookupMessage]=useState('');
 async function selectMatchedUser(match){
  const request=++lookupSequence.current;
  setRecipient(null);setQuote(null);setForm(f=>({...f,userId:''}));setRecipientMatches([]);
  setRecipientId(String(match.profile_id));
  setLookupBusy(true);setLookupMessage('Loading account…');
  try{
   const {data,error}=await supabase.rpc('admin_store_find_recipient',{p_profile_id:Number(match.profile_id)});
   if(request!==lookupSequence.current)return;
   if(error)throw new Error('Account lookup is unavailable. Please retry.');
   const rows=Array.isArray(data)?data:[];
   if(rows.length!==1){setLookupMessage('No unique account found. Check the original ID.');return;}
   setRecipient(rows[0]);setForm(f=>({...f,userId:rows[0].user_uuid}));setLookupMessage('Account found. Check the name before reviewing.');
  }catch(e){if(request===lookupSequence.current)setLookupMessage(e.message);}
  finally{if(request===lookupSequence.current)setLookupBusy(false);}
 }
 async function findRecipient(){
  const request=++lookupSequence.current;
  const raw=recipientId.trim();
  const digits=raw.replace(/^#/,'');
  setRecipient(null);setQuote(null);setForm(f=>({...f,userId:''}));setRecipientMatches([]);
  if(!raw){setLookupMessage('Enter a Name or original numeric Profile ID.');return;}
  setLookupBusy(true);setLookupMessage('Finding account…');
  try{
   if(/^[1-9][0-9]{0,14}$/.test(digits)){
    const {data,error}=await supabase.rpc('admin_store_find_recipient',{p_profile_id:Number(digits)});
    if(request!==lookupSequence.current)return;
    if(error)throw new Error('Account lookup is unavailable. Please retry.');
    const rows=Array.isArray(data)?data:[];
    if(rows.length===1){
     setRecipient(rows[0]);setForm(f=>({...f,userId:rows[0].user_uuid}));setLookupMessage('Account found. Check the name before reviewing.');
     return;
    }
   }
   const matches=await adminSearchUsersLookup(raw);
   if(request!==lookupSequence.current)return;
   if(matches.length===0){setLookupMessage('No matching account found.');return;}
   if(matches.length===1){
    await selectMatchedUser(matches[0]);
    return;
   }
   setRecipientMatches(matches);
   setLookupMessage('Select the account below:');
  }catch(e){if(request===lookupSequence.current)setLookupMessage(e.message);}
  finally{if(request===lookupSequence.current)setLookupBusy(false);}
 }
 const client=useMemo(()=>createPremiumIdClient({accountId,rpc:async(method,params)=>{if(method==='premium_id_write')params={...params,p_data:{...params.p_data,expectedActor:accountId}};const r=await supabase.rpc(method,params);if(r.error)r.error={...r.error,definitive:r.error.definitive||['P0001','42501'].includes(r.error.code)};return r;}}),[accountId]);
 const [ownership,setOwnership]=useState(null),[filter,setFilter]=useState('active'),[search,setSearch]=useState('');
 const [catalog,setCatalog]=useState(null),[message,setMessage]=useState('Loading permissions…'),[busy,setBusy]=useState(false),[quote,setQuote]=useState(null),[pending,setPending]=useState(()=>client.pending());
 const [form,setForm]=useState({number:'',listed:false,exclusive:true,userId:'',days:30,coins:'',reference:'',offerId:''});
 const change=(key,value)=>{setQuote(null);setForm(f=>({...f,[key]:value}));};
 useEffect(()=>{let alive=true;client.read('admin').then(rows=>{if(alive){setCatalog(rows);setMessage('');client.read('offers').then(setOffers).catch(()=>setOffersError('Pending offers could not be loaded. Reload to retry.'));client.read('ownership').then(setOwnership).catch(e=>setMessage(e.message));}}).catch(e=>{if(alive)setMessage(e.message)});return()=>{alive=false}},[client]);
 function discardInvalid(){try{client.discardInvalidPending();setPending(client.pending());setQuote(null);setMessage('The invalid saved cancellation was cleared from this device. No offer, ID or balance was changed.');}catch(e){setMessage(e.message);}}
 async function send(retry=false){
  if(sending.current)return;sending.current=true;setBusy(true);setModalError('');
  try{
   const result=retry?await client.retry():await client.write(quote.action,quote.data);
   setQuote(null);setSuccess(result);setMessage(result.offerId?'Private offer created. The recipient must accept it in My ID before any Coins are charged.':'Change saved successfully.');
   const refresh=await Promise.allSettled([client.read('admin'),client.read('ownership'),client.read('offers')]);
   if(refresh[0].status==='fulfilled')setCatalog(refresh[0].value);
   if(refresh[1].status==='fulfilled')setOwnership(refresh[1].value);
   if(refresh[2].status==='fulfilled')setOffers(refresh[2].value);
   if(refresh.some(r=>r.status==='rejected'))setMessage('Change saved. Some lists could not refresh. Reload the page; do not repeat the change.');
  }catch(e){if(e.definitive)client.clearRejected();const msg=({'existing_premium_id':'This account already has a reserved ID. Suspension keeps the reservation. Withdraw the old ID first if you intend to replace it.','number_unavailable':'This number is unavailable. Refresh the catalog and choose another.','staff_reward_ineligible':'This server has not enabled manual Staff ID grants yet. No grant was made.','offer_unavailable':'This offer has already ended or is no longer available.'})[e.message]||e.message;setMessage(msg);setModalError(msg);}
  finally{setPending(client.pending());setBusy(false);sending.current=false;}
 }

 function review(action){
  setModalError('');
  if(!/^[1-9][0-9]{3,5}$/.test(form.number)){setMessage('Select a 4–6 digit Premium ID.');return;}
  if(['offer','award'].includes(action)){
   if(!catalog.some(c=>c.number===form.number)){setMessage('Save this number in the catalog first.');return;}
   if(!recipient||!form.userId){setMessage('Find the recipient using their original ID first.');return;}
   if(!form.reference.trim()){setMessage('Enter a reason or agreement reference.');return;}
   if(!(action==='award'&&permanent)&&(!Number.isInteger(Number(form.days))||Number(form.days)<1||Number(form.days)>365||(action==='offer'&&![30,365].includes(Number(form.days))))){setMessage('Choose a valid duration. Offers are 30 or 365 days.');return;}
   if(action==='offer'&&(!Number.isSafeInteger(Number(form.coins))||Number(form.coins)<1)){setMessage('Enter a positive whole number of Coins.');return;}
  }
  const data=action==='catalog'?{number:form.number,listed:form.listed,exclusive:form.exclusive}:{number:form.number,userId:form.userId,...(action==='award'&&permanent?{permanent:true}:{days:Number(form.days)}),reference:form.reference.trim(),...(action==='offer'?{coins:Number(form.coins)}:{})};
  setQuote({action,data,owner:recipient?.name,originalId:recipient?.profile_id});
 }

 function manage(action,lease){setModalError('');if(!form.reference.trim()){setMessage('Enter an action reason below before continuing.');return;}setQuote({action,data:{number:lease.number,leaseId:lease.id,userId:lease.userId,reference:form.reference},owner:lease.name,originalId:lease.originalId});}
 const rows=(ownership?.leases||[]).filter(l=>(filter==='all'||(filter==='active'?['active','suspended'].includes(l.status):filter==='history'?['expired','released','revoked'].includes(l.status):l.status===filter))&&[l.number,l.name,String(l.originalId)].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
 return <main className="premium-shop premium-admin"><h1>Store administration</h1><h2>Premium IDs</h2><p>Original IDs and balances remain unchanged by catalog edits. Offers require the recipient’s confirmation. Manual Premium ID grants may include Staff. Staff remain excluded from competition rewards.</p><p role="status" className="premium-feedback">{message}</p>{catalog&&<>
 {auctionEnabled&&<PremiumIdAuction accountId={accountId} rpc={auctionRpc} admin/>}
 {pending&&<section className="premium-feedback" role="status"><strong>Previous request needs attention</strong><p>Action: {pending.action} · Number: {pending.data?.number||'Not selected'}</p>{client.invalidPending()?<><p>This saved cancellation has no valid offer selected. It cannot run. Clear it to enable new changes; no offer, ID or balance will change.</p><button disabled={busy} onClick={discardInvalid}>Clear invalid saved cancellation</button></>:<><p>A previous result is unresolved. New changes are paused to prevent duplicates. Retrying sends the original saved request, not the form below.</p><p>Request reference: {pending.requestId}</p><button disabled={busy} onClick={()=>{if(window.confirm('Retry the ORIGINAL saved request? This may execute that previous change. It does not submit the current form.'))send(true);}}>Retry original saved request</button></>}</section>}
 <details><summary>Manage assigned IDs &amp; renewal grace</summary><section><h2>Assigned IDs &amp; renewal grace</h2><p>Suspension hides the ID but keeps its reservation and expiry. Withdrawal restores the original ID and releases the number. No automatic refund or balance change.</p>
 <div className="premium-grid" role="group" aria-label="Ownership status">{[['active','Active / suspended'],['grace','Renewal grace'],['history','History'],['all','All assignments']].map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</button>)}</div>
 <label>Find owner or number<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name, original ID or Premium ID"/></label>
 <label>Action reason<input value={form.reference} onChange={e=>change('reference',e.target.value)} placeholder="Required for suspension, withdrawal or ending grace"/></label>
 <button disabled={busy} onClick={()=>client.read('ownership').then(setOwnership).catch(e=>setMessage(e.message))}>Refresh assignments</button>
 {!ownership?<p>Loading assignments…</p>:rows.length===0?<p>No assignments in this category.</p>:<div className="premium-grid">{rows.map(l=><article key={l.id}><h3 className="premium-number">{l.number}</h3><p>{l.name||'Unnamed account'} · Original ID: {l.originalId}</p><p>{l.source==='award'?'Award':'Purchased'} · {l.status}{l.exclusive?' · Exclusive':''}</p><p>Expires: {expiry(l.expiresAt)}</p>{l.status==='grace'&&<p>Renewal priority until: {expiry(l.reservedUntil)}</p>}
 {['active','suspended'].includes(l.status)&&<><button disabled={busy||!!pending} onClick={()=>manage(l.status==='suspended'?'resume':'suspend',l)}>{l.status==='suspended'?'Resume ID':'Suspend ID'}</button><button disabled={busy||!!pending} onClick={()=>manage('revoke',l)}>Withdraw &amp; release</button></>}
 {l.status==='grace'&&<button disabled={busy||!!pending} onClick={()=>manage('end_grace',l)}>End grace &amp; release</button>}</article>)}</div>}</section></details>
 <section><h2>1. Choose a Premium ID</h2><p>Select an existing number below. Exclusive numbers stay hidden from the public store.</p><details><summary>Add or edit a catalog number</summary><label>Number<input inputMode="numeric" value={form.number} onChange={e=>change('number',e.target.value)}/></label><label><input type="checkbox" checked={form.exclusive} onChange={e=>change('exclusive',e.target.checked)}/> Exclusive — hidden from store</label><label><input type="checkbox" checked={form.listed} onChange={e=>change('listed',e.target.checked)}/> Listed when eligible</label><button disabled={busy||!!pending} onClick={()=>review('catalog')}>Review catalog change</button><p>Four-digit full repetitions remain exclusive. Catalog changes cancel pending quotes for that number; active leases remain.</p></details><div className="premium-grid">{catalog.map(c=><button key={c.number} aria-pressed={form.number===c.number} onClick={()=>{setForm(f=>({...f,number:c.number,exclusive:c.exclusive,listed:c.listed}));setQuote(null)}}>{c.number} · {c.exclusive?'Exclusive':c.listed?'Listed':'Hidden'}</button>)}</div></section>
 <section><h2>2. Assign the selected ID</h2><p>Selected Premium ID: <strong className="premium-number">{form.number||'Choose a number above'}</strong></p>
 <div className="premium-grid" role="group" aria-label="Assignment type">{[['award','🎁 Manual ID grant'],['offer','✉ Private paid offer']].map(([value,label])=><button key={value} aria-pressed={mode===value} onClick={()=>{setMode(value);setQuote(null);setModalError('');if(value==='offer')setForm(f=>({...f,days:30}));}}>{label}</button>)}</div>
 <p>{mode==='award'?'Grant a Premium ID manually without charging Coins, including to Staff. This does not enable competition participation or rewards.':'Send a private price offer. The recipient must accept and pay before the ID activates.'}</p>
 <label>Recipient Name or Original #ID<input value={recipientId} onChange={e=>{lookupSequence.current++;setLookupBusy(false);setRecipientId(e.target.value);setRecipient(null);setRecipientMatches([]);setLookupMessage('');change('userId','');}} placeholder="Name or Profile #ID"/></label>
 <button disabled={lookupBusy||busy} onClick={findRecipient}>{lookupBusy?'Finding…':'🔎 Find account'}</button><p role="status">{lookupMessage}</p>
 {recipientMatches.length>0&&<div className="premium-grid">{recipientMatches.map(m=><button key={m.id} type="button" onClick={()=>selectMatchedUser(m)}>{m.name} (#{m.profile_id})</button>)}</div>}
 {recipient&&<article><strong>{recipient.name||'Unnamed account'}</strong><p>Original ID: {recipient.profile_id}</p></article>}
 {mode==='award'&&<div className="premium-grid" role="group" aria-label="Award duration"><button aria-pressed={!permanent} onClick={()=>{setPermanent(false);setQuote(null)}}>Limited duration</button><button aria-pressed={permanent} onClick={()=>{setPermanent(true);setQuote(null)}}>∞ Permanent</button></div>}
 {mode==='award'&&permanent?<p>No expiry date. An administrator can still suspend or withdraw this ID.</p>:mode==='offer'?<label>Duration<select value={form.days} onChange={e=>change('days',e.target.value)}><option value="30">30 days</option><option value="365">365 days</option></select></label>:<label>Duration in days<input type="number" min="1" max="365" value={form.days} onChange={e=>change('days',e.target.value)}/></label>}
 {mode==='offer'&&<label>Offer price · Coins<input type="number" min="1" step="1" value={form.coins} onChange={e=>change('coins',e.target.value)}/></label>}
 <label>{mode==='award'?'Administrative grant reason':'Agreement reference'}<input value={form.reference} onChange={e=>change('reference',e.target.value)} placeholder="Required for the administration record"/></label>
 <button className="premium-pay" disabled={busy||!!pending||!recipient||!form.number} onClick={()=>review(mode)}>{mode==='award'?'🎁 Review ID grant':'✉ Review private offer'}</button>
 {pending&&<p role="status">Review is paused by the saved request above. Resolve that request first.</p>}{message&&<p role="status" className="premium-feedback">{message}</p>}{(!recipient||!form.number)&&<p>Choose a catalog number and find the recipient to continue.</p>}</section>
 <details><summary>Pending private offers · cancellation</summary><section><p>Cancelling an offer does not withdraw an activated ID.</p>{offersError?<p role="alert">{offersError}</p>:offers.length===0?<p>No pending private offers.</p>:offers.map(o=><article key={o.id}><h3 className="premium-number">{o.number}</h3><p>{o.name} · Original ID: {o.originalId}</p><p>{o.coins.toLocaleString()} Coins · {o.days} days</p><button disabled={busy||!!pending} onClick={()=>{setModalError('');setQuote({action:'release_offer',data:{offerId:o.id,number:o.number},owner:o.name,originalId:o.originalId});}}>Review cancellation of {o.number}</button></article>)}</section></details>

 {success&&<PremiumIdDialog title="Change saved" onClose={()=>setSuccess(null)}>{success.number&&<p className="premium-number">{success.number}</p>}<p>{success.offerId?"Private offer sent. The recipient must accept it in My ID before activation and payment.":"Your change was saved successfully."}</p>{success.expiresAt&&<p>{expiry(success.expiresAt)}</p>}<button className="premium-pay" onClick={()=>setSuccess(null)}>Done</button></PremiumIdDialog>}{quote&&<PremiumIdDialog title={({revoke:"Withdraw Premium ID",end_grace:"End renewal priority",suspend:"Suspend Premium ID",resume:"Resume Premium ID",award:"Confirm manual ID grant",offer:"Confirm private offer",catalog:"Confirm catalog change",release_offer:"Cancel private offer"})[quote.action]} busy={busy} onClose={()=>setQuote(null)}>{quote.owner&&<p>Account: {quote.owner} · Original ID: {quote.originalId}.</p>}{quote.data.number&&<p>Premium ID: <strong className="premium-number">{quote.data.number}</strong></p>}{quote.data.permanent&&<p><strong>Permanent · no expiry</strong></p>}{quote.data.days&&<p>Duration: {quote.data.days} days</p>}{quote.data.coins!==undefined&&<p>Offer: {quote.data.coins.toLocaleString()} Coins · recipient confirmation required</p>}{quote.action==='award'&&<p>Grant this ID without charging Coins.</p>}{quote.data.reference&&<p>Reason / reference: {quote.data.reference}</p>}{quote.action==='catalog'&&<p>{quote.data.exclusive?'Exclusive — hidden from store':quote.data.listed?'Listed when available':'Hidden from store'}</p>}{quote.action==='release_offer'&&<p>Cancel the selected offer. Existing assignments are preserved.</p>}{quote.action==='revoke'&&<p>Withdraw this ID from the displayed account. Their original ID returns. Public numbers become available again; exclusive numbers stay hidden. No Coins are refunded.</p>}{modalError&&<p role="alert" className="premium-feedback">{modalError}</p>}{busy&&<p role="status">Saving… Please wait.</p>}<button disabled={busy} onClick={()=>setQuote(null)}>Cancel</button>{pending?<section className="premium-feedback" role="status"><strong>Previous request needs attention</strong><p>Action: {pending.action} · Number: {pending.data?.number||'Not selected'}</p>{client.invalidPending()?<><p>This saved cancellation has no valid offer selected. It cannot run. Clear it to enable new changes; no offer, ID or balance will change.</p><button disabled={busy} onClick={discardInvalid}>Clear invalid saved cancellation</button></>:<><p>A previous result is unresolved. New changes are paused to prevent duplicates. Retrying sends the original saved request, not the form below.</p><p>Request reference: {pending.requestId}</p><button disabled={busy} onClick={()=>{if(window.confirm('Retry the ORIGINAL saved request? This may execute that previous change. It does not submit the current form.'))send(true);}}>Retry original saved request</button></>}</section>:<button className="premium-pay" disabled={busy} onClick={()=>send()}>{busy?'Saving…':quote.action==='award'?'Confirm manual ID grant':quote.action==='offer'?'Send private offer':'Confirm change'}</button>}</PremiumIdDialog>}
 </>}</main>;
}

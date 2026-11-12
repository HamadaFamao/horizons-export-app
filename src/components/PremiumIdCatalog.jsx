import React,{useEffect,useState}from'react';
import{premiumCategories,normalizeNumberSearch}from'@/lib/premiumIdCatalog';
export default function PremiumIdCatalog({rpc,days,setDays,onSelect,busy,pending,revision=0,onSearch}){
 const [search,setSearch]=useState(''),[tier,setTier]=useState(''),[digits,setDigits]=useState(0),[page,setPage]=useState(0),[snapshot,setSnapshot]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const term=normalizeNumberSearch(search),invalid=!/^[0-9]{0,6}$/.test(term),key=JSON.stringify([term,tier,digits,page,revision,retry]);
 useEffect(()=>{let alive=true;setError('');if(invalid)return;const timer=setTimeout(()=>{rpc('premium_id_catalog',{p_search:term,p_tier:tier,p_digits:digits,p_offset:page*24}).then(({data,error})=>{if(!alive)return;if(error)throw Error(error.message);setSnapshot({key,...data});}).catch(e=>{if(alive)setError(e.message||'Could not load numbers.');});},200);return()=>{alive=false;clearTimeout(timer)}},[key]);
 const loaded=snapshot?.key===key,items=loaded?snapshot.items:[],total=loaded?snapshot.total:0;
 useEffect(()=>{onSearch?.(term)},[term,onSearch]);
 const filter=(fn,value)=>{fn(value);setPage(0)};
 return <section className="premium-catalog"><header><h2>Find your Premium ID</h2><p>Browse available numbers by pattern, or search across all categories.</p></header>
 <div className="premium-filter-tabs" role="group" aria-label="Number category">{premiumCategories.map(([id,label,example])=><button key={id} aria-pressed={tier===id} onClick={()=>filter(setTier,id)}><span>{label}</span>{example&&<small>e.g. {example}</small>}</button>)}</div>
 <div className="premium-filter-tabs premium-digit-tabs" role="group" aria-label="Number length">{[0,4,5,6].map(n=><button key={n} aria-pressed={digits===n} onClick={()=>filter(setDigits,n)}>{n?`${n} digits`:'Any length'}</button>)}</div>
 <div className="premium-controls"><label>Number or part of a number<input type="search" inputMode="numeric" maxLength={18} value={search} placeholder="Try 137 or ١٣٧" onChange={e=>{filter(setSearch,e.target.value);setTier('');setDigits(0)}}/></label><label>Duration<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 days</option><option value={365}>365 days · Save 20%</option></select></label></div>
 {(term||tier||digits!==0)&&<button onClick={()=>{setSearch('');setTier('');setDigits(0);setPage(0)}}>Clear filters</button>}
 <div role="status" aria-live="polite">{invalid?'Enter up to 6 digits. Arabic and English digits are supported.':error?<><p>Numbers could not be loaded.</p><button onClick={()=>setRetry(n=>n+1)}>Retry search</button></>:!loaded?'Finding available numbers…':`${total} available ${total===1?'number':'numbers'}`}</div>
 {!invalid&&!error&&loaded&&!items.length&&<div className="premium-empty"><h3>No matching numbers</h3><p>Try fewer digits or another category. Only available public numbers are shown.</p></div>}
 <div className="premium-grid">{items.map(x=><article key={x.number}><strong className="premium-number">{x.number}</strong><p>{x.tier} · {x.number.length} digits</p><div className="premium-price">{x['coins'+days].toLocaleString()} <small>Coins / {days} days</small></div><button className="premium-pay" disabled={busy} onClick={()=>onSelect(x.number,x['coins'+days],days)}>Choose {x.number}</button></article>)}</div>
 {loaded&&total>24&&<nav className="premium-pagination" aria-label="Results pages"><button disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1} of {Math.ceil(total/24)}</span><button disabled={(page+1)*24>=total} onClick={()=>setPage(n=>n+1)}>Next</button></nav>}
 <p className="premium-catalog-note">Exclusive numbers are arranged privately with Famo administration.</p>
 </section>;
}

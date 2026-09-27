import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '@/contexts/AuthContext';
import {connectionCommand,connectionError,watchConnections} from '@/lib/connections';
import ConnectionUserCard from './ConnectionUserCard';
import {Search,ChevronRight} from 'lucide-react';
export default function FriendsPicker({onSelect,disabled=false,ar=false,actionLabel,variant='list',searchRef,hint,selectedId}) {
 const {user}=useAuth();const [items,setItems]=useState([]),[more,setMore]=useState(false),[offset,setOffset]=useState(0),[query,setQuery]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{setOffset(0);setItems([]);},[user?.id]);
 useEffect(()=>{if(!user?.id)return;return watchConnections([user.id],()=>{setOffset(0);setRevision(n=>n+1);});},[user?.id]);
 useEffect(()=>{let active=true;if(!user?.id)return;setLoading(true);setError('');connectionCommand('list',{profileId:user.id,kind:'friends',offset,limit:24}).then(data=>{if(active){setItems(old=>offset?[...old,...data.items].filter((p,i,a)=>a.findIndex(x=>x.id===p.id)===i):data.items);setMore(data.has_more);}}).catch(e=>{if(active)setError(connectionError(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[user?.id,offset,revision]);
 const shown=items.filter(p=>`${p.name} ${p.profile_id}`.toLowerCase().includes(query.trim().toLowerCase()));
 if(variant==='share')return <section className="famo-share-people" aria-label={ar?'اختار صديق':'Choose a friend'}>
 <label className="famo-share-search"><Search size={18} aria-hidden="true"/><input ref={searchRef} aria-label={ar?'الاسم أو Famo ID':'Display Name or Famo ID'} placeholder={ar?'دور على صديق…':'Find a friend…'} value={query} onChange={e=>setQuery(e.target.value)} maxLength={80}/></label>
 <p className="famo-share-hint">{hint||(ar?'اختار صديق للمراجعة والإرسال في الشات':'Choose a friend to review and send in chat')}</p>
 <div className="famo-share-recipients" tabIndex={0} aria-label={ar?'الأصدقاء — اسحب للمزيد':'Friends — scroll for more'}>{shown.map(person=><button type="button" className="famo-share-person" aria-pressed={selectedId===person.id} key={person.id} disabled={disabled||loading} aria-label={`${actionLabel||'Share with'} ${person.name} (#${person.profile_id})`} title={person.name} onClick={()=>onSelect(person)}><img src={person.avatar_url||'/default-avatar.svg'} alt="" loading="lazy" onError={e=>{if(!e.currentTarget.src.endsWith('/default-avatar.svg'))e.currentTarget.src='/default-avatar.svg';}}/><span>{person.name||'Famo'}</span></button>)}
 {more&&<button type="button" className="famo-share-person famo-share-more" disabled={loading} onClick={()=>setOffset(n=>n+24)}><span className="famo-share-more-icon"><ChevronRight aria-hidden="true"/></span><span>{ar?'المزيد':'More'}</span></button>}</div>
 {!user&&<Link className="famo-share-hint underline" to="/auth">{ar?'سجّل دخولك علشان تشارك مع أصحابك':'Sign in to share with friends'}</Link>}
 {user&&!loading&&!error&&!shown.length&&<p className="famo-share-hint">{query?(ar?'مفيش نتائج في الأصدقاء المحمّلين. حمّل المزيد.':'No matches in loaded friends. Load more to search further.'):(ar?'أصحابك هيظهروا هنا لما تتابعوا بعض':'Friends appear here when you follow each other.')}</p>}
 {error&&<p role="alert" className="famo-share-hint">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>{ar?'إعادة المحاولة':'Retry'}</button></p>}
 {loading&&<p role="status" className="famo-share-hint">{ar?'جاري تحميل الأصدقاء…':'Loading friends…'}</p>}
 {query&&more&&<p className="famo-share-hint">{ar?'البحث في الأصدقاء المحمّلين؛ المزيد يعرض باقي أصحابك.':'Searching loaded friends; More loads the next friends.'}</p>}
 </section>;
 return <section className="space-y-3" aria-label="Choose a friend">
 <label className="block text-sm">{ar?'فلتر الأصدقاء المعروضين بالاسم أو Famo ID':'Filter loaded friends by name or Famo ID'}<input className="mt-2 w-full rounded-xl border p-3" value={query} onChange={e=>setQuery(e.target.value)} maxLength={80}/></label>
 <div className="max-h-[45vh] overflow-y-auto space-y-2">{shown.map(person=><ConnectionUserCard key={person.id} profile={person} showFollow={false}><button type="button" className="social-action" disabled={disabled||loading} onClick={()=>onSelect(person)}>{actionLabel||(ar?'اختيار':'Select')}</button></ConnectionUserCard>)}</div>
 {!user&&<p><Link className="underline" to="/auth">{ar?'سجّل دخولك علشان تشارك مع أصحابك.':'Sign in to share with your friends.'}</Link></p>}
 {!loading&&!error&&user&&!shown.length&&<p>{query?(ar?'مفيش نتائج في الأصدقاء المعروضين.':'No matches in the loaded friends.'):(ar?'لما تتابعوا بعض، أصحابك هيظهروا هنا.':'Friends appear here when you follow each other.')}</p>}
 {error&&<p role="alert">{error} <button type="button" className="social-action" onClick={()=>setRevision(n=>n+1)}>{ar?'حاول تاني':'Retry'}</button></p>}
 {loading&&<p role="status">{ar?'جاري التحميل…':'Loading friends…'}</p>}
 {more&&<button type="button" className="social-action" disabled={loading} onClick={()=>setOffset(n=>n+24)}>{ar?'أصدقاء أكتر':'Load more friends'}</button>}
 </section>;
}

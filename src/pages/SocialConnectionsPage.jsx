import FamoEmptyState from '@/components/FamoEmptyState';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getSocialConnections } from '@/lib/socialIdentity';
import { SOCIAL_KINDS } from '@/lib/socialIdentityModel';
import ConnectionUserCard from '@/components/ConnectionUserCard';
import LegacyConnectionRequests from '@/components/LegacyConnectionRequests';
import {useAuth} from '@/contexts/AuthContext';
import {watchConnections,connectionError} from '@/lib/connections';

const labels = { followers: 'Followers', following: 'Following', friends: 'Friends', mutual: 'Mutual friends' };
export default function SocialConnectionsPage() {
  const { profileId, kind = 'friends' } = useParams();
  const navigate = useNavigate();
  const {user}=useAuth();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const busy = useRef(false);
  const load = useCallback(async (offset, ticket) => {
    busy.current = true; setLoading(true); setError('');
    try {
      const data = await getSocialConnections(profileId, kind, offset);
      if (ticket !== version.current) return;
      setResult(previous => ({ connectionKey:`${profileId}:${kind}:${user?.id}`, ...data, items: offset ? [...(previous?.items || []), ...data.items].filter((item, index, all) => all.findIndex(other => other.id === item.id) === index) : data.items }));
    } catch (error) { if (ticket === version.current) setError(connectionError(error)); }
    finally { if (ticket === version.current) { busy.current = false; setLoading(false); } }
  },[profileId,kind,user?.id]);
  useEffect(() => {
    const ticket = ++version.current;
    setResult(previous=>previous?.connectionKey===`${profileId}:${kind}:${user?.id}`?previous:null);
    load(0, ticket);
    return () => { version.current=ticket+1; busy.current = false; };
  }, [profileId, kind, retry,user?.id,load]);
  useEffect(()=>{if(!user?.id||!result?.owner_id)return;return watchConnections([user.id,result.owner_id],()=>setRetry(x=>x+1));},[user?.id,result?.owner_id]);
  return <main className="social-page">
    <header className="social-page__header"><button className="social-action" onClick={() => navigate(`/user/${profileId}`)} aria-label="Back to profile"><ArrowLeft size={20}/></button><div><h1>{labels[kind] || 'Connections'}</h1><p className="text-sm text-slate-500">{kind === 'mutual' ? 'Friends you both share' : kind==='friends'?'You follow each other on Famo':'Your Famo community · Public connections'}</p></div></header>
    <nav className="social-tabs" aria-label="Connection lists">{SOCIAL_KINDS.map(key => <Link key={key} to={`/user/${profileId}/connections/${key}`} aria-current={key === kind ? 'page' : undefined}>{labels[key]}</Link>)}</nav>
    {result?.display === 'unavailable' && <FamoEmptyState title={`${labels[kind] || 'Connections'} · a new space to connect`} action={<Link className="social-action inline-flex" to={`/user/${profileId}`}>Back to profile</Link>}>We’re getting this corner of Famo ready for you. Your connections are safe; their lists will appear when the service is activated.</FamoEmptyState>}
    {result?.display === 'hidden' && <div className="social-state">This connection list is private.</div>}
    {result?.display === 'count' && <div className="social-state"><strong className="text-3xl block">{Number(result.total || 0).toLocaleString()}</strong>{labels[kind]}<p className="text-xs mt-2">Only the total is shared.</p></div>}
    {result?.display === 'full' && <><p className="text-sm text-slate-500 mb-3">{result.total == null ? '' : `${Number(result.total).toLocaleString()} ${labels[kind]}`}</p><div className="social-list">{result.items.map(profile => <ConnectionUserCard key={`${user?.id}:${profile.id}`} profile={profile}/>)}</div>{!result.items.length && <FamoEmptyState title={`No ${labels[kind]?.toLowerCase()} yet`}>Every Famo connection starts with a hello. Check back as your community grows.</FamoEmptyState>}</>}
    {kind==='friends'&&result?.owner_id===user?.id&&<LegacyConnectionRequests/>}
    {error && <div role="alert" className="social-state"><p>{error}</p><button className="social-action mt-3" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
    {loading && <div role="status" className="py-8 text-center"><Loader2 className="mx-auto animate-spin"/><span className="sr-only">Loading connections</span></div>}
    {!error && result?.has_more && <button className="social-action w-full mt-4" disabled={loading} onClick={() => { if (!busy.current) load(result.next_offset, version.current); }}>Load more</button>}
  </main>;
}

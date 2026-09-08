import FamoEmptyState from '@/components/FamoEmptyState';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Users } from 'lucide-react';
import { getSocialConnections } from '@/lib/socialIdentity';
import { SOCIAL_KINDS } from '@/lib/socialIdentityModel';
import ProfileIdentity from '@/components/ProfileIdentity';

const labels = { followers: 'Followers', following: 'Following', friends: 'Friends', mutual: 'Mutual friends' };
export default function SocialConnectionsPage() {
  const { profileId, kind = 'friends' } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const busy = useRef(false);
  const load = async (offset, ticket) => {
    busy.current = true; setLoading(true); setError('');
    try {
      const data = await getSocialConnections(profileId, kind, offset);
      if (ticket !== version.current) return;
      setResult(previous => ({ ...data, items: offset ? [...(previous?.items || []), ...data.items].filter((item, index, all) => all.findIndex(other => other.id === item.id) === index) : data.items }));
    } catch (error) { if (ticket === version.current) setError(error.message); }
    finally { if (ticket === version.current) { busy.current = false; setLoading(false); } }
  };
  useEffect(() => {
    const ticket = ++version.current;
    setResult(null);
    load(0, ticket);
    return () => { version.current++; busy.current = false; };
  }, [profileId, kind, retry]);
  return <main className="social-page">
    <header className="social-page__header"><button className="social-action" onClick={() => navigate(`/user/${profileId}`)} aria-label="Back to profile"><ArrowLeft size={20}/></button><div><h1>{labels[kind] || 'Connections'}</h1><p className="text-sm text-slate-500">{kind === 'mutual' ? 'Friends you both share' : 'Your Famo community'}</p></div></header>
    <nav className="social-tabs" aria-label="Connection lists">{SOCIAL_KINDS.map(key => <Link key={key} to={`/user/${profileId}/connections/${key}`} aria-current={key === kind ? 'page' : undefined}>{labels[key]}</Link>)}</nav>
    {result?.display === 'unavailable' && <FamoEmptyState title={`${labels[kind] || 'Connections'} · a new space to connect`} action={<Link className="social-action inline-flex" to={`/user/${profileId}`}>Back to profile</Link>}>We’re getting this corner of Famo ready for you. Your connections are safe; their lists will appear when the service is activated.</FamoEmptyState>}
    {result?.display === 'hidden' && <div className="social-state">This connection list is private.</div>}
    {result?.display === 'count' && <div className="social-state"><strong className="text-3xl block">{Number(result.total || 0).toLocaleString()}</strong>{labels[kind]}<p className="text-xs mt-2">Only the total is shared.</p></div>}
    {result?.display === 'full' && <><p className="text-sm text-slate-500 mb-3">{result.total == null ? '' : `${Number(result.total).toLocaleString()} ${labels[kind]}`}</p><div className="social-list">{result.items.map(profile => <article key={profile.id}><ProfileIdentity profile={profile} /></article>)}</div>{!result.items.length && <FamoEmptyState title={`No ${labels[kind]?.toLowerCase()} yet`}>Every Famo connection starts with a hello. Check back as your community grows.</FamoEmptyState>}</>}
    {error && <div role="alert" className="social-state"><p>{error}</p><button className="social-action mt-3" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
    {loading && <div role="status" className="py-8 text-center"><Loader2 className="mx-auto animate-spin"/><span className="sr-only">Loading connections</span></div>}
    {!error && result?.has_more && <button className="social-action w-full mt-4" disabled={loading} onClick={() => { if (!busy.current) load(result.next_offset, version.current); }}>Load more</button>}
  </main>;
}

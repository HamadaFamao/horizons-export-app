import LiveSharedCard from './LiveSharedCard';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Lock, Radio, User, Mic, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { sharePath, sharedLabel } from '@/lib/sharedContent';

export default function SharedContentCard(props) {
 return props.content.kind==='live'?<LiveSharedCard id={props.content.id} senderId={props.senderId} senderName={props.senderName}/>:<OrdinarySharedContentCard {...props}/>;
}
function OrdinarySharedContentCard({ content, compact = false }) {
  const { kind, id } = content;
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const identityOnly = kind === 'studio' || kind === 'profile' || kind === 'live';
  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = async () => {
      const version = ++revision;
      setResult(null); setFailed(false); setMediaFailed(false);
      if (identityOnly) return;
      try {
        const { data, error } = await supabase.rpc('get_shared_content', { p_kind: kind, p_id: id });
        if (active && version === revision) { setResult(data); setFailed(Boolean(error)); }
      } catch { if (active && version === revision) setFailed(true); }
    };
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    void refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', visible); };
  }, [kind, id, identityOnly]);
  const available = identityOnly || result?.available;
  const waiting = !identityOnly && !result && !failed;
  const Icon = kind === 'studio' ? Mic : kind === 'profile' ? User : Radio;
  const poster = result?.thumbnail_url || (result?.type === 'photo' ? result.media_url : null);
  const inner = <>
    {!compact && available && <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 text-indigo-500">
      {!mediaFailed && poster ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setMediaFailed(true)} />
        : !mediaFailed && result?.type === 'video' && result.media_url ? <video src={`${result.media_url}#t=1`} muted playsInline preload="metadata" aria-hidden="true" className="h-full w-full object-cover" onLoadedMetadata={event => { const video = event.currentTarget; if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = Math.min(1, video.duration / 4); }} onError={() => setMediaFailed(true)} />
          : <div className="flex h-full items-center justify-center"><Icon size={32} /></div>}
      {result?.type === 'video' && <span className="absolute inset-0 flex items-center justify-center"><span className="rounded-full bg-black/50 p-3 text-white"><Play size={24} fill="currentColor" /></span></span>}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-1 text-[10px] text-white">{result?.type === 'video' ? 'Video' : sharedLabel(kind)}</span>
    </div>}
    <div className="p-3 text-slate-800">
      {waiting ? <span className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin" />Loading preview…</span>
        : !available ? <span className="flex items-center gap-2 text-sm"><Lock size={16} />{failed ? 'Preview unavailable. Try again later.' : 'This content is unavailable to you.'}</span>
          : <><div className="flex min-w-0 items-center gap-2">{result?.user_avatar && <img src={result.user_avatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />}<span className="truncate text-sm font-semibold">{result?.user_name || result?.title || `Famo ${sharedLabel(kind)}`}</span></div>
            {result?.caption && <p className="mt-1 line-clamp-2 break-words text-xs text-slate-600">{result.caption}</p>}
            {identityOnly && <p className="mt-1 text-xs text-slate-500">Open in Famo · Access rules apply</p>}</>}
    </div>
  </>;
  const className = 'block w-full min-w-0 max-w-[280px] overflow-hidden rounded-xl border border-slate-200 bg-white text-left';
  return available ? <Link to={sharePath(content)} className={`${className} focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500`} aria-label={`Open ${sharedLabel(kind)}`}>{inner}</Link>
    : <div className={className} role="status">{inner}</div>;
}

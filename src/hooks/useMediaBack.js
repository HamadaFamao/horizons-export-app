import { useEffect, useRef } from 'react';
export default function useMediaBack(open, close) {
  const latest = useRef(close), marker = useRef(null);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const id = `media-${Date.now()}-${Math.random()}`;
    marker.current = id;
    history.pushState({...history.state,famoMedia:id},'',location.href);
    const back = () => { if (history.state?.famoMedia !== id) latest.current(); };
    window.addEventListener('popstate',back);
    return () => {
      window.removeEventListener('popstate',back);
      if (history.state?.famoMedia === id) { const state={...history.state}; delete state.famoMedia; history.replaceState(state,'',location.href); }
      marker.current = null;
    };
  }, [open]);
  return () => {
    if (marker.current && history.state?.famoMedia === marker.current) history.back();
    else latest.current();
  };
}

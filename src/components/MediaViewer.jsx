import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus, X, Loader2 } from 'lucide-react';
import './media-viewer.css';

const playbackState = node => ({ time: node.currentTime, paused: node.paused, muted: node.muted, volume: node.volume, rate: node.playbackRate });

export default function MediaViewer({ items, index, onIndexChange, onClose, playbackBridge, rememberLast = false }) {
  const [lastUrl,setLastUrl] = useState(null);
  const positions = useRef(new Map());
  const activeVideo = useRef(null);
  const remember = () => { if (activeVideo.current && items[index]) positions.current.set(items[index].url, playbackState(activeVideo.current)); };
  const close = () => {
    remember();
    activeVideo.current?.pause();
    if (playbackBridge) playbackBridge.restore(positions.current.get(playbackBridge.url) || playbackBridge);
    positions.current.clear();
    onClose();
  };
  const item = items[index];
  useEffect(() => { if (rememberLast && item?.url) setLastUrl(item.url); }, [rememberLast,item?.url]);
  const lastIndex = items.findIndex(media => media.url === lastUrl);
  return <Dialog.Root open={Boolean(item)} onOpenChange={open => { if (!open) close(); }}>
    {rememberLast && !item && lastIndex >= 0 && <button className="social-action my-3" onClick={() => onIndexChange(lastIndex)}>Resume last viewed media</button>}
    {item && <Dialog.Portal><Dialog.Overlay className="famo-media-overlay" />
      <MediaSlide item={item} index={index} count={items.length} activeVideo={activeVideo} initialPlayback={positions.current.get(item.url) || (playbackBridge?.url === item.url ? playbackBridge : null)}
        navigate={delta => { remember(); onIndexChange((index + delta + items.length) % items.length); }} />
    </Dialog.Portal>}
  </Dialog.Root>;
}

function MediaSlide({ item, index, count, navigate, activeVideo, initialPlayback }) {
  const root = useRef(null);
  const returnFocus = useRef(null);
  const video = useRef(null);
  const gesture = useRef(null);
  const pinch = useRef(null);
  const lastTap = useRef(null);
  const lastTouch = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [immersive, setImmersive] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  useEffect(() => {
    const changed = () => { setImmersive(Boolean(document.fullscreenElement || document.webkitFullscreenElement)); setControlsVisible(false); };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    return () => { document.removeEventListener('fullscreenchange', changed); document.removeEventListener('webkitfullscreenchange', changed); };
  }, []);
  useEffect(() => {
    if (!immersive || !controlsVisible) return;
    const timer = setTimeout(() => setControlsVisible(false), 3500);
    return () => clearTimeout(timer);
  }, [immersive, controlsVisible]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  useEffect(() => { setZoom(1); setLoading(true); setError(false); setFullscreenError(''); gesture.current = null; pinch.current = null; lastTap.current = null; }, [item.url, index]);
  const fullscreen = async () => {
    setFullscreenError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (root.current?.requestFullscreen) await root.current.requestFullscreen();
      else if (root.current?.webkitRequestFullscreen) root.current.webkitRequestFullscreen();
      else if (video.current?.webkitEnterFullscreen) video.current.webkitEnterFullscreen();
      else setFullscreenError('Full screen is not supported by this browser.');
    } catch { setFullscreenError('Full screen is unavailable. Please try again.'); }
  };
  return <Dialog.Content ref={root} className={`famo-media-viewer ${immersive ? 'famo-media-immersive' : ''} ${controlsVisible ? 'famo-media-controls-visible' : ''}`} aria-describedby={undefined}
    onOpenAutoFocus={() => { returnFocus.current = document.activeElement; }}
    onCloseAutoFocus={event => { event.preventDefault(); if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true }); }}
    onKeyDown={event => {
      if (immersive) setControlsVisible(true);
      if (event.target.tagName === 'VIDEO' || zoom > 1) return;
      if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) {
        event.preventDefault(); navigate(['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1);
      }
    }}>
    <header><Dialog.Title>{item.title || (item.type === 'video' ? 'Video' : 'Photo')}</Dialog.Title>
      <span role="status" aria-label={`Media ${index + 1} of ${count}`}>{index + 1} / {count}</span>
      <button onClick={fullscreen} aria-label={immersive ? 'Exit full screen' : 'Full screen'}><Maximize size={20} /></button>
      <Dialog.Close aria-label="Close media viewer"><X size={22} /></Dialog.Close>
    </header>
    <div key={`${index}-${item.url}`} className="famo-media-stage" onClick={() => { if (immersive) setControlsVisible(value => !value); }} style={{ touchAction: item.type === 'video' ? 'pan-x pinch-zoom' : zoom > 1 ? 'pan-x pan-y' : 'none' }}
      onTouchStart={event => {
        lastTouch.current = Date.now();
        if (item.type !== 'video' && event.touches.length === 2) {
          const [a,b] = event.touches;
          pinch.current = {distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom};
          gesture.current = null; lastTap.current = null; return;
        }
        const touch = event.touches[0];
        const controls = event.target.tagName === 'VIDEO' && touch?.clientY > event.target.getBoundingClientRect().bottom - 64;
        gesture.current = !controls && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { gesture.current = null; pinch.current = null; lastTap.current = null; }}
      onTouchMove={event => {
        if (pinch.current && event.touches.length === 2) {
          const [a,b] = event.touches;
          const distance = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
          setZoom(Math.min(3,Math.max(1,pinch.current.zoom * distance / Math.max(1,pinch.current.distance))));
        }
        if (event.touches.length !== 1) gesture.current = null;
      }}
      onTouchEnd={event => {
        if (pinch.current) { if (!event.touches.length) pinch.current = null; gesture.current = null; return; }
        const start = gesture.current; gesture.current = null;
        if (!start || !event.changedTouches[0]) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        if (item.type !== 'video' && Math.max(Math.abs(dx),Math.abs(dy)) < 12) {
          const now = Date.now();
          if (lastTap.current && now-lastTap.current.time < 300 && Math.hypot(start.x-lastTap.current.x,start.y-lastTap.current.y) < 30) { setZoom(value=>value===1?2:1);lastTap.current=null; }
          else lastTap.current={...start,time:now};
        }
        if (zoom > 1) return;
        if (Math.max(Math.abs(dx), Math.abs(dy)) > 70 && count > 1) navigate((Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? 1 : -1);
      }}>
      {loading && !error && <div role="status" className="famo-media-loading"><Loader2 className="animate-spin" /><span>Loading media…</span></div>}
      {error ? <div role="alert" className="famo-media-error"><p>This media could not load.</p><button onClick={() => { setError(false); setLoading(true); }}>Try again</button></div>
        : item.type === 'video' ? <video ref={node => { video.current = node; activeVideo.current = node; }} src={item.url} poster={item.poster} controls={!immersive || controlsVisible} playsInline preload="metadata"
          onLoadedMetadata={event => {
            if (!initialPlayback) return;
            const node = event.currentTarget;
            node.currentTime = initialPlayback.time; node.muted = initialPlayback.muted; node.volume = initialPlayback.volume; node.playbackRate = initialPlayback.rate;
            if (!initialPlayback.paused) node.play().catch(() => { setControlsVisible(true); });
          }}
          onLoadedData={() => setLoading(false)} onWaiting={() => setLoading(true)} onPlaying={() => setLoading(false)} onPlay={item.onPlay}
          onCanPlay={() => setLoading(false)} onError={() => { setError(true); setLoading(false); }} />
        : <div className="famo-media-image-scroll"><img src={item.url} alt={item.title || 'Photo'}
          style={{ width: `${zoom * 100}%`, maxWidth: zoom > 1 ? 'none' : '100%', maxHeight: zoom > 1 ? 'none' : '100%' }}
          onLoad={() => setLoading(false)} onError={() => { setError(true); setLoading(false); }}
          onDoubleClick={() => { if (Date.now()-lastTouch.current > 500) setZoom(value => value === 1 ? 2 : 1); }} /></div>}
    </div>
    <footer>
      <button disabled={count < 2} onClick={() => navigate(-1)} aria-label="Previous media"><ChevronLeft /></button>
      {item.type !== 'video' ? <div className="famo-media-zoom"><button disabled={zoom === 1} onClick={() => setZoom(value => Math.max(1, value - .5))} aria-label="Zoom out"><Minus size={18} /></button><span role="status" aria-label={`Zoom ${Math.round(zoom * 100)} percent`}>{Math.round(zoom * 100)}%</span><button disabled={zoom === 3} onClick={() => setZoom(value => Math.min(3, value + .5))} aria-label="Zoom in"><Plus size={18} /></button></div> : <span>{count > 1 ? 'Swipe up or down' : 'Use the video controls to play'}</span>}
      <button disabled={count < 2} onClick={() => navigate(1)} aria-label="Next media"><ChevronRight /></button>
    </footer>
    {fullscreenError && <p role="status" className="famo-media-notice">{fullscreenError}</p>}
  </Dialog.Content>;
}

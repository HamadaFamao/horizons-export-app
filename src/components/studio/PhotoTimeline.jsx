import React,{useEffect,useRef,useState} from 'react';

const SCALE=40;
export default function PhotoTimeline({photos,segments,seconds,sound,mix,onDurations,onMove,onRemove,stopRef,disabled}){
 const [urls,setUrls]=useState([]),[soundUrl,setSoundUrl]=useState(''),[sizes,setSizes]=useState([]),[position,setPosition]=useState(0),[playing,setPlaying]=useState(false),[selected,setSelected]=useState(0),[error,setError]=useState('');
 const audio=useRef(),drag=useRef(),sizesRef=useRef([]);
 useEffect(()=>{const next=photos.map(p=>URL.createObjectURL(p));setUrls(next);return()=>next.forEach(u=>URL.revokeObjectURL(u));},[photos]);
 useEffect(()=>{if(!sound){setSoundUrl('');return;}const u=URL.createObjectURL(sound);setSoundUrl(u);return()=>URL.revokeObjectURL(u);},[sound]);
 useEffect(()=>{const next=photos.map((_,i)=>segments[i]?.duration??seconds);setSizes(next);sizesRef.current=next;setPosition(0);setSelected(i=>Math.min(i,Math.max(0,photos.length-1)));audio.current?.pause();},[photos,segments,seconds,mix.offset]);
 useEffect(()=>{if(audio.current)audio.current.volume=mix.added;},[mix.added]);
 useEffect(()=>{const stop=()=>audio.current?.pause();stopRef.current=stop;const hide=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hide);return()=>{stop();stopRef.current=null;document.removeEventListener('visibilitychange',hide);};},[]);
 const total=sizes.reduce((a,b)=>a+b,0);
 let cursor=0;const starts=sizes.map(d=>{const start=cursor;cursor+=d;return start;});
 const shown=Math.max(0,starts.findLastIndex(t=>position>=t));
 const seek=time=>{audio.current?.pause();setPosition(time);if(audio.current)audio.current.currentTime=mix.offset+time;};
 const finish=e=>{if(!drag.current)return;drag.current=null;onDurations(sizesRef.current);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);};
 return <div className="photo-timeline" aria-label="Photo timeline">
 {urls.length>0&&<img className="photo-timeline-preview" src={urls[shown]} alt={`Timeline preview photo ${shown+1}`}/>}
 <audio ref={audio} src={soundUrl||undefined} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onTimeUpdate={e=>{const t=Math.max(0,e.target.currentTime-mix.offset);setPosition(Math.min(total,t));if(t>=total)e.target.pause();}}/>
 <button type="button" disabled={disabled||!sound||!total} onClick={async()=>{if(playing){audio.current.pause();return;}try{document.querySelectorAll('video,audio').forEach(el=>{if(el!==audio.current)el.pause();});audio.current.currentTime=mix.offset+(position>=total?0:position);audio.current.volume=mix.added;await audio.current.play();setError('');}catch{setError('Choose a playable sound, then tap Play again.');}}}>{playing?'⏸ Pause':'▶ Play timeline'}</button>
 <label>Preview position {position.toFixed(1)} / {total.toFixed(1)} s<input aria-label="Timeline playhead" type="range" min="0" max={total} step=".1" value={position} onChange={e=>seek(+e.target.value)}/></label>
 <p>Drag a photo’s right edge to change how long it stays. Music continues across all photos.</p>
 <div className="photo-track-scroll" dir="ltr"><div className="photo-track" style={{width:Math.max(1,total*SCALE)}}>
 <div className="photo-track-clips">{photos.map((p,i)=><div className="photo-clip" key={i} style={{width:sizes[i]*SCALE}}>
 <button type="button" aria-label={`Select timeline photo ${i+1}`} aria-pressed={selected===i} onClick={()=>{setSelected(i);seek(starts[i]);}}><img src={urls[i]} alt=""/><span>{i+1} · {sizes[i]?.toFixed(1)}s</span></button>
 <div className="photo-resize" role="slider" tabIndex={disabled?-1:0} aria-label={`Resize photo ${i+1}`} aria-valuemin={1} aria-valuemax={10} aria-valuenow={sizes[i]||1}
 onPointerDown={e=>{if(disabled)return;e.preventDefault();audio.current?.pause();drag.current={index:i,x:e.clientX,value:sizes[i]};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const d=drag.current;if(!d||d.index!==i)return;const next=[...sizesRef.current];const rest=next.reduce((sum,n,j)=>sum+(j===i?0:n),0);next[i]=Math.round(Math.max(1,Math.min(10,60-rest,d.value+(e.clientX-d.x)/SCALE))*10)/10;sizesRef.current=next;setSizes(next);}}
 onPointerUp={finish} onPointerCancel={finish}
 onKeyDown={e=>{if(disabled||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const next=[...sizes];const rest=total-next[i];next[i]=Math.round(Math.max(1,Math.min(10,60-rest,next[i]+(e.key==='ArrowRight'?.1:-.1)))*10)/10;onDurations(next);}}>↔</div>
 </div>)}</div>
 <div className="photo-music-track">♫ {sound?.name||'Choose music'} · {total.toFixed(1)}s</div>
 <div className="photo-playhead" style={{left:Math.min(position,total)*SCALE}}/>
 </div></div>
 {!!photos.length&&<div><button type="button" disabled={selected===0||disabled} onClick={()=>{onMove(selected);setSelected(selected-1);}}>← Move selected photo</button><button type="button" disabled={disabled} onClick={()=>onRemove(selected)}>✕ Remove selected photo</button></div>}
 {error&&<p role="alert">{error}</p>}
 </div>;
}

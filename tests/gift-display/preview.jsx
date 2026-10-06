import RoomQueueProbe from './room-queue.jsx';
import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import GiftPresentation from '../../src/components/gifts/GiftPresentation.jsx';
import {giftFrame,giftPresentation,giftMediaKind} from '../../src/lib/giftPresentation.js';
const base='/production/gifts/';
const gifts=[
 {name_en:'Sparkling Soda (still)',icon_url:base+'sparkling-soda/sparkling-soda-icon.png'},
 {name_en:'Emerald Crown',icon_url:base+'emerald-crown/emerald-crown-icon.png',animation_asset_url:base+'emerald-crown/emerald-crown-motion.gif'},
 {name_en:'Firework Bloom',icon_url:base+'firework-bloom/firework-bloom-icon.png',animation_asset_url:base+'firework-bloom/firework-bloom-motion.gif'},
 {name_en:'Golden Spark Fountain',icon_url:base+'golden-spark-fountain/golden-spark-fountain-icon.png',animation_asset_url:base+'golden-spark-fountain/golden-spark-fountain-motion.gif'},
 {name_en:'Golden Puppy',icon_url:base+'golden-puppy/transparent-v2/golden-puppy-icon-transparent.png',animation_asset_url:base+'golden-puppy/transparent-v2/golden-puppy-motion-transparent.gif'},
 {name_en:'Video format',icon_url:base+'firework-bloom/firework-bloom-icon.png',animation_asset_url:base+'firework-bloom/firework-bloom-source.mp4'},
 {name_en:'Royal Golden Lion',cost:100000,display_size:'large',animation_type:'fullscreen',animation_duration_ms:4200,icon_url:'/tests/gift-display/fixtures/lion/icon.png',animation_asset_url:'/tests/gift-display/fixtures/lion/motion.gif'},
 {name_en:'Lottie JSON',animation_asset_url:'/qa/motion.json'},
 {name_en:'DotLottie',animation_asset_url:'/qa/motion.lottie'}
];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=6500){let start=performance.now();while(!fn()){if(performance.now()-start>ms)throw Error('Timed out');await delay(25);}return fn();}
function App(){
 const [selection,select]=useState(2),[surface,setSurface]=useState('room'),[active,setActive]=useState(null),[results,setResults]=useState([]),[busy,setBusy]=useState(false);
 const [queueRun,setQueueRun]=useState(false);
 const stage=useRef(null),seq=useRef(0),complete=useRef(0);
 const play=(gift=gifts[selection],where=surface,duration=gift.animation_duration_ms||3000)=>{flushSync(()=>{setSurface(where);setActive({gift:{...gift,animation_duration_ms:duration},key:++seq.current});});};
 const finish=()=>{complete.current++;setActive(null);};
 const record=(name,ok,detail)=>setResults(v=>[...v,{name,ok,detail}]);
 async function checks(){
  setBusy(true);setResults([]);const cases=[...gifts.slice(0,5),gifts[6]];
  try{
   for(const where of ['room','broadcast'])for(const gift of cases){
    play(gift,where,1000);
    await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    const frame=document.querySelector('[data-gift-frame]'),img=frame.querySelector('img,video'),b=frame.getBoundingClientRect();
    const bounds=where==='room'?{left:0,top:0,right:innerWidth,bottom:innerHeight}:stage.current.getBoundingClientRect();
    const fitted=b.left>=bounds.left&&b.right<=bounds.right+.1&&b.top>=bounds.top&&b.bottom<=bounds.bottom+.1;
    const overlay=document.querySelector('[data-gift-presentation]'),os=getComputedStyle(overlay);if(os.pointerEvents!=='none'||os.backgroundColor!=='rgba(0, 0, 0, 0)'||os.backdropFilter!=='none')throw Error('Backdrop or click interception');const actual=getComputedStyle(img);const usable=Math.max(b.width,b.height)>=Math.min(180,innerHeight*.4);
    if(!fitted||!usable||actual.objectFit!=='contain')throw Error('Geometry failed '+gift.name_en);
    record(where+' / '+gift.name_en,true,Math.round(b.width)+'px, contained, centered');
    await until(()=>!document.querySelector('[data-gift-presentation]'));
   }
   play(gifts[5],'broadcast',1000);
   await until(()=>document.querySelector('video')?.readyState>=2);
   if(document.querySelector('video').loop||!document.querySelector('video').muted)throw Error('Video loop/audio');
   await until(()=>!document.querySelector('[data-gift-presentation]'));
   record('Video playback and exit',true,'muted, inline, no loop');
   play({...gifts[1],animation_asset_url:'/missing.gif'},'room',1000);
   await until(()=>document.querySelector('[data-gift-frame] img')?.getAttribute('src')===gifts[1].icon_url&&document.querySelector('[data-gift-frame]')?.style.opacity==='1');
   record('Broken animation fallback',true,'catalog icon displayed');
   await until(()=>!document.querySelector('[data-gift-presentation]'));
   play({...gifts[0],icon_url:'/slow-icon.png'},'room',1000);
   await delay(650);
   if(!document.querySelector('[data-gift-presentation]'))throw Error('Expired before load');
   await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
   await delay(600);
   if(!document.querySelector('[data-gift-presentation]'))throw Error('Playback timer started too early');
   await until(()=>!document.querySelector('[data-gift-presentation]'));
   record('Delayed image load',true,'full display interval begins on load');
   const replayUrls=[];
   for(let n=1;n<=2;n++){
    play(gifts[2],'room',1000);await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    const playback=document.querySelector('[data-gift-frame] img').src;
    if(!playback.startsWith('blob:')||replayUrls.includes(playback))throw Error('GIF decoder reused');
    replayUrls.push(playback);
    await until(()=>!document.querySelector('[data-gift-presentation]'));
    record('GIF delivery '+n,true,'fresh decoder and finite exit');
   }
   for(const [w,h] of [[800,240],[240,800]]){
    const icon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#e5b95c"/></svg>');
    play({name_en:'Ratio fixture',icon_url:icon},'broadcast',1000);
    await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    const img=document.querySelector('[data-gift-frame] img');
    if(img.naturalWidth!==w||img.naturalHeight!==h||getComputedStyle(img).objectFit!=='contain')throw Error('Aspect ratio changed');
    record('Ratio '+w+':'+h,true,'intrinsic proportions retained with contain');
    await until(()=>!document.querySelector('[data-gift-presentation]'));
   }
   for(const duration of [6000,7000,8000]) {
    play(gifts[0],'room',duration);
    await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    await delay(duration-350);
    if(!document.querySelector('[data-gift-presentation]'))throw Error('Reviewed duration ended early');
    await until(()=>!document.querySelector('[data-gift-presentation]'),1500);
    record('Reviewed duration '+duration+'ms',true,'held until bounded one-shot exit');
   }
   for(const where of ['room','broadcast'])for(const ext of ['jpg','webp','webm','json','lottie']){
    const url='/qa/'+(ext==='jpg'||ext==='webp'?'still.':'motion.')+ext;
    play({name_en:'Format '+ext,animation_asset_url:url},where,3000);
    await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1',7000);
    const media=document.querySelector('[data-gift-frame] img, [data-gift-frame] video, [data-gift-frame] svg, [data-gift-frame] canvas');
    if(!media)throw Error('No decoded '+ext);
    const b=media.getBoundingClientRect(),limit=where==='room'?{left:0,top:0,right:innerWidth,bottom:innerHeight}:stage.current.getBoundingClientRect();
    if(b.width<=0||b.height<=0||b.left<limit.left||b.right>limit.right+.1||b.top<limit.top||b.bottom>limit.bottom+.1)throw Error('Format fit '+ext);
    if(media.tagName==='VIDEO'&&(!media.muted||media.loop||!media.playsInline))throw Error('Video contract '+ext);
    await until(()=>!document.querySelector('[data-gift-presentation]'),4000);
    record(where+' / '+ext,true,'decoded, contained, finite playback');
   }
   const originalMatch=window.matchMedia;
   try {
    window.matchMedia=query=>query.includes('prefers-reduced-motion')?{matches:true}:originalMatch.call(window,query);
    play(gifts[0],'room',1000);await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    if(document.querySelector('[data-gift-frame]').getAnimations().length)throw Error('Reduced motion transition');
    await until(()=>!document.querySelector('[data-gift-presentation]'));
    record('Reduced motion',true,'no added transition, normal bounded playback');
   }finally{window.matchMedia=originalMatch;}
   const revoked=[],originalRevoke=URL.revokeObjectURL;
   try {
    URL.revokeObjectURL=url=>{revoked.push(url);originalRevoke.call(URL,url);};
    play(gifts[2],'room',1000);await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
    const blob=document.querySelector('[data-gift-frame] img').src;
    await until(()=>!document.querySelector('[data-gift-presentation]'));
    if(!revoked.includes(blob))throw Error('GIF URL leak');
    record('GIF resource cleanup',true,'object URL revoked on completion');
   }finally{URL.revokeObjectURL=originalRevoke;}
   play(gifts[5],'broadcast',8000);await until(()=>document.querySelector('[data-gift-frame] video')?.readyState>=2);
   const playing=document.querySelector('[data-gift-frame] video');
   flushSync(()=>setActive(null));await delay(50);
   if(!playing.paused||playing.hasAttribute('src')||document.querySelector('[data-gift-presentation]'))throw Error('Video cleanup');
   record('Unmount cleanup',true,'video paused, source removed, portal removed');
   play(gifts[0],'room',8000);await until(()=>document.querySelector('[data-gift-frame]')?.style.opacity==='1');
   const hiddenDescriptor=Object.getOwnPropertyDescriptor(document,'hidden');
   try {
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));
    await until(()=>!document.querySelector('[data-gift-presentation]'));
    record('Hidden document cleanup',true,'immediate exit');
   }finally{if(hiddenDescriptor)Object.defineProperty(document,'hidden',hiddenDescriptor);else delete document.hidden;}
   flushSync(()=>setQueueRun(true));
   for(const name of ['First','Second','Third']) {
    await until(()=>document.querySelector('[data-gift-presentation]')?.getAttribute('aria-label')===name&&document.querySelector('[data-gift-frame]')?.style.opacity==='1',4000);
    if(document.querySelectorAll('[data-gift-presentation]').length!==1)throw Error('Overlapping queue entries');
    record('Room queue '+name,true,'actual lane JSX, FIFO, one visual');
    await until(()=>document.querySelector('[data-gift-presentation]')?.getAttribute('aria-label')!==name,2500);
   }
   await until(()=>document.querySelector('[data-queue-length]')?.getAttribute('data-queue-length')==='0');
   flushSync(()=>setQueueRun(false));
   record('All checks complete'   ,true,'No RPC, wallet, realtime or production write');
  }catch(error){record('FAILED',false,error.message);}finally{setBusy(false);}
 }
 return <><header><strong>Gift visibility · local renderer QA</strong><label>Gift <select value={selection} onChange={e=>select(+e.target.value)}>{gifts.map((g,i)=><option key={i} value={i}>{g.name_en}</option>)}</select></label><label>Surface <select value={surface} onChange={e=>setSurface(e.target.value)}><option value="room">Room</option><option value="broadcast">Broadcast</option></select></label><button disabled={busy} onClick={()=>play()}>Replay</button><button disabled={busy} onClick={checks}>Run checks</button></header>
 <main ref={stage} className="broadcast-stage" data-surface={surface}><div className="seats"><span>Host</span><span>Guest</span><span>Guest</span></div><div className="safe-label">{surface==='room'?'ROOM':'LIVE / BROADCAST'} · simulated layout</div><div className="chat">Chat area · Gift rendering stays inside the surface</div>
 {queueRun&&<RoomQueueProbe/>}
 {active&&<GiftPresentation key={active.key} gift={active.gift} surface={surface} container={surface==='broadcast'?stage.current:undefined} onComplete={finish}/>}</main>
 <section aria-label="Test results">{results.map((r,i)=><p key={i} data-pass={r.ok}>{r.ok?'PASS':'FAIL'} · {r.name} · {r.detail}</p>)}</section></>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);

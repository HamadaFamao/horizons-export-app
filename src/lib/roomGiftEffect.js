// Extracted from Voice Room's global_large_gifts presentation. No settlement API.
export function showRoomGiftEffect({url,isGlobal=false,onConfetti,container}){
 if(!url||!/^https?:|^\//i.test(url)||!(/\.(gif|mp4|webm|png|jpg|jpeg|webp)(\?|#|$)/i.test(url)))return ()=>{};
 const overlay=document.createElement('div');
 overlay.dataset.famoGiftEffect='true';
 overlay.style.cssText=`position:fixed;inset:0;z-index:10000;pointer-events:none;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,${isGlobal?.5:.3});backdrop-filter:blur(${isGlobal?4:2}px);opacity:0;transition:opacity .4s ease`;
 const video=/\.(mp4|webm)(\?|#|$)/i.test(url),asset=document.createElement(video?'video':'img');asset.src=url;
 asset.style.cssText=`max-width:90vw;max-height:80vh;object-fit:contain;border-radius:16px;filter:drop-shadow(0 0 ${isGlobal?60:40}px rgba(245,158,11,.9))`;
 if(video){asset.autoplay=true;asset.loop=false;asset.muted=true;asset.playsInline=true;}
 if(container){overlay.style.position='absolute';overlay.style.overflow='hidden';asset.style.maxWidth='90%';asset.style.maxHeight='80%';}
 overlay.appendChild(asset);(container||document.body).appendChild(overlay);
 const frame=requestAnimationFrame(()=>{overlay.style.opacity='1';});
 if(isGlobal)onConfetti?.();
 let fade;const remove=()=>{clearTimeout(timer);clearTimeout(fade);cancelAnimationFrame(frame);if(video){asset.pause();asset.removeAttribute('src');asset.load();}overlay.remove();document.removeEventListener('visibilitychange',hidden);};
 const hidden=()=>{if(document.hidden)remove();};
 const timer=setTimeout(()=>{overlay.style.opacity='0';fade=setTimeout(remove,400);},isGlobal?5000:4000);
 document.addEventListener('visibilitychange',hidden);return remove;
}

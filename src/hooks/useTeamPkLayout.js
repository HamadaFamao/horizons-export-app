import {useEffect,useRef,useState} from 'react';
import {teamPkLayout} from '@/lib/teamPkLayout';
export function useTeamPkLayout(enabled,syncKey=''){
 const ref=useRef(null),[style,setStyle]=useState({});
 useEffect(()=>{const root=ref.current;if(!enabled||!root){setStyle(old=>Object.keys(old).length?{}:old);return;}let frame,settleTimer;
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const r=root.getBoundingClientRect(),v=window.visualViewport;const height=Math.min(r.height,v?.height??r.height),dock=root.querySelector('.classic-chat-composer');const next={...teamPkLayout(height,dock?.getBoundingClientRect().height||108).style};const slotEl=root.querySelector('.team-live-grid article[data-primary], .pk-lobby-live-grid article[data-primary]');if(slotEl){const sr=slotEl.getBoundingClientRect();if(sr.width>0&&sr.height>0){next['--team-pk-host-top']=Math.round(sr.top-r.top)+'px';next['--team-pk-host-left']=Math.round(sr.left-r.left)+'px';next['--team-pk-host-width']=Math.round(sr.width)+'px';next['--team-pk-host-height']=Math.round(sr.height)+'px';}}setStyle(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);});};
  const observer=new ResizeObserver(measure);observer.observe(root);const dock=root.querySelector('.classic-chat-composer');if(dock)observer.observe(dock);const grid=root.querySelector('.team-live-grid, .pk-lobby-live-grid');if(grid)observer.observe(grid);window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);measure();settleTimer=setTimeout(measure,120);
  return()=>{cancelAnimationFrame(frame);clearTimeout(settleTimer);observer.disconnect();window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure);};
 },[enabled,syncKey]);return {ref,style:enabled?style:{}};
}

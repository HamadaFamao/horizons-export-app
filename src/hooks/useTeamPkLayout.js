import {useEffect,useRef,useState} from 'react';
import {teamPkLayout} from '@/lib/teamPkLayout';
export function useTeamPkLayout(enabled){
 const ref=useRef(null),[style,setStyle]=useState({});
 useEffect(()=>{const root=ref.current;if(!enabled||!root)return;let frame;
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const r=root.getBoundingClientRect(),v=window.visualViewport;const height=Math.min(r.height,v?.height??r.height),dock=root.querySelector('.classic-chat-composer');const next=teamPkLayout(height,dock?.getBoundingClientRect().height||108).style;setStyle(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);});};
  const observer=new ResizeObserver(measure);observer.observe(root);const dock=root.querySelector('.classic-chat-composer');if(dock)observer.observe(dock);window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);measure();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure);};
 },[enabled]);return {ref,style:enabled?style:{}};
}

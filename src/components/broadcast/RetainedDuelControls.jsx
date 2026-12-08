import React,{useLayoutEffect,useRef,useState} from 'react';
import PkGatheringControls from './PkGatheringControls';

// Only the retained 1v1 result uses this dock. It never owns media or commands.
export default function RetainedDuelControls(props){
 const ref=useRef(null),[top,setTop]=useState(null);
 useLayoutEffect(()=>{
  const node=ref.current,root=node?.closest('.broadcast-page');if(!root)return;
  let frame;
  const dock=root.querySelector('.classic-chat-composer');
  const qm=root.querySelector('.live-quick-media');
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const r=root.getBoundingClientRect(),d=dock?.getBoundingClientRect(),q=qm?.getBoundingClientRect(),v=window.visualViewport;
   const qTop=q&&q.height>0?q.top:Infinity;
   const bottom=Math.min(r.bottom,v?(v.offsetTop+v.height):window.innerHeight,d?.top??r.bottom-128,qTop);
   setTop(Math.max(8,bottom-r.top-node.getBoundingClientRect().height-8));
  });};
  const observer=new ResizeObserver(measure);observer.observe(root);observer.observe(node);if(dock)observer.observe(dock);if(qm)observer.observe(qm);
  window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);measure();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('scroll',measure);};
 },[]);
 return <div ref={ref} className="pk-retained-duel-controls" style={top===null?undefined:{top,bottom:'auto'}}><PkGatheringControls {...props}/></div>;
}

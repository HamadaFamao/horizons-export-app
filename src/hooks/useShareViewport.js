import {useEffect,useState} from 'react';

// Same visualViewport/VirtualKeyboard event pattern as useCommentViewport.
// Only positions this overlay; never changes document sizing or scroll position.
export function observeShareViewport(searchRef,onChange) {
 const viewport=window.visualViewport;
 const keyboard=navigator.virtualKeyboard;
 let baseline=viewport?.height||window.innerHeight, engaged=false, frame;
 const update=()=>{
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{
   const top=viewport?.offsetTop||0;
   const height=viewport?.height||window.innerHeight;
   const rect=keyboard?.boundingRect;
   const available=rect?.height>0&&Number.isFinite(rect.top)?Math.max(0,Math.min(height,rect.top-top)):height;
   const focused=document.activeElement===searchRef.current;
   // Ignore pinch zoom as a keyboard signal. Keep the compact mode during blur
   // until the viewport grows again (e.g. tapping a result dismisses the IME).
   const typing=(focused||engaged)&&(viewport?.scale||1)===1&&(available<baseline-1||rect?.height>0);
   engaged=Boolean(typing);
   if(!focused&&!engaged)baseline=height;
   onChange({typing:engaged,metrics:{visibleTop:top,visibleHeight:available,layoutHeight:window.innerHeight,viewportScale:viewport?.scale||1,keyboardHeight:rect?.height||0},style:{'--share-visible-top':`${top}px`,'--share-visible-height':`${available}px`,'--share-visible-bottom':`${Math.max(0,window.innerHeight-top-available)}px`}});
  });
 };
 const events=[[viewport,'resize'],[viewport,'scroll'],[keyboard,'geometrychange'],[window,'resize'],[document,'focusin'],[document,'focusout']];
 events.forEach(([target,event])=>target?.addEventListener(event,update));
 update();
 return()=>{cancelAnimationFrame(frame);events.forEach(([target,event])=>target?.removeEventListener(event,update));};
}
export default function useShareViewport(open,searchRef){
 const[layout,setLayout]=useState({typing:false});
 useEffect(()=>{if(!open){setLayout({typing:false});return;}return observeShareViewport(searchRef,setLayout);},[open,searchRef]);
 return layout;
}

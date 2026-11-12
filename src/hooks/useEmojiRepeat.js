import {useEffect,useRef,useState} from 'react';

// Voice Room's 500ms hold / 800ms repeat interaction, shared with Live.
// A pending send, hidden page, cancelled pointer or unmount stops overlap.
export default function useEmojiRepeat(emoji,send){
 const current=useRef({emoji,send});current.current={emoji,send};
 const press=useRef(),interval=useRef(),longPress=useRef(false),pending=useRef(false);
 const [isAutoRepeating,setAuto]=useState(false);
 const sendOnce=async()=>{if(pending.current||!current.current.emoji||document.hidden)return;pending.current=true;try{await current.current.send(current.current.emoji);}finally{pending.current=false;}};
 const stopRepeat=()=>{clearTimeout(press.current);clearInterval(interval.current);setAuto(false);};
 useEffect(()=>{if(!emoji){clearTimeout(press.current);clearInterval(interval.current);setAuto(false);}},[emoji]);
 const startRepeat=e=>{if(!current.current.emoji)return;stopRepeat();longPress.current=false;e?.currentTarget?.setPointerCapture?.(e.pointerId);press.current=setTimeout(()=>{longPress.current=true;setAuto(true);interval.current=setInterval(()=>void sendOnce(),800);},500);};
 const handleRepeatClick=()=>{if(longPress.current){longPress.current=false;return;}void sendOnce();};
 useEffect(()=>{const stop=()=>{clearTimeout(press.current);clearInterval(interval.current);setAuto(false);};window.addEventListener('blur',stop);document.addEventListener('visibilitychange',stop);return()=>{clearTimeout(press.current);clearInterval(interval.current);window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',stop);};},[]);
 return {isAutoRepeating,startRepeat,stopRepeat,handleRepeatClick};
}

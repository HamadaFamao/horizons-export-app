import {useCallback,useEffect,useRef,useState} from 'react';
import useEmojiRepeat from './useEmojiRepeat';
// The Room interaction owns the transient repeat affordance in both surfaces.
export default function useRoomEmojiInteraction(send, hideDelayMs = 2000){
 const [lastEmoji,setLastEmoji]=useState(null),[visible,setVisible]=useState(false),timer=useRef(null),current=useRef(send);current.current=send;
 const dismiss=useCallback(()=>{clearTimeout(timer.current);setVisible(false);},[]);
 const sendEmoji=useCallback(emoji=>{setLastEmoji(emoji);setVisible(true);clearTimeout(timer.current);timer.current=setTimeout(()=>setVisible(false),hideDelayMs);return current.current(emoji);},[hideDelayMs]);
 const repeat=useEmojiRepeat(visible?lastEmoji:null,sendEmoji);
 useEffect(()=>{const hide=()=>{if(document.hidden)dismiss();};document.addEventListener('visibilitychange',hide);return()=>{clearTimeout(timer.current);document.removeEventListener('visibilitychange',hide);};},[dismiss]);
 return {lastEmoji,visible,sendEmoji,...repeat};
}

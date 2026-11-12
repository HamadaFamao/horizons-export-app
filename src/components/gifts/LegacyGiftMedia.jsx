import React, {useEffect,useRef,useState} from 'react';
import Lottie from 'lottie-react';
import {DotLottieReact} from '@lottiefiles/dotlottie-react';

// Keep existing Lottie gifts in the same bounded one-shot stage as native media.
export default function LegacyGiftMedia({src,style,onReady,onComplete,onError}) {
  const [data,setData]=useState(null), [player,setPlayer]=useState(null);
  const callbacks=useRef({onReady,onComplete,onError});callbacks.current={onReady,onComplete,onError};
  const dot=/\.lottie([?#]|$)/i.test(src);
  useEffect(()=>{
    if(dot)return;
    const controller=new AbortController();
    fetch(src,{signal:controller.signal}).then(r=>{if(!r.ok)throw Error('Media unavailable');return r.json();})
      .then(setData).catch(()=>{if(!controller.signal.aborted)callbacks.current.onError();});
    return()=>controller.abort();
  },[src,dot]);
  useEffect(()=>{
    if(!player)return;
    const ready=()=>callbacks.current.onReady(),complete=()=>callbacks.current.onComplete(),error=()=>callbacks.current.onError();
    player.addEventListener('load',ready);player.addEventListener('complete',complete);player.addEventListener('loadError',error);
    if(player.isLoaded)ready();
    return()=>{player.removeEventListener('load',ready);player.removeEventListener('complete',complete);player.removeEventListener('loadError',error);};
  },[player]);
  return dot?<DotLottieReact src={src} autoplay loop={false} style={style} dotLottieRefCallback={setPlayer}/>
    :data?<Lottie animationData={data} autoplay loop={false} style={style}
      onDOMLoaded={()=>callbacks.current.onReady()} onComplete={()=>callbacks.current.onComplete()}
      onDataFailed={()=>callbacks.current.onError()} rendererSettings={{preserveAspectRatio:'xMidYMid meet'}}/>:null;
}

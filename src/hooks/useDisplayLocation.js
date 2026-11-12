import {useEffect,useState} from 'react';
import {getVisualLocation} from '@/lib/visualContentApi';
import {visualIsCurrent} from '@/lib/visualContent';
export default function useDisplayLocation(key,enabled=true) {
  const [state,setState]=useState({key:null,data:null,loading:true});
  useEffect(()=>{
    if(!enabled)return;
    let cancelled=false,timer,busy=false;
    const refresh=async()=>{if(cancelled||busy||document.visibilityState==='hidden')return;busy=true;clearTimeout(timer);
      try{const data=await getVisualLocation(key);if(!cancelled){setState({key,data,loading:false});timer=setTimeout(refresh,data.delay);}}
      catch{if(!cancelled){setState({key,data:null,loading:false});timer=setTimeout(refresh,30000);}}
      finally{busy=false;}};
    const visibility=()=>{if(document.visibilityState==='visible')refresh();else clearTimeout(timer);};
    refresh();document.addEventListener('visibilitychange',visibility);window.addEventListener('famo:visual-content',refresh);
    return()=>{cancelled=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('famo:visual-content',refresh);};
  },[key,enabled]);
  const data=state.key===key?state.data:null;
  const now=data?data.serverTime+Date.now()-data.receivedAt:Date.now();
  return {location:data?.location,items:(data?.items||[]).filter(i=>visualIsCurrent(i,now)),loading:state.key!==key||state.loading};
}

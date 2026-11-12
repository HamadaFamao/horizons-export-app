import React,{useEffect,useState} from 'react';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import PodcastEntry from './PodcastEntry';
export default function CreatorEnrollment({userId,showPodcast,ar}){
 const [state,setState]=useState({id:null,ready:false,error:''}),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setState({id:userId,ready:false,error:''});collaboration('creator').then(()=>{if(active)setState({id:userId,ready:true,error:''});}).catch(e=>{if(active)setState({id:userId,ready:false,error:collaborationMessage(e,ar)});});return()=>{active=false;};},[userId,ar,retry]);
 return <>{state.error&&<p role="alert">{state.error} <button onClick={()=>setRetry(x=>x+1)}>{ar?'حاول تاني':'Retry'}</button></p>}{showPodcast&&<PodcastEntry ar={ar} creatorReady={state.id===userId&&state.ready}/>}</>;
}

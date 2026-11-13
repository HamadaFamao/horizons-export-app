import React,{useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import PodcastEntry from './PodcastEntry';
export default function CreatorEnrollment({userId,showPodcast}){
 const {t,i18n}=useTranslation();
 const [state,setState]=useState({id:null,ready:false,error:''}),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setState({id:userId,ready:false,error:''});collaboration('creator').then(()=>{if(active)setState({id:userId,ready:true,error:''});}).catch(e=>{if(active)setState({id:userId,ready:false,error:collaborationMessage(e)});});return()=>{active=false;};},[userId,i18n.resolvedLanguage,retry]);
 return <>{state.error&&<p role="alert">{state.error} <button onClick={()=>setRetry(x=>x+1)}>{t('s3.collab.enrollment.retry')}</button></p>}{showPodcast&&<PodcastEntry creatorReady={state.id===userId&&state.ready}/>}</>;
}

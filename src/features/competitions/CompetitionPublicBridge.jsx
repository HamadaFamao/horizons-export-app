import React,{useMemo,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import {CompetitionProvider} from './CompetitionContext';
import {createPublicCompetitionRPC} from './public-rpc-api';
import {unavailableCompetitionAdapter} from './adapter';
// The host supplies a reviewed identity factory explicitly; no URL/storage flag enables it.
export default function CompetitionPublicBridge({children,identitySourceFactory=null}){
 const {i18n}=useTranslation(),{session}=useAuth();const [denied,setDenied]=useState(null);const [identityDenied,setIdentityDenied]=useState(null);
 const token=session?.access_token||null,userId=session?.user?.id||null;
 const owner=useMemo(()=>({token,userId,identitySourceFactory}),[token,userId,identitySourceFactory]);
 const active=useRef(owner);active.current=owner;
 const source=useMemo(()=>token&&userId&&identitySourceFactory?identitySourceFactory({accessToken:token,viewerId:userId}):null,[token,userId,identitySourceFactory]);
 const activeSource=identityDenied===owner?null:source;
 const adapter=useMemo(()=>denied===owner?unavailableCompetitionAdapter:createPublicCompetitionRPC({accessToken:token,userId,identitySource:activeSource,
  onDenied:()=>{if(active.current===owner)setDenied(owner);},
  onIdentityDenied:()=>{if(active.current===owner)setIdentityDenied(owner);}}),[token,userId,activeSource,owner,denied]);
 return <CompetitionProvider adapter={adapter} locale={i18n.language}>{children}</CompetitionProvider>;
}

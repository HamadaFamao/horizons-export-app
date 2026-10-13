import React,{useMemo,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import {CompetitionProvider} from './CompetitionContext';
import {createPublicCompetitionRPC} from './public-rpc-api';
import {unavailableCompetitionAdapter} from './adapter';
export default function CompetitionPublicBridge({children}){
 const {i18n}=useTranslation(),{session}=useAuth();const [denied,setDenied]=useState(null);
 const token=session?.access_token||null,userId=session?.user?.id||null;
 const adapter=useMemo(()=>denied===token&&token?unavailableCompetitionAdapter:createPublicCompetitionRPC({accessToken:token,userId,onDenied:()=>setDenied(token)}),[token,userId,denied]);
 return <CompetitionProvider adapter={adapter} locale={i18n.language}>{children}</CompetitionProvider>;
}

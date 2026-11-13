import FriendsPicker from '@/components/FriendsPicker';
import ConnectionUserCard from '@/components/ConnectionUserCard';
import React,{useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
const FILTERS=[['all','filterAll'],['online','filterOnline'],['recent','filterRecent'],['verified','filterVerified'],['creators','filterCreators']];
export default function CollaborationUserSearch({onSelect,disabled=false,selectOnly=false}){
 const {t,i18n}=useTranslation();
 const [source,setSource]=useState('friends');
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[offset,setOffset]=useState(0),[users,setUsers]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{let active=true;setUsers([]);setError('');if(source!=='everyone'||query.trim().length<2){setLoading(false);return;}setLoading(true);const timer=setTimeout(async()=>{try{const result=await collaboration('search',{query,filter,offset});if(active)setUsers(result.users);}catch(e){if(active)setError(collaborationMessage(e));}finally{if(active)setLoading(false);}},350);return()=>{clearTimeout(timer);active=false;};},[query,filter,offset,i18n.resolvedLanguage,source]);
 const actionText=selectOnly?t('s3.collab.userSearch.select'):t('s3.collab.userSearch.invite');
 if(source==='friends')return <section className="collab-search"><h3>{t('s3.collab.userSearch.chooseFromFriends')}</h3><button type="button" className="social-action" onClick={()=>setSource('everyone')}>{t('s3.collab.userSearch.searchEveryone')}</button><FriendsPicker ar={i18n.resolvedLanguage==='ar'} disabled={disabled} onSelect={onSelect} actionLabel={actionText}/></section>;
 return <section className="collab-search"><button type="button" className="social-action" onClick={()=>setSource('friends')}>{t('s3.collab.userSearch.myFriends')}</button><h3>{selectOnly?t('s3.collab.userSearch.choosePerson'):t('s3.collab.userSearch.inviteSomeone')}</h3><label>{t('s3.collab.userSearch.nameOrIdLabel')}<input value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}} maxLength={80}/></label><label>{t('s3.collab.userSearch.filterLabel')}<select value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}>{FILTERS.map(([v,k])=><option key={v} value={v}>{t(`s3.collab.userSearch.${k}`)}</option>)}</select></label>
 {error&&<p role="alert">{error}</p>}{loading?<p role="status">{t('s3.collab.userSearch.searching')}</p>:users.map(person=><ConnectionUserCard key={person.id} profile={{...person,presence:{online:person.online}}} showFollow={false}><button type="button" disabled={disabled} onClick={()=>onSelect(person)}>{actionText}</button></ConnectionUserCard>)}
 {!loading&&query.trim().length>=2&&!users.length&&!error&&<p>{t('s3.collab.userSearch.noMatches')}</p>}
 <div className="collab-actions"><button type="button" disabled={!offset||loading} onClick={()=>setOffset(x=>Math.max(0,x-20))}>{t('s3.collab.userSearch.previous')}</button><button type="button" disabled={users.length<20||loading||offset>=1000} onClick={()=>setOffset(x=>x+20)}>{t('s3.collab.userSearch.next')}</button></div></section>;
}

import React,{useState} from 'react';
import {useTranslation} from 'react-i18next';
import ContentShareDialog from '@/components/ContentShareDialog';
import {UserPlus} from 'lucide-react';
export default function StudioShare({session,host,onInvite}) {
 const {t,i18n}=useTranslation();
 const [open,setOpen]=useState(false);
 return <><button onClick={()=>setOpen(true)}>{t('s3.collab.share.shareButton')}</button><ContentShareDialog open={open} onOpenChange={setOpen} content={{kind:'studio',id:session.id}} ar={i18n.resolvedLanguage==='ar'} actions={host?[{id:'invite',label:t('s3.collab.share.inviteAction'),icon:UserPlus,onClick:()=>{setOpen(false);onInvite();}}]:[]}/></>;
}

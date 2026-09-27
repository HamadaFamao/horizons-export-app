import React,{useState} from 'react';
import ContentShareDialog from '@/components/ContentShareDialog';
import {UserPlus} from 'lucide-react';
export default function StudioShare({session,host,ar,onInvite}) {
 const [open,setOpen]=useState(false);
 return <><button onClick={()=>setOpen(true)}>{ar?'مشاركة':'Share'}</button><ContentShareDialog open={open} onOpenChange={setOpen} content={{kind:'studio',id:session.id}} ar={ar} actions={host?[{id:'invite',label:ar?'إرسال دعوة دخول':'Invite guests',icon:UserPlus,onClick:()=>{setOpen(false);onInvite();}}]:[]}/></>;
}

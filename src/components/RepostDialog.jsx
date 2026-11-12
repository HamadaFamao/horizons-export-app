import React,{useRef,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import FriendsPicker from './FriendsPicker';
import PostCaption from './PostCaption';
import {repostCaption} from '@/lib/postText';
import {supabase} from '@/lib/supabaseClient';
import './famo-share-sheet.css';
export default function RepostDialog({post,userId,onClose,requireQuality,onSuccess}){
 const [people,setPeople]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false),active=useRef(true);
 React.useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 let caption=post.caption,captionError='';try{caption=repostCaption(post.caption,people);}catch(e){captionError=e.message;}
 const submit=async()=>{if(lock.current||captionError||!userId||!requireQuality())return;lock.current=true;setBusy(true);setError('');try{
 const {error}=await supabase.from('posts').insert({user_id:userId,type:post.type,caption,media_url:post.media_url,thumbnail_url:post.thumbnail_url,duration_seconds:post.duration_seconds,visibility:'public',repost_of:post.id,repost_user_id:post.user_id});
 if(error)throw error;if(active.current){onSuccess();onClose();}
 }catch{if(active.current)setError('Could not repost. Your selected friends are kept. Try again.');}finally{lock.current=false;if(active.current)setBusy(false);}};
 return <Dialog.Root open onOpenChange={open=>{if(!open&&!busy)onClose();}}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/50"/><Dialog.Content className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl border bg-background text-foreground p-5 shadow-xl">
 <Dialog.Title className="text-xl font-bold">Repost</Dialog.Title><Dialog.Description className="text-sm my-3">Share publicly on your profile with credit to the original author. Optionally mention up to 5 friends.</Dialog.Description>
 <FriendsPicker variant="share" actionLabel="Mention" disabled={busy||people.length>=5} hint="Mentions link to a profile. No new mention notification is sent." onSelect={p=>setPeople(old=>old.some(x=>x.profile_id===p.profile_id)?old:[...old,p])}/>
 <div className="flex flex-wrap gap-2 my-3">{people.map(p=><button type="button" key={p.profile_id} disabled={busy} className="border rounded-full px-3 py-1" aria-label={'Remove mention '+p.name} onClick={()=>setPeople(v=>v.filter(x=>x.profile_id!==p.profile_id))}>@{p.name} ×</button>)}</div>
 <div className="border rounded-xl p-3 text-sm" aria-label="Repost caption preview"><PostCaption text={caption||''}/></div>
 {(error||captionError)&&<p role="alert" className="my-3">{error||captionError}</p>}
 <div className="flex gap-3 mt-4"><button type="button" disabled={busy} onClick={onClose} className="border rounded-xl px-4 py-3">Cancel</button><button type="button" disabled={busy||!!captionError} onClick={submit} className="rounded-xl px-4 py-3 bg-primary text-primary-foreground">{busy?'Reposting…':'Repost'}</button></div>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

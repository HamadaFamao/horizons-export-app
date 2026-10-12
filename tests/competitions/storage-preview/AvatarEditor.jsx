import React,{useEffect,useMemo,useRef,useState} from 'react';
export default function AvatarEditor({session}){
 const owner=useMemo(()=>({token:session?.access_token,user:session?.user?.id}),[session?.access_token,session?.user?.id]);
 const current=useRef(owner);current.current=owner;
 const [state,setState]=useState(null),[file,setFile]=useState(null),retry=useRef(null),active=useRef(null);
 const owned=state?.owner===owner?state:null;
 async function request(method,{body,key,expected,signal}={}){
  const r=await fetch('/__competition_local/api/identity/avatar',{method,signal,credentials:'omit',cache:'no-store',
   headers:{Authorization:'Bearer '+owner.token,...(key?{'Idempotency-Key':key,'If-Match':'"'+(expected||'none')+'"'}:{}),
   ...(body?{'Content-Type':body.type}:{})},body});
  if(!r.ok)throw Object.assign(Error(r.status===409?'Image changed. Reload before trying again.':'Image request failed. Retry keeps the same request.'),{status:r.status});
  const value=await r.json();if(value.viewer_id!==owner.user)throw Error('Session changed.');return value;
 }
 async function load(signal){
  try{const head=await request('GET',{signal});if(current.current===owner)setState({owner,head,message:'Private image ready',busy:false});}
  catch(e){if(current.current===owner&&!signal?.aborted)setState({owner,error:e.message});}
 }
 useEffect(()=>{
  retry.current=null;setFile(null);active.current?.abort();const controller=new AbortController();active.current=controller;
  if(owner.token)load(controller.signal);
  return()=>{controller.abort();active.current?.abort();};
  // Every request closes over this exact token owner.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 async function mutate(kind){
  if(!owned?.head||owned.busy||(!file&&kind==='upload'))return;
  const cmd=retry.current?.owner===owner&&retry.current.kind===kind&&retry.current.file===file?retry.current:
   {owner,kind,file,key:crypto.randomUUID(),expected:owned.head.revision};
  retry.current=cmd;setState({...owned,busy:true,error:null});const controller=new AbortController();active.current=controller;
  try{
   await request(kind==='upload'?'POST':'DELETE',{body:kind==='upload'?file:undefined,key:cmd.key,expected:cmd.expected,signal:controller.signal});
   if(current.current!==owner)return;retry.current=null;
   await load(controller.signal);
   if(current.current===owner)setState(s=>({...s,message:kind==='upload'?'Private image saved. Refresh rankings to view it.':'Private image removed. Cleanup queued.'}));
  }catch(e){if(current.current===owner&&!controller.signal.aborted){
   setState({...owned,busy:false,error:e.message});
   if(e.status===409){retry.current=null;await load(controller.signal);if(current.current===owner)setState(s=>({...s,error:e.message}));}
  }}
 }
 if(!owner.token)return null;
 return <section aria-label="Private avatar editor" style={{margin:'16px auto',padding:16,maxWidth:1100,border:'1px solid #e9dfe3',borderRadius:12}}>
  <h2>Private Competition image · local preview</h2><p>PNG, JPEG or WebP · up to 2 MiB. Photos are checked and metadata removed on the server.</p>
  <label>Choose image <input key={owner.token} aria-label="Choose image" type="file" accept="image/png,image/jpeg,image/webp" disabled={owned?.busy}
   style={{maxWidth:'100%'}} onChange={e=>{retry.current=null;setFile(e.target.files?.[0]||null);}}/></label>
  <div><button disabled={!owned?.head||!file||owned?.busy} onClick={()=>mutate('upload')}>Save private image</button>
   <button disabled={!owned?.head?.asset_id||owned?.busy} onClick={()=>mutate('delete')}>Remove private image</button>
   <button disabled={owned?.busy} onClick={()=>{retry.current=null;load();}}>Reload image state</button></div>
  {typeof owned?.head?.profile_complete==='boolean'&&<p aria-label="Profile quality">{owned.head.profile_complete?'Profile complete':'Profile incomplete · add your name and an accepted image'}</p>}
  <p role="status">{owned?.busy?'Saving private image…':owned?.error||owned?.message||'Checking session…'}</p>
 </section>;
}

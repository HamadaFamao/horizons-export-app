import React,{useMemo,useState} from 'react';
import Inventory from '@/features/inventory/Inventory';import {ACCESSORY_COLLECTION} from '@/features/accessories/catalog';
if(!import.meta.env.DEV)throw Error('Local inventory preview only');
export default function InventoryPreview({arabic}){
 const [owner,setOwner]=useState('sample-a');
 const adapter=useMemo(()=>{
  let state={user_id:owner,revision:'0',purchase_enabled:false,items:owner==='sample-a'?ACCESSORY_COLLECTION.filter(x=>x.acquisition==='reward').map((x,i)=>({award_id:'preview-'+i,item_id:x.catalog_id,revision:x.revision,slot:{avatar_frame:'frame',badge:'badge',chat_bubble:'chat_bubble'}[x.subtype],name:arabic?x.name_ar:x.name,image_url:x.image_url,available:true,equipped:false,granted_at:new Date().toISOString(),expires_at:null})):[]};
  return {read:async()=>structuredClone(state),equip:async({slot,awardId})=>{state={...state,revision:String(Number(state.revision)+1),items:state.items.map(x=>x.slot===slot?{...x,equipped:x.award_id===awardId}:x)};return structuredClone(state);}};
 },[owner,arabic]);
 return <><div className="local-preview-label"><label>LOCAL account <select value={owner} onChange={e=>setOwner(e.target.value)}><option value="sample-a">Sample winner</option><option value="sample-b">Empty account</option></select></label></div><React.StrictMode><Inventory key={owner+arabic} adapter={adapter} arabic={arabic} local/></React.StrictMode></>;
}
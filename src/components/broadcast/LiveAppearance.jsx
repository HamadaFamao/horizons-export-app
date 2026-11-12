import React,{useRef,useState} from 'react';
import {uploadLiveCover} from '@/lib/liveCover';
export default function LiveAppearance({userId,cover,busy,onChange,sessionScope,onScope}){
 const [uploading,setUploading]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 const change=async value=>{if(lock.current)return;lock.current=true;setUploading(true);setError('');try{await onChange(value);}catch(e){setError(e.message||'Could not save. Try again.');}finally{lock.current=false;setUploading(false);}};
 const upload=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||lock.current)return;lock.current=true;setUploading(true);setError('');try{await onChange({coverUrl:await uploadLiveCover(file,userId)});}catch(e){setError(e.message||'Cover could not be saved. Retry.');}finally{lock.current=false;setUploading(false);}};
 return <section className="live-appearance"><h3>Channel / Live cover</h3><p>Identity and fallback artwork. Changing this does not change the camera background.</p>{cover&&<img className="live-cover-preview" src={cover} alt="Current Live cover"/>}{onScope&&<label>Apply cover to<select value={sessionScope?'session':'channel'} onChange={e=>onScope(e.target.value==='session')}><option value="channel">Channel · future Lives</option><option value="session">This Live only</option></select></label>}<label className="live-cover-upload">{uploading?'Uploading…':'Choose cover'}<input type="file" accept="image/*" disabled={busy||uploading} onChange={upload}/></label><button disabled={busy||uploading} onClick={()=>change({coverUrl:null})}>Use fallback image</button>
 <p>Your camera uses its original background.</p>{error&&<p role="alert">{error}</p>}</section>;
}

import React,{useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {uploadLiveCover} from '@/lib/liveCover';

export default function LiveAppearance({userId,cover,busy,onChange,sessionScope,onScope}){
 const {t}=useTranslation();
 const [uploading,setUploading]=useState(false),[error,setError]=useState(null);const lock=useRef(false);
 const change=async value=>{if(lock.current)return;lock.current=true;setUploading(true);setError(null);try{await onChange(value);}catch(e){setError(e?.message?{raw:e.message}:{key:'save_failed'});}finally{lock.current=false;setUploading(false);}};
 const upload=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||lock.current)return;lock.current=true;setUploading(true);setError(null);try{await onChange({coverUrl:await uploadLiveCover(file,userId)});}catch(e){setError(e?.message?{raw:e.message}:{key:'cover_save_failed'});}finally{lock.current=false;setUploading(false);}};
 const errorText=error?.key?t('s3.appearance.'+error.key):error?.raw||'';
 return <section className="live-appearance"><h3>{t('s3.appearance.title')}</h3><p>{t('s3.appearance.description')}</p>{cover&&<img className="live-cover-preview" src={cover} alt={t('s3.appearance.current_cover_alt')}/>}{onScope&&<label>{t('s3.appearance.apply_cover_to')}<select value={sessionScope?'session':'channel'} onChange={e=>onScope(e.target.value==='session')}><option value="channel">{t('s3.appearance.scope_channel')}</option><option value="session">{t('s3.appearance.scope_session')}</option></select></label>}<label className="live-cover-upload">{uploading?t('s3.appearance.uploading'):t('s3.appearance.choose_cover')}<input type="file" accept="image/*" disabled={busy||uploading} onChange={upload}/></label><button disabled={busy||uploading} onClick={()=>change({coverUrl:null})}>{t('s3.appearance.use_fallback')}</button>
 <p>{t('s3.appearance.original_background_note')}</p>{errorText&&<p role="alert">{errorText}</p>}</section>;
}

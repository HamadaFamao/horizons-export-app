import React from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Helmet} from 'react-helmet';
import {ArrowLeft, Mic} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import './creator-studio.css';

export default function NewPostPage(){
  const {user,loading}=useAuth(), navigate=useNavigate();
  const {i18n}=useTranslation(), ar=i18n.language.startsWith('ar');
  return <main className="creator-entry quick-post" dir={ar?'rtl':'ltr'}>
    <Helmet><title>{ar?'بوست جديد — Famo':'New Post — Famo'}</title></Helmet>
    <Link className="creator-back" to="/"><ArrowLeft size={18}/>{ar?'رجوع لـFamo':'Back to Famo'}</Link>
    <div className="creator-heading"><span>FAMO / NEW POST</span><h1>{ar?'لحظة تستاهل تتشارك.':'A moment worth sharing.'}</h1><p>{ar?'كلمة، صورة أو فيديو. انشر على طول.':'A thought, a photo or a video. Share it right here.'}</p></div>
    <p className="mb-4 flex items-center gap-2 text-sm text-gray-500"><Mic size={16} aria-hidden="true"/><span>{ar?'بوست صوتي سريع':'Quick Voice'}</span><span className="rounded-full bg-gray-100 px-3 py-1 text-xs">{ar?'قريبًا':'Coming Soon'}</span></p>
    {loading?<p role="status">{ar?'بنجهّز حسابك…':'Getting your account ready…'}</p>:user?<PostUploader initialType="text" onPostCreated={()=>navigate('/')}/>:<div className="creator-signin"><p>{ar?'سجّل دخولك عشان تنشر.':'Sign in to share your post.'}</p><Link to="/auth">{ar?'تسجيل الدخول':'Sign in'}</Link></div>}
  </main>;
}

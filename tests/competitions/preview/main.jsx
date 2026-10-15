import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { CompetitionProvider } from '@/features/competitions/CompetitionContext';
import ChampionshipsHub from '@/features/competitions/ChampionshipsHub';
import WeeklyChampionship from '@/features/competitions/WeeklyChampionship';
import AdminCompetitions from '@/features/competitions/AdminCompetitions';
import CompetitionRoomsCarousel from '@/features/competitions/CompetitionRoomsBanner';
import { HomeShowcaseView } from '@/components/home/HomeShowcaseView';
import { unavailableCompetitionAdapter } from '@/features/competitions/adapter';
import { createMockCompetitionAdapter } from '../mock-adapter.mjs';
import { createAcceptancePreviewAdapter } from '../acceptance-preview-adapter.mjs';
import { createPreviewLab } from './adapter-lab';
import '@/pages/home-experience.css';
import './preview.css';
import InventoryPreview from './inventory-preview';
import AppearancePreview from './appearance-preview';
import {Storefront} from '@/features/store/Storefront';
if (!import.meta.env.DEV) throw new Error('The synthetic Competition entry is for local development only.');
const params = new URLSearchParams(location.search);
const factory = params.get('contract') === 'acceptance-v1' ? createAcceptancePreviewAdapter : createMockCompetitionAdapter;
const lab = params.get('lab') === '1' ? createPreviewLab(factory) : null;
const initialAdapter = lab?.initial || (params.get('adapter') === 'unavailable' ? unavailableCompetitionAdapter : factory({ failure: params.get('adapter') === 'error' }));
const homeItems = [
  { id: 'sample-rooms', key: 'rooms', title: 'Voice Rooms', title_ar: 'غرف صوتية', description: 'Find your people.', cta: 'Join the conversation', destination: '/rooms', accent: '#8b6381' },
  { id: 'sample-championships', key: 'championships', title: 'Championships', title_ar: 'البطولات', description: 'Your week. Your moment.', cta: 'Explore championships', cta_ar: 'اكتشف البطولات', destination: null, accent: '#b27d35' },
];
function Preview() {
  const [adapter, setAdapter] = useState(initialAdapter);
  useEffect(() => lab?.connect(setAdapter), []);
  const [arabic, setArabic] = useState(params.get('lang') === 'ar');
  return <BrowserRouter><CompetitionProvider adapter={adapter} locale={arabic ? 'ar' : 'en'}>
    <header className="local-preview-nav" dir={arabic ? 'rtl' : 'ltr'}><Link to="/" className="local-preview-brand">famo<span>LOCAL STUDIO</span></Link><nav aria-label="Preview navigation"><Link to="/championships">{arabic ? 'البطولات' : 'Championships'}</Link><Link to="/store">{arabic?'المتجر':'Store'}</Link><Link to="/rooms">{arabic ? 'الغرف' : 'Rooms'}</Link><Link to="/admin/competitions">{arabic ? 'الإدارة' : 'Admin'}</Link><button type="button" onClick={() => { setArabic(v => !v); document.documentElement.lang = arabic ? 'en' : 'ar'; }}>{arabic ? 'English' : 'العربية'}</button></nav></header>
    <Routes>
      <Route path="/" element={<div className="local-preview-home"><p className="local-preview-label">LOCAL PREVIEW · Existing Home card components</p><HomeShowcaseView items={homeItems} arabic={arabic}/></div>}/>
      <Route path="/appearance" element={<AppearancePreview/>}/>
      <Route path="/bag" element={<InventoryPreview arabic={arabic}/>}/>
      <Route path="/store" element={<Storefront arabic={arabic}/>}/>
      <Route path="/championships" element={<ChampionshipsHub/>}/>
      <Route path="/championships/:competitionId" element={<WeeklyChampionship/>}/>
      <Route path="/admin/competitions" element={<AdminCompetitions/>}/>
      <Route path="/rooms" element={<main className="champ-page" dir={arabic ? 'rtl' : 'ltr'}><p className="local-preview-label">LOCAL PREVIEW · Existing Rooms slideshow</p><h1 className="local-preview-rooms-title">{arabic ? 'غرف Famo' : 'Rooms Lobby'}</h1><CompetitionRoomsCarousel arabic={arabic} items={[{ id: 'sample-room-slide' }]} renderCard={() => <article className="local-preview-room-slide"><h2>{arabic ? 'مكان لكل حكاية' : 'A room for every story'}</h2><p>{arabic ? 'شريحة محلية لتجربة التنقل داخل البانر.' : 'A local slide for testing the existing carousel.'}</p></article>}/><p className="champ-muted">{arabic ? 'عرض محلي للبانر؛ لا يتم الاتصال بغرف حقيقية.' : 'Local banner view. No real rooms are queried.'}</p></main>}/>
      <Route path="*" element={<Navigate to="/championships" replace/>}/>
    </Routes>
  </CompetitionProvider></BrowserRouter>;
}
createRoot(document.getElementById('root')).render(<Preview/>);

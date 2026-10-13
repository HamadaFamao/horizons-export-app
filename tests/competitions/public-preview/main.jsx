import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route,Link}from'react-router-dom';
import{CompetitionProvider}from'@/features/competitions/CompetitionContext';import{unavailableCompetitionAdapter}from'@/features/competitions/adapter';
import ChampionshipsHub from'@/features/competitions/ChampionshipsHub';import WeeklyChampionship from'@/features/competitions/WeeklyChampionship';
import CompetitionRoomsCarousel from'@/features/competitions/CompetitionRoomsBanner';import{HomeShowcaseView}from'@/components/home/ManagedHomeShowcase';
import{VisualCard}from'@/components/visual/DisplayLocation';import{createAcceptancePreviewAdapter}from'../acceptance-preview-adapter.mjs';
import'@/pages/home-experience.css';
if(!import.meta.env.DEV)throw Error('Synthetic entry is local only');
const params=new URLSearchParams(location.search),ar=params.get('lang')==='ar',state=params.get('state')||'preparing';
const base=createAcceptancePreviewAdapter();
const adapter=state==='preparing'?unavailableCompetitionAdapter:{...base,listCompetitions:async options=>{const data=await base.listCompetitions(options);const id=state==='scheduled'?'local-star-week':state==='finished'?'local-finished-week':'local-rose-week';return{...data,competitions:data.competitions.filter(c=>c.id===id)};}};
const items=[{id:'test-art',image_url:'/creator-photos/funny.webp',title:'A room for every story',title_ar:'مكان لكل حكاية',description:'A second existing Rooms banner',destination:'/rooms',is_active:true}];
document.documentElement.lang=ar?'ar':'en';
createRoot(document.getElementById('root')).render(<BrowserRouter><CompetitionProvider adapter={adapter} locale={ar?'ar':'en'}>
 <header className="test-nav"><Link to="/">FAMO</Link><span>LOCAL DESIGN PREVIEW</span><Link to="/rooms">Rooms</Link></header>
 <Routes><Route path="/" element={<HomeShowcaseView arabic={ar} items={[{id:'home-championship',key:'championships',title:'Championships',title_ar:'بطولات',description:'One Gift. Two leaderboards.',description_ar:'هدية واحدة، ترتيبان.',cta:'Explore',cta_ar:'استكشف',destination:null,image_url:'/creator-photos/competitions.webp',accent:'#8e6ba1'}]}/>}/><Route path="/championships" element={<ChampionshipsHub/>}/><Route path="/championships/:competitionId" element={<WeeklyChampionship/>}/>
 <Route path="/rooms" element={<main className="test-rooms"><h1>{ar?'غرف FAMO':'Rooms Lobby'}</h1><CompetitionRoomsCarousel arabic={ar} items={items} renderCard={item=><VisualCard item={item} arabic={ar}/>}/><h2>{ar?'اكتشف غرفتك':'Find your room'}</h2></main>}/></Routes>
 </CompetitionProvider></BrowserRouter>);

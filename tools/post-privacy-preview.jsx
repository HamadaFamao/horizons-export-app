import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import PostCard from '@/components/PostCard';
import '@/index.css';

// Serve only with preview-social-identity.mjs, which replaces Supabase with mocks.
createRoot(document.getElementById('root')).render(<BrowserRouter><main className="max-w-xl mx-auto p-3"><p className="bg-amber-50 p-3 mb-4 text-sm">LOCAL FIXTURE — no Production data or writes</p><PostCard post={{id:17,user_id:'22222222-2222-4222-8222-222222222222',user_profile_id:'123456',user_name:'Nour Hassan',user_avatar:'/branding/logo-primary.png',visibility:'friends',type:'photo',media_url:'/branding/logo-primary.png',caption:'Local privacy review'}} currentUserId="22222222-2222-4222-8222-222222222222"/></main></BrowserRouter>);

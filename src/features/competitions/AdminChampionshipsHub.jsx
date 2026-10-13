import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Trophy, ArrowUpRight, Clock3 } from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import './competitions.css';
export function championshipAdminLink(search, selected) { const params=new URLSearchParams(search);if(selected)params.set('competition',selected);else params.delete('competition');return '/admin/competitions'+(params.size?'?'+params.toString():''); }
export default function AdminChampionshipsHub() {
 const {arabic:ar}=useCompetition(),{search}=useLocation();
 return <main className="champ-page champ-admin-hub" dir={ar?'rtl':'ltr'}><header className="champ-admin-heading"><div><small className="champ-eyebrow">FAMO / ADMIN</small><h1>{ar?'البطولات والجوائز':'Championships & Rewards'}</h1><p>{ar?'اختار البطولة لإدارة إعداداتها ودوراتها وجوائزها.':'Choose a championship to manage its settings, cycles and rewards.'}</p></div></header><p className="champ-muted">{ar?'حساب Staff لإدارة الإعدادات حسب الصلاحيات الممنوحة. لتجربة المنافسة استخدم حسابًا عاديًا منفصلًا.':'Use your Staff account to manage settings through its assigned permissions. Test competition participation with a separate ordinary account.'}</p><div className="champ-admin-hub-grid"><Link className="champ-admin-hub-card" to={championshipAdminLink(search,'weekly-gift')}><Trophy size={34}/><h2>{ar?'بطولة الهدايا الأسبوعية':'Weekly Gift Championship'}</h2><p>{ar?'هدية جديدة كل أسبوع. منافسة مستقلة للمُرسلين والمُستقبلين.':'A new Gift each week. Separate Sender and Receiver competitions.'}</p><span><Clock3 size={16}/>{ar?'إعدادات البطولة والدورات':'Settings & cycles'} <ArrowUpRight size={18}/></span></Link></div></main>;
}

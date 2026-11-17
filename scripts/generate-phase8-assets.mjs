import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const CHAMP_DIR = path.join(ROOT, 'public', 'accessories', 'championship');
const COLL_DIR = path.join(ROOT, 'public', 'accessories', 'collection');
const GIFTS_DIR = path.join(ROOT, 'public', 'gifts', 'phase8');

for (const dir of [CHAMP_DIR, COLL_DIR, GIFTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ---------------------------------------------------------------------------
// 1. Calm Classic Minimalist Avatar Frames (12 total)
//    Clean twin concentric rings, subtle satin bevel, tiny jewel glint at top/bottom.
// ---------------------------------------------------------------------------
const CLASSIC_FRAMES = [
  {
    dir: CHAMP_DIR,
    slug: 'sovereign',
    title: 'Sovereign Classic Gold Frame',
    c1: '#FFF3C4',
    c2: '#E3B34C',
    c3: '#8A5D19',
    inner: '#FCE9A6',
    glint: '#FFFBEB',
    accentDot: '#D97706',
    doubleBand: true,
  },
  {
    dir: CHAMP_DIR,
    slug: 'moonlight',
    title: 'Moonlight Classic Silver Frame',
    c1: '#F8FAFC',
    c2: '#CBD5E1',
    c3: '#64748B',
    inner: '#E2E8F0',
    glint: '#FFFFFF',
    accentDot: '#94A3B8',
    doubleBand: true,
  },
  {
    dir: CHAMP_DIR,
    slug: 'ember',
    title: 'Ember Classic Bronze Frame',
    c1: '#FFEDD5',
    c2: '#D98A4E',
    c3: '#7C3E18',
    inner: '#FED7AA',
    glint: '#FFF7ED',
    accentDot: '#EA580C',
    doubleBand: true,
  },
  {
    dir: CHAMP_DIR,
    slug: 'rose-laurel',
    title: 'Rose Quartz Classic Frame',
    c1: '#FFF1F5',
    c2: '#E89AB4',
    c3: '#8B4563',
    inner: '#FBCFE8',
    glint: '#FFF5F8',
    accentDot: '#DB2777',
    doubleBand: false,
  },
  {
    dir: CHAMP_DIR,
    slug: 'aurora',
    title: 'Aurora Calm Teal Frame',
    c1: '#CCFBF1',
    c2: '#5BB8AE',
    c3: '#1E5E63',
    inner: '#99F6E4',
    glint: '#F0FDFA',
    accentDot: '#0D9488',
    doubleBand: false,
  },
  {
    dir: CHAMP_DIR,
    slug: 'velvet',
    title: 'Velvet Calm Plum Frame',
    c1: '#F3E8FF',
    c2: '#A98BD8',
    c3: '#4C3373',
    inner: '#DDD6FE',
    glint: '#FAF5FF',
    accentDot: '#7C3AED',
    doubleBand: false,
  },
  {
    dir: COLL_DIR,
    slug: 'regalia',
    title: 'Regalia Champagne Frame',
    c1: '#FEF9C3',
    c2: '#D4B06A',
    c3: '#6B4F1D',
    inner: '#FDE68A',
    glint: '#FFFBEB',
    accentDot: '#B45309',
    doubleBand: true,
  },
  {
    dir: COLL_DIR,
    slug: 'classic-gold-line',
    title: 'Classic Satin 24K Line Frame',
    c1: '#FEF3C7',
    c2: '#C99A3B',
    c3: '#785116',
    inner: '#FDE68A',
    glint: '#FFFFFF',
    accentDot: null,
    doubleBand: false,
  },
  {
    dir: COLL_DIR,
    slug: 'platinum-silk',
    title: 'Platinum Silk Classic Frame',
    c1: '#FFFFFF',
    c2: '#CBD5E1',
    c3: '#475569',
    inner: '#F1F5F9',
    glint: '#FFFFFF',
    accentDot: '#60A5FA',
    doubleBand: true,
  },
  {
    dir: COLL_DIR,
    slug: 'pearl-blush',
    title: 'Pearl Blush Minimal Frame',
    c1: '#FFF5F7',
    c2: '#F2BAC9',
    c3: '#9D5C72',
    inner: '#FFE4EC',
    glint: '#FFFFFF',
    accentDot: '#F472B6',
    doubleBand: false,
  },
  {
    dir: COLL_DIR,
    slug: 'emerald-calm',
    title: 'Emerald Calm Luxury Frame',
    c1: '#D1FAE5',
    c2: '#3B9E7E',
    c3: '#0F4D3F',
    inner: '#A7F3D0',
    glint: '#ECFDF5',
    accentDot: '#EAB308',
    doubleBand: true,
  },
  {
    dir: COLL_DIR,
    slug: 'obsidian-noir',
    title: 'Obsidian Noir Classic Frame',
    c1: '#64748B',
    c2: '#1E293B',
    c3: '#090D16',
    inner: '#D4AF37',
    glint: '#FDE68A',
    accentDot: '#D4AF37',
    doubleBand: true,
  },
];

function buildClassicFrameSvg(f) {
  const id = f.slug.replace(/[^a-z0-9]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>${f.title}</title><defs><linearGradient id="g_${id}" x1="28" y1="24" x2="212" y2="216" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="${f.c1}"/><stop offset="48%" stop-color="${f.c2}"/><stop offset="100%" stop-color="${f.c3}"/></linearGradient><linearGradient id="r_${id}" x1="204" y1="36" x2="36" y2="204" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="${f.glint}" stop-opacity=".9"/><stop offset="50%" stop-color="${f.c2}" stop-opacity=".35"/><stop offset="100%" stop-color="${f.c3}" stop-opacity=".85"/></linearGradient></defs><circle cx="120" cy="120" r="87.5" stroke="url(#r_${id})" stroke-width="1.2" opacity=".72"/><circle cx="120" cy="120" r="82" stroke="url(#g_${id})" stroke-width="${f.doubleBand ? 7 : 5.5}"/><circle cx="120" cy="120" r="76.5" stroke="${f.inner}" stroke-width="1.35" opacity=".9"/>${f.doubleBand ? `<circle cx="120" cy="120" r="91" stroke="${f.inner}" stroke-width=".9" stroke-opacity=".55"/>` : ''}<path d="M74 49a80 80 0 0 1 92 0" stroke="${f.glint}" stroke-width="2" stroke-linecap="round" opacity=".82"/><path d="M76 192a80 80 0 0 0 88 0" stroke="${f.glint}" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>${f.accentDot ? `<circle cx="120" cy="34.5" r="3.2" fill="${f.glint}" stroke="${f.c3}" stroke-width=".9"/><circle cx="120" cy="205.5" r="2.2" fill="${f.accentDot}" opacity=".9"/>` : `<circle cx="120" cy="38" r="2" fill="${f.glint}" opacity=".9"/>`}</svg>`;
}

// ---------------------------------------------------------------------------
// 2. Luxury Badges (10 total)
// ---------------------------------------------------------------------------
const BADGE_DEFS = [
  {
    slug: 'starkeeper',
    title: 'Star Keeper Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Star Keeper</title><defs><linearGradient id="bg" x1="20" y1="60" x2="220" y2="180" gradientUnits="userSpaceOnUse"><stop stop-color="#3B234A"/><stop offset=".5" stop-color="#58305E"/><stop offset="1" stop-color="#221230"/></linearGradient><linearGradient id="rim" x1="20" y1="60" x2="220" y2="180" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF5C0"/><stop offset=".5" stop-color="#E7B855"/><stop offset="1" stop-color="#9A641E"/></linearGradient></defs><rect x="24" y="76" width="192" height="88" rx="44" fill="url(#bg)" stroke="url(#rim)" stroke-width="5"/><rect x="33" y="85" width="174" height="70" rx="35" stroke="#FFF3C4" stroke-opacity=".45" stroke-width="1.5"/><path d="M120 92l8 16 18 2-13 12 3 18-16-8-16 8 3-18-13-12 18-2 8-16z" fill="url(#rim)" stroke="#FFFBEB" stroke-width="1.4"/><circle cx="62" cy="120" r="6" fill="url(#rim)"/><circle cx="178" cy="120" r="6" fill="url(#rim)"/></svg>`,
  },
  {
    slug: 'rose-voice',
    title: 'Rose Voice Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Rose Voice</title><defs><linearGradient id="bg" x1="24" y1="74" x2="216" y2="166" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF1F6"/><stop offset=".5" stop-color="#FBCFE8"/><stop offset="1" stop-color="#F472B6"/></linearGradient><linearGradient id="rim" x1="24" y1="74" x2="216" y2="166" gradientUnits="userSpaceOnUse"><stop stop-color="#FDA4AF"/><stop offset="1" stop-color="#9D174D"/></linearGradient></defs><rect x="24" y="76" width="192" height="88" rx="44" fill="url(#bg)" stroke="url(#rim)" stroke-width="4.5"/><rect x="74" y="96" width="92" height="48" rx="24" fill="#831843" fill-opacity=".1"/><path d="M98 112v16m11-24v32m11-40v48m11-36v24m11-18v12" stroke="#9D174D" stroke-width="5.5" stroke-linecap="round"/><circle cx="52" cy="120" r="8" fill="#DB2777" fill-opacity=".28"/><circle cx="188" cy="120" r="8" fill="#DB2777" fill-opacity=".28"/></svg>`,
  },
  {
    slug: 'royal-mark',
    title: 'Royal Mark Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Royal Mark</title><defs><linearGradient id="bg" x1="24" y1="76" x2="216" y2="164" gradientUnits="userSpaceOnUse"><stop stop-color="#1E1B4B"/><stop offset=".55" stop-color="#4C1D95"/><stop offset="1" stop-color="#0F172A"/></linearGradient><linearGradient id="gld" x1="40" y1="70" x2="200" y2="170" gradientUnits="userSpaceOnUse"><stop stop-color="#FEF3C7"/><stop offset=".5" stop-color="#F59E0B"/><stop offset="1" stop-color="#92400E"/></linearGradient></defs><rect x="24" y="76" width="192" height="88" rx="44" fill="url(#bg)" stroke="url(#gld)" stroke-width="5"/><path d="M88 136l-8-30 22 14 18-24 18 24 22-14-8 30H88z" fill="url(#gld)" stroke="#FFFBEB" stroke-width="1.5"/><rect x="88" y="139" width="64" height="7" rx="3.5" fill="url(#gld)"/><circle cx="54" cy="120" r="5" fill="#FDE68A"/><circle cx="186" cy="120" r="5" fill="#FDE68A"/></svg>`,
  },
  {
    slug: 'golden-crest',
    title: 'Golden Crest Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Golden Crest</title><defs><linearGradient id="g" x1="40" y1="30" x2="200" y2="210" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFBEB"/><stop offset=".45" stop-color="#F59E0B"/><stop offset="1" stop-color="#78350F"/></linearGradient></defs><path d="M120 34l68 28v54c0 46-29 76-68 92-39-16-68-46-68-92V62l68-28z" fill="#1F160A" stroke="url(#g)" stroke-width="6"/><path d="M120 52l52 21v42c0 36-22 60-52 74-30-14-52-38-52-74V73l52-21z" fill="url(#g)" fill-opacity=".14" stroke="#FDE68A" stroke-width="1.5"/><path d="M120 80l10 22 24 3-17 17 4 24-21-11-21 11 4-24-17-17 24-3 10-22z" fill="url(#g)"/></svg>`,
  },
  {
    slug: 'neon-pulse-badge',
    title: 'Neon Pulse Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Neon Pulse</title><defs><linearGradient id="bg" x1="22" y1="76" x2="218" y2="164" gradientUnits="userSpaceOnUse"><stop stop-color="#090D16"/><stop offset=".5" stop-color="#1E1B4B"/><stop offset="1" stop-color="#0F172A"/></linearGradient><linearGradient id="n" x1="22" y1="76" x2="218" y2="164" gradientUnits="userSpaceOnUse"><stop stop-color="#22D3EE"/><stop offset=".5" stop-color="#A855F7"/><stop offset="1" stop-color="#EC4899"/></linearGradient></defs><rect x="22" y="76" width="196" height="88" rx="44" fill="url(#bg)" stroke="url(#n)" stroke-width="5"/><path d="M46 120h34l14-24 18 48 18-48 16 24h48" stroke="url(#n)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="46" cy="120" r="4" fill="#22D3EE"/><circle cx="194" cy="120" r="4" fill="#EC4899"/></svg>`,
  },
  {
    slug: 'velvet-heart',
    title: 'Velvet Heart Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Velvet Heart</title><defs><linearGradient id="h" x1="50" y1="50" x2="190" y2="190" gradientUnits="userSpaceOnUse"><stop stop-color="#FDA4AF"/><stop offset=".45" stop-color="#E11D48"/><stop offset="1" stop-color="#881337"/></linearGradient></defs><rect x="26" y="78" width="188" height="84" rx="42" fill="#4C0519" stroke="#FDA4AF" stroke-width="4.5"/><path d="M120 144s-28-17-28-35a15 15 0 0 1 28-7.5A15 15 0 0 1 148 109c0 18-28 35-28 35z" fill="url(#h)" stroke="#FFE4E6" stroke-width="2"/><circle cx="62" cy="120" r="5" fill="#FDA4AF"/><circle cx="178" cy="120" r="5" fill="#FDA4AF"/></svg>`,
  },
  {
    slug: 'emerald-shield',
    title: 'Emerald Shield Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Emerald Shield</title><defs><linearGradient id="em" x1="40" y1="40" x2="200" y2="200" gradientUnits="userSpaceOnUse"><stop stop-color="#A7F3D0"/><stop offset=".45" stop-color="#10B981"/><stop offset="1" stop-color="#064E3B"/></linearGradient></defs><path d="M120 36l64 26v52c0 42-26 70-64 88-38-18-64-46-64-88V62l64-26z" fill="#022C22" stroke="url(#em)" stroke-width="5.5"/><path d="M120 72l24 44-24 44-24-44 24-44z" fill="url(#em)" stroke="#ECFDF5" stroke-width="2"/></svg>`,
  },
  {
    slug: 'sapphire-star',
    title: 'Sapphire Star Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Sapphire Star</title><defs><linearGradient id="sp" x1="30" y1="70" x2="210" y2="170" gradientUnits="userSpaceOnUse"><stop stop-color="#E0F2FE"/><stop offset=".5" stop-color="#0284C7"/><stop offset="1" stop-color="#0C4A6E"/></linearGradient></defs><rect x="24" y="78" width="192" height="84" rx="42" fill="#082F49" stroke="url(#sp)" stroke-width="5"/><path d="M120 88l8 24 24 8-24 8-8 24-8-24-24-8 24-8 8-24z" fill="url(#sp)" stroke="#F0F9FF" stroke-width="1.5"/><circle cx="62" cy="120" r="6" fill="#38BDF8"/><circle cx="178" cy="120" r="6" fill="#38BDF8"/></svg>`,
  },
  {
    slug: 'obsidian-crown',
    title: 'Obsidian Crown Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Obsidian Crown</title><defs><linearGradient id="au" x1="30" y1="76" x2="210" y2="164" gradientUnits="userSpaceOnUse"><stop stop-color="#FDE68A"/><stop offset=".5" stop-color="#D97706"/><stop offset="1" stop-color="#78350F"/></linearGradient></defs><rect x="24" y="78" width="192" height="84" rx="42" fill="#090D16" stroke="url(#au)" stroke-width="4.5"/><rect x="31" y="85" width="178" height="70" rx="35" stroke="#475569" stroke-width="1"/><path d="M84 136l-6-28 24 14 18-24 18 24 24-14-6 28H84z" fill="url(#au)"/><circle cx="120" cy="122" r="4.5" fill="#38BDF8"/></svg>`,
  },
  {
    slug: 'diamond-wings',
    title: 'Diamond Wings Badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>Diamond Wings</title><defs><linearGradient id="dw" x1="20" y1="70" x2="220" y2="170" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFFFF"/><stop offset=".5" stop-color="#93C5FD"/><stop offset="1" stop-color="#3B82F6"/></linearGradient></defs><path d="M22 92c34 2 62 12 80 28-26 6-52 22-66 42 4-24-4-48-14-70zm196 0c-34 2-62 12-80 28 26 6 52 22 66 42-4-24 4-48 14-70z" fill="url(#dw)" opacity=".92"/><path d="M120 76l28 44-28 44-28-44 28-44z" fill="#EFF6FF" stroke="#3B82F6" stroke-width="4"/></svg>`,
  },
];

// ---------------------------------------------------------------------------
// 3. Chat Bubbles (10 total)
// ---------------------------------------------------------------------------
const BUBBLE_DEFS = [
  { slug: 'rose-chat', title: 'Rose Whisper Bubble', bg1: '#FFF1F7', bg2: '#F6D1E4', border: '#D78BB0', accent: '#BE185D', tail: '#F6D1E4' },
  { slug: 'ocean-chat', title: 'Ocean Echo Bubble', bg1: '#F0FDFF', bg2: '#BAE6FD', border: '#38BDF8', accent: '#0369A1', tail: '#BAE6FD' },
  { slug: 'midnight-chat', title: 'Midnight Starlight Bubble', bg1: '#1E1B4B', bg2: '#312E81', border: '#A78BFA', accent: '#E9D5FF', tail: '#312E81' },
  { slug: 'pearl-minimal-chat', title: 'Pearl Minimal Bubble', bg1: '#FFFFFF', bg2: '#F1F5F9', border: '#CBD5E1', accent: '#334155', tail: '#F1F5F9' },
  { slug: 'royal-gold-chat', title: 'Royal Gold Bubble', bg1: '#FFFBEB', bg2: '#FDE68A', border: '#D97706', accent: '#78350F', tail: '#FDE68A' },
  { slug: 'sunset-blush-chat', title: 'Sunset Blush Bubble', bg1: '#FFF7ED', bg2: '#FDBA74', border: '#F97316', accent: '#9A3412', tail: '#FDBA74' },
  { slug: 'emerald-silk-chat', title: 'Emerald Silk Bubble', bg1: '#ECFDF5', bg2: '#A7F3D0', border: '#10B981', accent: '#064E3B', tail: '#A7F3D0' },
  { slug: 'neon-cyber-chat', title: 'Neon Cyber Bubble', bg1: '#090D16', bg2: '#1E1B4B', border: '#22D3EE', accent: '#67E8F9', tail: '#1E1B4B' },
  { slug: 'obsidian-luxe-chat', title: 'Obsidian Luxe Bubble', bg1: '#111827', bg2: '#1F2937', border: '#D4AF37', accent: '#FDE68A', tail: '#1F2937' },
  { slug: 'celestial-aurora-chat', title: 'Celestial Aurora Bubble', bg1: '#0C4A6E', bg2: '#4C1D95', border: '#60A5FA', accent: '#E0F2FE', tail: '#4C1D95' },
];

function buildChatBubbleSvg(b) {
  const id = b.slug.replace(/[^a-z0-9]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none"><title>${b.title}</title><defs><linearGradient id="cb_${id}" x1="28" y1="62" x2="212" y2="178" gradientUnits="userSpaceOnUse"><stop stop-color="${b.bg1}"/><stop offset="1" stop-color="${b.bg2}"/></linearGradient></defs><path d="M58 64h124c19 0 34 15 34 34v32c0 19-15 34-34 34H94l-32 24 8-24H58c-19 0-34-15-34-34V98c0-19 15-34 34-34z" fill="url(#cb_${id})" stroke="${b.border}" stroke-width="5" stroke-linejoin="round"/><rect x="52" y="96" width="112" height="10" rx="5" fill="${b.accent}" fill-opacity=".68"/><rect x="52" y="118" width="76" height="10" rx="5" fill="${b.accent}" fill-opacity=".4"/><circle cx="186" cy="114" r="8" fill="${b.border}" fill-opacity=".8"/></svg>`;
}

// ---------------------------------------------------------------------------
// 4. Luxury Entrance Vehicles (10 total)
// ---------------------------------------------------------------------------
const VEHICLE_DEFS = [
  {
    slug: 'rose-roadster',
    title: 'Rose Roadster',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Rose Roadster</title><defs><linearGradient id="rr" x1="20" y1="90" x2="220" y2="175" gradientUnits="userSpaceOnUse"><stop stop-color="#FFE4EC"/><stop offset=".45" stop-color="#F472B6"/><stop offset="1" stop-color="#9D174D"/></linearGradient></defs><ellipse cx="120" cy="192" rx="96" ry="9" fill="#9D174D" opacity=".2"/><path d="M18 148h26m-14 10h20" stroke="#F9A8D4" stroke-width="3.5" stroke-linecap="round"/><path d="M24 148c8-18 28-24 54-24l26-26h50l30 26 28 12c6 4 8 10 6 18l-8 14H24z" fill="url(#rr)" stroke="#FFF1F5" stroke-width="2.5"/><path d="M100 103h46l22 21H86z" fill="#31102F" opacity=".88"/><circle cx="68" cy="168" r="23" fill="#1F122B"/><circle cx="68" cy="168" r="12" fill="url(#rr)"/><circle cx="176" cy="168" r="23" fill="#1F122B"/><circle cx="176" cy="168" r="12" fill="url(#rr)"/><path d="M196 142h18" stroke="#FEF08A" stroke-width="6" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'aurora-coupe',
    title: 'Aurora Coupe',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Aurora Coupe</title><defs><linearGradient id="ac" x1="22" y1="84" x2="218" y2="175" gradientUnits="userSpaceOnUse"><stop stop-color="#CCFBF1"/><stop offset=".5" stop-color="#2DD4BF"/><stop offset="1" stop-color="#0F766E"/></linearGradient></defs><ellipse cx="122" cy="192" rx="96" ry="9" fill="#0F766E" opacity=".22"/><path d="M18 152l16-24 44-12 28-30h52l34 32 28 16-4 32H18z" fill="url(#ac)" stroke="#F0FDFA" stroke-width="2.5"/><path d="M96 112l20-21h38l22 21z" fill="#0F172A"/><path d="M48 134h128" stroke="#99F6E4" stroke-width="3" stroke-linecap="round"/><circle cx="66" cy="166" r="24" fill="#0F172A"/><circle cx="66" cy="166" r="13" fill="url(#ac)"/><circle cx="176" cy="166" r="24" fill="#0F172A"/><circle cx="176" cy="166" r="13" fill="url(#ac)"/><path d="M198 140h20" stroke="#FEF9C3" stroke-width="6" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'royal-airship',
    title: 'Royal Airship',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Royal Airship</title><defs><linearGradient id="ra" x1="30" y1="45" x2="210" y2="165" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFBEB"/><stop offset=".45" stop-color="#F59E0B"/><stop offset="1" stop-color="#78350F"/></linearGradient></defs><ellipse cx="120" cy="198" rx="70" ry="7" fill="#78350F" opacity=".16"/><ellipse cx="122" cy="100" rx="88" ry="44" fill="url(#ra)" stroke="#FFFBEB" stroke-width="3"/><path d="M36 100h172M64 66c36 10 80 10 116 0M64 134c36-10 80-10 116 0" fill="none" stroke="#92400E" stroke-width="2.5" opacity=".75"/><path d="M24 84l24 16-24 16z" fill="#B45309"/><path d="M84 148h76l-10 24H94z" fill="#451A03" stroke="#FDE68A" stroke-width="2.5"/><path d="M98 140v8m48-8v8" stroke="#FDE68A" stroke-width="3"/><circle cx="122" cy="160" r="5" fill="#38BDF8"/></svg>`,
  },
  {
    slug: 'phantom-gt',
    title: 'Phantom Gold GT',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Phantom Gold GT</title><defs><linearGradient id="pg" x1="20" y1="90" x2="220" y2="175" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF7D6"/><stop offset=".45" stop-color="#D4AF37"/><stop offset="1" stop-color="#4B3611"/></linearGradient></defs><ellipse cx="120" cy="192" rx="100" ry="8" fill="#4B3611" opacity=".25"/><path d="M18 164l4-32 42-10 24-30h66l36 28 32 8 2 36H18z" fill="#18181B" stroke="url(#pg)" stroke-width="3.5"/><path d="M88 97h62l28 24H72z" fill="#334155"/><path d="M24 140h194" stroke="url(#pg)" stroke-width="4"/><circle cx="62" cy="166" r="23" fill="#09090B" stroke="url(#pg)" stroke-width="2.5"/><circle cx="62" cy="166" r="11" fill="url(#pg)"/><circle cx="180" cy="166" r="23" fill="#09090B" stroke="url(#pg)" stroke-width="2.5"/><circle cx="180" cy="166" r="11" fill="url(#pg)"/><path d="M206 136h14" stroke="#FEF08A" stroke-width="6" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'crimson-ferrari',
    title: 'Crimson Hypercar',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Crimson Hypercar</title><defs><linearGradient id="cf" x1="20" y1="95" x2="225" y2="175" gradientUnits="userSpaceOnUse"><stop stop-color="#FCA5A5"/><stop offset=".4" stop-color="#DC2626"/><stop offset="1" stop-color="#7F1D1D"/></linearGradient></defs><ellipse cx="120" cy="192" rx="98" ry="8" fill="#7F1D1D" opacity=".22"/><path d="M16 146h24" stroke="#FCA5A5" stroke-width="4" stroke-linecap="round"/><path d="M20 156l14-26 38-10 34-26h46l36 24 34 14-4 28H20z" fill="url(#cf)" stroke="#FEE2E2" stroke-width="2.2"/><path d="M98 100h44l26 20H80z" fill="#111827"/><circle cx="64" cy="166" r="23" fill="#111827"/><circle cx="64" cy="166" r="12" fill="#E5E7EB"/><circle cx="178" cy="166" r="23" fill="#111827"/><circle cx="178" cy="166" r="12" fill="#E5E7EB"/><path d="M200 138h18" stroke="#FEF08A" stroke-width="5.5" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'neon-cyberblade',
    title: 'Neon Cyberblade',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Neon Cyberblade</title><defs><linearGradient id="nc" x1="20" y1="80" x2="220" y2="175" gradientUnits="userSpaceOnUse"><stop stop-color="#22D3EE"/><stop offset=".5" stop-color="#8B5CF6"/><stop offset="1" stop-color="#EC4899"/></linearGradient></defs><ellipse cx="120" cy="192" rx="92" ry="8" fill="#8B5CF6" opacity=".24"/><path d="M20 144h34m-24 12h28" stroke="#22D3EE" stroke-width="3.5" stroke-linecap="round"/><path d="M36 154l32-44h48l48-16 40 36-12 24H36z" fill="#0F172A" stroke="url(#nc)" stroke-width="4"/><circle cx="64" cy="162" r="26" fill="#020617" stroke="#22D3EE" stroke-width="4"/><circle cx="64" cy="162" r="13" stroke="#A855F7" stroke-width="3" fill="none"/><circle cx="178" cy="162" r="26" fill="#020617" stroke="#EC4899" stroke-width="4"/><circle cx="178" cy="162" r="13" stroke="#22D3EE" stroke-width="3" fill="none"/></svg>`,
  },
  {
    slug: 'imperial-yacht',
    title: 'Imperial Yacht',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Imperial Yacht</title><defs><linearGradient id="iy" x1="25" y1="75" x2="215" y2="185" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFFFF"/><stop offset=".55" stop-color="#BAE6FD"/><stop offset="1" stop-color="#0284C7"/></linearGradient></defs><path d="M22 178c18-8 34 8 52 0s34 8 52 0 34 8 52 0 34 8 46 0" fill="none" stroke="#38BDF8" stroke-width="4.5" stroke-linecap="round"/><path d="M26 144h192l-26 28H46z" fill="url(#iy)" stroke="#0369A1" stroke-width="2.5"/><path d="M58 144l18-30h92l18 30z" fill="#F8FAFC" stroke="#0284C7" stroke-width="2"/><path d="M84 114l14-20h48l12 20z" fill="#0C4A6E"/><path d="M52 152h132" stroke="#F59E0B" stroke-width="3"/></svg>`,
  },
  {
    slug: 'sky-falcon-jet',
    title: 'Sky Falcon Private Jet',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Sky Falcon Jet</title><defs><linearGradient id="sf" x1="25" y1="60" x2="215" y2="165" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFFFF"/><stop offset=".5" stop-color="#CBD5E1"/><stop offset="1" stop-color="#475569"/></linearGradient></defs><ellipse cx="120" cy="196" rx="84" ry="7" fill="#334155" opacity=".18"/><path d="M24 128c26-14 66-22 126-24l44-24 14 6-24 26 28 10c-8 14-26 20-58 20H64l-26 18-14-4 14-18z" fill="url(#sf)" stroke="#F59E0B" stroke-width="2.5"/><path d="M74 118l40-36 16 2-24 34z" fill="#94A3B8" stroke="#F8FAFC" stroke-width="1.5"/><path d="M162 114l20-4-10 12z" fill="#0EA5E9"/><path d="M70 130h66" stroke="#F59E0B" stroke-width="3" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'emerald-carriage',
    title: 'Emerald Royal Carriage',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Emerald Carriage</title><defs><linearGradient id="ec" x1="40" y1="60" x2="200" y2="170" gradientUnits="userSpaceOnUse"><stop stop-color="#A7F3D0"/><stop offset=".5" stop-color="#059669"/><stop offset="1" stop-color="#064E3B"/></linearGradient></defs><ellipse cx="120" cy="194" rx="88" ry="8" fill="#064E3B" opacity=".2"/><path d="M62 84c0-22 24-34 58-34s58 12 58 34v52c0 12-10 20-24 20H86c-14 0-24-8-24-20z" fill="url(#ec)" stroke="#FDE68A" stroke-width="4"/><rect x="92" y="84" width="56" height="44" rx="12" fill="#ECFDF5" fill-opacity=".22" stroke="#FDE68A" stroke-width="2.5"/><circle cx="76" cy="166" r="24" fill="none" stroke="#F59E0B" stroke-width="5"/><circle cx="76" cy="166" r="6" fill="#FDE68A"/><circle cx="164" cy="166" r="24" fill="none" stroke="#F59E0B" stroke-width="5"/><circle cx="164" cy="166" r="6" fill="#FDE68A"/><path d="M40 144h24m114 0h32" stroke="#F59E0B" stroke-width="4" stroke-linecap="round"/></svg>`,
  },
  {
    slug: 'celestial-pegasus',
    title: 'Celestial Golden Pegasus',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><title>Celestial Pegasus</title><defs><linearGradient id="cp" x1="30" y1="40" x2="210" y2="185" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFBEB"/><stop offset=".45" stop-color="#F59E0B"/><stop offset="1" stop-color="#7C2D12"/></linearGradient></defs><ellipse cx="120" cy="198" rx="80" ry="7" fill="#B45309" opacity=".18"/><path d="M52 134c18-24 44-32 76-26l24-38 22 10-12 30 32 14-14 20-26-4-16 32H84l14-26-46-12z" fill="url(#cp)" stroke="#FFFBEB" stroke-width="2.2"/><path d="M112 104c-26-36-62-44-82-22 14 26 34 38 66 42z" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2.5"/><circle cx="176" cy="96" r="4" fill="#38BDF8"/><path d="M62 56l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10z" fill="#FDE68A"/></svg>`,
  },
];

// ---------------------------------------------------------------------------
// 5. 40 Multi-Tier + Interactive AR Gift SVGs (public/gifts/phase8/*.svg)
// ---------------------------------------------------------------------------
const GIFT_SVGS = [
  // 10 SMALL GIFTS
  {
    file: 'espresso-cup.svg',
    title: 'Arabic Espresso',
    body: `<circle cx="80" cy="80" r="64" fill="#451A03" fill-opacity=".14"/><path d="M44 68h58v30a26 26 0 0 1-26 26h-6a26 26 0 0 1-26-26V68z" fill="#FDE68A" stroke="#92400E" stroke-width="4"/><path d="M102 74h12a10 10 0 0 1 0 20h-12" stroke="#D97706" stroke-width="5" fill="none"/><path d="M60 40c-4 10 6 14 2 22m16-24c-4 10 6 14 2 22m16-20c-4 10 6 14 2 22" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="73" cy="126" rx="40" ry="7" fill="#D97706"/>`,
  },
  {
    file: 'velvet-tulip.svg',
    title: 'Velvet Tulip',
    body: `<circle cx="80" cy="80" r="64" fill="#881337" fill-opacity=".14"/><path d="M80 86v48" stroke="#10B981" stroke-width="6" stroke-linecap="round"/><path d="M80 120c-18-6-26-18-24-28 12 2 22 10 24 28zm0 4c18-6 26-18 24-28-12 2-22 10-24 28z" fill="#34D399"/><path d="M54 54c0 24 12 38 26 38s26-14 26-38l-14 12-12-20-12 20-14-12z" fill="#F43F5E" stroke="#FFE4E6" stroke-width="2.5"/>`,
  },
  {
    file: 'finger-heart.svg',
    title: 'Sparkle Heart',
    body: `<circle cx="80" cy="80" r="64" fill="#EC4899" fill-opacity=".14"/><path d="M80 124S36 96 36 66a22 22 0 0 1 44-10 22 22 0 0 1 44 10c0 30-44 58-44 58z" fill="#FB7185" stroke="#FFF1F2" stroke-width="4"/><path d="M118 32l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10z" fill="#FDE047"/>`,
  },
  {
    file: 'golden-butterfly.svg',
    title: 'Golden Butterfly',
    body: `<circle cx="80" cy="80" r="64" fill="#D97706" fill-opacity=".14"/><path d="M78 78C56 36 22 44 32 76c6 18 28 20 46 10-20 8-32 24-18 36 16 14 22-8 18-44zm4 0c22-42 56-34 46-2-6 18-28 20-46 10 20 8 32 24 18 36-16 14-22-8-18-44z" fill="#FBBF24" stroke="#FFFBEB" stroke-width="2.5"/><rect x="77" y="56" width="6" height="54" rx="3" fill="#78350F"/>`,
  },
  {
    file: 'luxury-chocolate.svg',
    title: 'Swiss Chocolate',
    body: `<circle cx="80" cy="80" r="64" fill="#78350F" fill-opacity=".16"/><rect x="38" y="42" width="84" height="84" rx="18" fill="#5B210B" stroke="#FDE68A" stroke-width="4"/><path d="M80 42v84M38 84h84" stroke="#F59E0B" stroke-width="6"/><path d="M80 42c-14-14-28-6-22 6l22-6zm0 0c14-14 28-6 22 6l-22-6z" fill="#F59E0B"/>`,
  },
  {
    file: 'sparkler-wand.svg',
    title: 'Star Wand',
    body: `<circle cx="80" cy="80" r="64" fill="#7C3AED" fill-opacity=".14"/><path d="M36 126l56-56" stroke="#E2E8F0" stroke-width="7" stroke-linecap="round"/><path d="M100 32l8 20 22 4-16 15 4 21-18-10-18 10 4-21-16-15 22-4 8-20z" fill="#FDE047" stroke="#FEF9C3" stroke-width="2.5"/>`,
  },
  {
    file: 'perfume-mist.svg',
    title: 'Oud Perfume',
    body: `<circle cx="80" cy="80" r="64" fill="#B45309" fill-opacity=".15"/><rect x="64" y="34" width="32" height="18" rx="4" fill="#F59E0B" stroke="#FFFBEB" stroke-width="2"/><rect x="44" y="52" width="72" height="76" rx="22" fill="#FDE68A" fill-opacity=".86" stroke="#B45309" stroke-width="4"/><rect x="58" y="74" width="44" height="32" rx="8" fill="#78350F" fill-opacity=".85"/>`,
  },
  {
    file: 'love-letter.svg',
    title: 'VIP Note',
    body: `<circle cx="80" cy="80" r="64" fill="#F43F5E" fill-opacity=".14"/><rect x="30" y="50" width="100" height="68" rx="14" fill="#FFF1F2" stroke="#FB7185" stroke-width="4"/><path d="M34 56l46 34 46-34" fill="none" stroke="#FB7185" stroke-width="4"/><circle cx="80" cy="88" r="10" fill="#E11D48"/>`,
  },
  {
    file: 'crystal-feather.svg',
    title: 'Crystal Feather',
    body: `<circle cx="80" cy="80" r="64" fill="#06B6D4" fill-opacity=".15"/><path d="M122 36c-38 8-68 40-82 88m14-20c18 2 34-8 44-24-16 2-30-6-36-20 18-2 32-12 36-24" fill="none" stroke="#38BDF8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  {
    file: 'moon-lantern.svg',
    title: 'Ramadan Moon Lantern',
    body: `<circle cx="80" cy="80" r="64" fill="#F59E0B" fill-opacity=".15"/><path d="M80 24v14" stroke="#FDE68A" stroke-width="4"/><path d="M58 46h44l10 20-12 50H60L48 66z" fill="#B45309" stroke="#FDE68A" stroke-width="3.5"/><rect x="66" y="68" width="28" height="36" rx="8" fill="#FEF08A"/>`,
  },

  // 10 MEDIUM GIFTS
  {
    file: 'royal-bouquet.svg',
    title: 'Imperial Rose Bouquet',
    body: `<circle cx="80" cy="80" r="66" fill="#BE185D" fill-opacity=".16"/><path d="M50 76h60l-16 54H66z" fill="#FCE7F3" stroke="#DB2777" stroke-width="3.5"/><circle cx="62" cy="60" r="16" fill="#F43F5E" stroke="#FFE4E6" stroke-width="2"/><circle cx="98" cy="60" r="16" fill="#E11D48" stroke="#FFE4E6" stroke-width="2"/><circle cx="80" cy="48" r="18" fill="#FB7185" stroke="#FFF1F2" stroke-width="2.5"/>`,
  },
  {
    file: 'neon-headphones.svg',
    title: 'Neon DJ Headphones',
    body: `<circle cx="80" cy="80" r="66" fill="#7C3AED" fill-opacity=".18"/><path d="M36 92v-8a44 44 0 0 1 88 0v8" fill="none" stroke="#22D3EE" stroke-width="9" stroke-linecap="round"/><rect x="26" y="84" width="20" height="42" rx="10" fill="#A855F7" stroke="#E0F2FE" stroke-width="2.5"/><rect x="114" y="84" width="20" height="42" rx="10" fill="#EC4899" stroke="#E0F2FE" stroke-width="2.5"/>`,
  },
  {
    file: 'lucky-chest.svg',
    title: 'Lucky Treasure Chest',
    body: `<circle cx="80" cy="80" r="66" fill="#D97706" fill-opacity=".16"/><rect x="30" y="54" width="100" height="70" rx="14" fill="#92400E" stroke="#FDE68A" stroke-width="4"/><path d="M30 82h100" stroke="#F59E0B" stroke-width="6"/><rect x="70" y="72" width="20" height="22" rx="5" fill="#FDE047" stroke="#78350F" stroke-width="2"/>`,
  },
  {
    file: 'crystal-music-box.svg',
    title: 'Crystal Music Box',
    body: `<circle cx="80" cy="80" r="66" fill="#3B82F6" fill-opacity=".16"/><circle cx="80" cy="70" r="36" fill="#E0F2FE" fill-opacity=".35" stroke="#60A5FA" stroke-width="4"/><path d="M72 82V56l20-6v26" fill="none" stroke="#1D4ED8" stroke-width="4"/><rect x="46" y="106" width="68" height="24" rx="8" fill="#1E3A8A" stroke="#93C5FD" stroke-width="3"/>`,
  },
  {
    file: 'shooting-star.svg',
    title: 'Twin Shooting Star',
    body: `<circle cx="80" cy="80" r="66" fill="#6366F1" fill-opacity=".16"/><path d="M26 122l64-56m-48 64l48-42" stroke="#93C5FD" stroke-width="6" stroke-linecap="round"/><path d="M104 30l8 18 20 3-14 14 3 19-17-9-17 9 3-19-14-14 20-3 8-18z" fill="#FDE047" stroke="#FFFBEB" stroke-width="2"/>`,
  },
  {
    file: 'golden-mic.svg',
    title: '24K Golden Mic',
    body: `<circle cx="80" cy="80" r="66" fill="#F59E0B" fill-opacity=".16"/><rect x="62" y="28" width="36" height="56" rx="18" fill="#FBBF24" stroke="#FFFBEB" stroke-width="3.5"/><path d="M48 76a32 32 0 0 0 64 0m-32 32v24m-20 0h40" fill="none" stroke="#D97706" stroke-width="5.5" stroke-linecap="round"/>`,
  },
  {
    file: 'sapphire-necklace.svg',
    title: 'Sapphire Necklace',
    body: `<circle cx="80" cy="80" r="66" fill="#0284C7" fill-opacity=".16"/><path d="M36 46c12 42 76 42 88 0" fill="none" stroke="#E2E8F0" stroke-width="4.5" stroke-dasharray="3 6"/><path d="M80 80l20 26-20 26-20-26 20-26z" fill="#38BDF8" stroke="#F0F9FF" stroke-width="3.5"/>`,
  },
  {
    file: 'fireworks-symphony.svg',
    title: 'Neon Fireworks',
    body: `<circle cx="80" cy="80" r="66" fill="#EC4899" fill-opacity=".16"/><path d="M80 28v104M28 80h104M43 43l74 74m0-74l-74 74" stroke="#F472B6" stroke-width="5" stroke-linecap="round"/><circle cx="80" cy="80" r="14" fill="#FDE047"/>`,
  },
  {
    file: 'lucky-lamp.svg',
    title: 'Magic Genie Lamp',
    body: `<circle cx="80" cy="80" r="66" fill="#D97706" fill-opacity=".16"/><path d="M40 94c14 18 54 18 72 0l18-16-14-6-14 10H54L36 68c-8 8-6 18 4 26z" fill="#F59E0B" stroke="#FFFBEB" stroke-width="3"/><rect x="64" y="108" width="32" height="12" rx="6" fill="#B45309"/>`,
  },
  {
    file: 'diamond-solitaire.svg',
    title: 'Platinum Diamond Ring',
    body: `<circle cx="80" cy="80" r="66" fill="#38BDF8" fill-opacity=".16"/><circle cx="80" cy="96" r="32" fill="none" stroke="#E2E8F0" stroke-width="8"/><path d="M80 28l22 18-22 22-22-22 22-18z" fill="#7DD3FC" stroke="#FFFFFF" stroke-width="3"/>`,
  },

  // 10 GRAND / LUXURY GIFTS
  {
    file: 'sports-hypercar.svg',
    title: 'Famo Golden Bugatti',
    body: `<circle cx="80" cy="80" r="68" fill="#F59E0B" fill-opacity=".18"/><path d="M18 104l14-24 28-8 20-20h34l22 22 10 10-4 20H18z" fill="#F59E0B" stroke="#FFFBEB" stroke-width="3"/><path d="M70 60h26l14 16H58z" fill="#1E293B"/><circle cx="48" cy="106" r="14" fill="#0F172A" stroke="#FDE68A" stroke-width="3"/><circle cx="116" cy="106" r="14" fill="#0F172A" stroke="#FDE68A" stroke-width="3"/>`,
  },
  {
    file: 'phoenix-rebirth.svg',
    title: 'Golden Phoenix',
    body: `<circle cx="80" cy="80" r="68" fill="#EA580C" fill-opacity=".18"/><path d="M80 124c-26-10-46-32-52-66 18 8 34 22 44 40L80 34l8 64c10-18 26-32 44-40-6 34-26 56-52 66z" fill="#F97316" stroke="#FEF08A" stroke-width="3"/>`,
  },
  {
    file: 'neon-dragon.svg',
    title: 'Cyber Imperial Dragon',
    body: `<circle cx="80" cy="80" r="68" fill="#06B6D4" fill-opacity=".18"/><path d="M34 114c10-28 24-50 48-68l22 14-14 14 34 12-16 18-32-4c-10 12-18 24-22 34z" fill="#8B5CF6" stroke="#22D3EE" stroke-width="3.5"/><circle cx="82" cy="58" r="5" fill="#FDE047"/>`,
  },
  {
    file: 'royal-jet.svg',
    title: 'Emperor Private Jet',
    body: `<circle cx="80" cy="80" r="68" fill="#3B82F6" fill-opacity=".18"/><path d="M22 88c20-10 48-14 92-16l24-16 8 4-14 16 14 8c-6 10-22 14-48 14H46l-16 12-10-2z" fill="#F8FAFC" stroke="#F59E0B" stroke-width="3"/><path d="M56 76l26-26 12 2-16 24z" fill="#94A3B8"/>`,
  },
  {
    file: 'diamond-pegasus.svg',
    title: 'Diamond Pegasus',
    body: `<circle cx="80" cy="80" r="68" fill="#60A5FA" fill-opacity=".18"/><path d="M40 94c14-16 32-20 52-16l14-26 16 8-10 20 22 10-10 14H66l-26-10z" fill="#BAE6FD" stroke="#FFFFFF" stroke-width="3"/><path d="M76 74C56 44 32 40 20 56c12 18 28 26 52 28z" fill="#EFF6FF"/>`,
  },
  {
    file: 'ocean-yacht.svg',
    title: 'Imperial Super Yacht',
    body: `<circle cx="80" cy="80" r="68" fill="#0284C7" fill-opacity=".18"/><path d="M22 98h116l-16 20H36z" fill="#F8FAFC" stroke="#0369A1" stroke-width="3"/><path d="M44 98l12-22h52l12 22z" fill="#38BDF8" stroke="#F0F9FF" stroke-width="2.5"/><path d="M24 126c14-6 28 6 42 0s28 6 42 0 28 6 34 0" fill="none" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>`,
  },
  {
    file: 'galaxy-meteor.svg',
    title: 'Celestial Galaxy Meteor',
    body: `<circle cx="80" cy="80" r="68" fill="#7C3AED" fill-opacity=".2"/><ellipse cx="80" cy="80" rx="54" ry="20" transform="rotate(-24 80 80)" fill="none" stroke="#C084FC" stroke-width="5"/><circle cx="80" cy="80" r="26" fill="#38BDF8" stroke="#FFFFFF" stroke-width="3"/>`,
  },
  {
    file: 'arabian-palace.svg',
    title: 'Royal Crystal Palace',
    body: `<circle cx="80" cy="80" r="68" fill="#F59E0B" fill-opacity=".18"/><path d="M36 122V74h88v48H36z" fill="#FEF3C7" stroke="#D97706" stroke-width="3"/><path d="M62 74c0-18 18-32 18-32s18 14 18 32z" fill="#F59E0B" stroke="#FFFBEB" stroke-width="2.5"/><path d="M70 122V94a10 10 0 0 1 20 0v28z" fill="#78350F"/>`,
  },
  {
    file: 'imperial-throne.svg',
    title: 'Sovereign Golden Throne',
    body: `<circle cx="80" cy="80" r="68" fill="#B45309" fill-opacity=".2"/><path d="M52 126V52l28-18 28 18v74H52z" fill="#78350F" stroke="#FBBF24" stroke-width="4"/><rect x="44" y="90" width="72" height="18" rx="6" fill="#F59E0B"/><circle cx="80" cy="56" r="10" fill="#EF4444" stroke="#FDE68A" stroke-width="2"/>`,
  },
  {
    file: 'universe-galaxy.svg',
    title: 'Famo Sovereign Universe',
    body: `<circle cx="80" cy="80" r="68" fill="#1E1B4B" fill-opacity=".35"/><ellipse cx="80" cy="80" rx="58" ry="22" transform="rotate(-25 80 80)" fill="none" stroke="#FDE047" stroke-width="4.5"/><ellipse cx="80" cy="80" rx="58" ry="22" transform="rotate(25 80 80)" fill="none" stroke="#38BDF8" stroke-width="4.5"/><circle cx="80" cy="80" r="22" fill="#F59E0B" stroke="#FFFBEB" stroke-width="3"/>`,
  },

  // 10 LIVE FACE-INTERACTIVE AR GIFTS
  {
    file: 'ar-emperor-crown.svg',
    title: 'AR Royal Crown Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#F59E0B" fill-opacity=".2"/><path d="M30 48h16m-8-8v16m84 44h16m-8-8v16" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/><path d="M38 106L30 56l28 22 22-36 22 36 28-22-8 50H38z" fill="#FBBF24" stroke="#FFFBEB" stroke-width="3"/><circle cx="80" cy="80" r="7" fill="#38BDF8"/>`,
  },
  {
    file: 'ar-starlight-tiara.svg',
    title: 'AR Diamond Tiara Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#A855F7" fill-opacity=".2"/><path d="M28 104c18-38 86-38 104 0z" fill="none" stroke="#F8FAFC" stroke-width="4"/><path d="M80 42l8 16 16 6-16 6-8 16-8-16-16-6 16-6 8-16z" fill="#BAE6FD" stroke="#FFFFFF" stroke-width="2"/>`,
  },
  {
    file: 'ar-gold-aviator.svg',
    title: 'AR Gold Shades Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#D97706" fill-opacity=".18"/><path d="M28 70h42c0 24-12 34-22 34-14 0-20-12-20-34zm62 0h42c0 24-6 34-20 34-10 0-22-10-22-34z" fill="#1E293B" stroke="#FBBF24" stroke-width="4.5"/><path d="M70 72h20" stroke="#FBBF24" stroke-width="4"/>`,
  },
  {
    file: 'ar-cyber-visor.svg',
    title: 'AR Cyber Visor Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#06B6D4" fill-opacity=".22"/><path d="M26 62h108l-10 38H88l-8-14-8 14H36z" fill="#22D3EE" fill-opacity=".65" stroke="#EC4899" stroke-width="4"/><path d="M48 80h64" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`,
  },
  {
    file: 'ar-heart-glasses.svg',
    title: 'AR Heart Glasses Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#EC4899" fill-opacity=".2"/><path d="M52 104S30 88 30 70a12 12 0 0 1 22-6 12 12 0 0 1 22 6c0 18-22 34-22 34zm56 0S86 88 86 70a12 12 0 0 1 22-6 12 12 0 0 1 22 6c0 18-22 34-22 34z" fill="#F43F5E" fill-opacity=".85" stroke="#FDA4AF" stroke-width="3"/>`,
  },
  {
    file: 'ar-velvet-cat.svg',
    title: 'AR Velvet Cat Ears Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#4C1D95" fill-opacity=".2"/><path d="M36 94l12-46 28 28zm88 0l-12-46-28 28z" fill="#1E1B4B" stroke="#F472B6" stroke-width="3.5"/><path d="M74 106h12l-6 8z" fill="#FB7185"/><path d="M44 108h18m36 0h18" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`,
  },
  {
    file: 'ar-venetian-mask.svg',
    title: 'AR Golden Mask Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#4338CA" fill-opacity=".2"/><path d="M24 72c18-18 38-18 56-6 18-12 38-12 56 6-6 26-26 32-56 18-30 14-50 8-56-18z" fill="#312E81" stroke="#FBBF24" stroke-width="4"/><ellipse cx="56" cy="76" rx="12" ry="7" fill="#E0E7FF"/><ellipse cx="104" cy="76" rx="12" ry="7" fill="#E0E7FF"/>`,
  },
  {
    file: 'ar-butterfly-halo.svg',
    title: 'AR Butterfly Halo Filter',
    body: `<circle cx="80" cy="80" r="66" fill="#8B5CF6" fill-opacity=".2"/><ellipse cx="80" cy="96" rx="46" ry="12" fill="none" stroke="#FDE68A" stroke-width="3" stroke-dasharray="5 5"/><path d="M52 72c-16-22-30-6-16 8 10 8 16 0 16-8zm56 0c16-22 30-6 16 8-10 8-16 0-16-8z" fill="#38BDF8" stroke="#FFFFFF" stroke-width="2"/><circle cx="80" cy="54" r="10" fill="#F472B6"/>`,
  },
  {
    file: 'ar-shoulder-dragon.svg',
    title: 'AR Shoulder Dragon Pet',
    body: `<circle cx="80" cy="80" r="66" fill="#DC2626" fill-opacity=".2"/><path d="M46 116c10-26 24-44 48-56l14 14-12 12 22 10-12 16-22-4-12 18z" fill="#F59E0B" stroke="#FEF08A" stroke-width="3"/><path d="M62 72c-16-24-36-20-34-4 12 12 22 14 34 4z" fill="#EF4444"/><circle cx="96" cy="68" r="4" fill="#38BDF8"/>`,
  },
  {
    file: 'ar-royal-mantle.svg',
    title: 'AR Imperial Royal Mantle',
    body: `<circle cx="80" cy="80" r="66" fill="#991B1B" fill-opacity=".22"/><path d="M52 54l-4-22 18 10 14-18 14 18 18-10-4 22z" fill="#FBBF24" stroke="#FFFBEB" stroke-width="2"/><path d="M30 124c12-34 32-44 50-44s38 10 50 44H30z" fill="#991B1B" stroke="#FDE68A" stroke-width="4"/><circle cx="80" cy="96" r="8" fill="#38BDF8"/>`,
  },
];

async function writeSvgAndPng(targetDir, slug, svgMarkup) {
  const svgPath = path.join(targetDir, `${slug}.svg`);
  const pngPath = path.join(targetDir, `${slug}.png`);
  fs.writeFileSync(svgPath, svgMarkup, 'utf8');
  await sharp(Buffer.from(svgMarkup))
    .resize(480, 480)
    .png({ compressionLevel: 9 })
    .toFile(pngPath);
}

async function main() {
  for (const frame of CLASSIC_FRAMES) {
    await writeSvgAndPng(frame.dir, frame.slug, buildClassicFrameSvg(frame));
  }
  for (const badge of BADGE_DEFS) {
    await writeSvgAndPng(COLL_DIR, badge.slug, badge.svg);
  }
  for (const bubble of BUBBLE_DEFS) {
    await writeSvgAndPng(COLL_DIR, bubble.slug, buildChatBubbleSvg(bubble));
  }
  for (const vehicle of VEHICLE_DEFS) {
    await writeSvgAndPng(COLL_DIR, vehicle.slug, vehicle.svg);
  }

  for (const gift of GIFT_SVGS) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" fill="none"><title>${gift.title}</title>${gift.body}</svg>`;
    fs.writeFileSync(path.join(GIFTS_DIR, gift.file), svg, 'utf8');
  }

  console.log(
    `Generated: ${CLASSIC_FRAMES.length} classic frames, ${BADGE_DEFS.length} badges, ${BUBBLE_DEFS.length} bubbles, ${VEHICLE_DEFS.length} vehicles (.svg+.png), and ${GIFT_SVGS.length} gift SVGs.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

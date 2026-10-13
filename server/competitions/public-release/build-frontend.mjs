import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const root=process.cwd(),base=path.resolve('.vercel/competition-release/paused-source'),dest=path.resolve('.vercel/competition-release/public-source');
const evidence='docs/competitions/evidence/public-presentation-2026-10-13';
fs.mkdirSync(evidence,{recursive:true});fs.mkdirSync(dest,{recursive:true});
for(const n of fs.readdirSync(base).filter(n=>!['node_modules','dist'].includes(n)))fs.cpSync(path.join(base,n),path.join(dest,n),{recursive:true});
if(!fs.existsSync(path.join(dest,'node_modules')))fs.symlinkSync(path.join(root,'node_modules'),path.join(dest,'node_modules'),'junction');
fs.cpSync('src/features/competitions',path.join(dest,'src/features/competitions'),{recursive:true});
for(const name of ['RoomsBannerCarousel.jsx','rooms-banner-carousel.css'])fs.copyFileSync('src/components/visual/'+name,path.join(dest,'src/components/visual',name));
const edit=(file,fn)=>{const p=path.join(dest,file),s=fs.readFileSync(p,'utf8'),n=fn(s);assert.notEqual(s,n,file);fs.writeFileSync(p,n);};
edit('src/App.jsx',s=>"import ChampionshipsHub from '@/features/competitions/ChampionshipsHub';\nimport WeeklyChampionship from '@/features/competitions/WeeklyChampionship';\nimport CompetitionPublicBridge from '@/features/competitions/CompetitionPublicBridge';\n"+s.replace('<Routes>','<CompetitionPublicBridge><Routes>').replace('</Routes>','</Routes></CompetitionPublicBridge>').replace('<Route path="/" element={<HomePage />} />','<Route path="/" element={<HomePage />} />\n          <Route path="/championships" element={<ChampionshipsHub />} />\n          <Route path="/championships/:competitionId" element={<WeeklyChampionship />} />'));
edit('src/components/home/ManagedHomeShowcase.jsx',s=>s.replace("href=homeLiveDestination(item,visualDestination(item.destination),qaLive)","href=item.key==='championships'?'/championships':homeLiveDestination(item,visualDestination(item.destination),qaLive)"));
edit('src/components/visual/DisplayLocation.jsx',s=>s.replace("import RoomsBannerCarousel from './RoomsBannerCarousel';","import CompetitionRoomsCarousel from '@/features/competitions/CompetitionRoomsBanner';").replace("if(!items.length)return null;","if(!enabled || (!items.length && locationKey!=='rooms.lobby.banner'))return null;").replace('<RoomsBannerCarousel ','<CompetitionRoomsCarousel '));
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const shared=['src/App.jsx','src/components/home/ManagedHomeShowcase.jsx','src/components/visual/DisplayLocation.jsx','src/components/visual/RoomsBannerCarousel.jsx','src/components/visual/rooms-banner-carousel.css'],changes=[];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else{const rel=path.relative(dest,p).replaceAll('\\','/'),old=path.join(base,rel);if(!fs.existsSync(old)||sha(old)!==sha(p))changes.push({path:rel,sha256:sha(p)});}}}
walk(path.join(dest,'src'));assert.ok(changes.every(x=>x.path.startsWith('src/features/competitions/')||shared.includes(x.path)));
fs.writeFileSync(evidence+'/frontend-isolation.json',JSON.stringify({baselineDeployment:'dpl_6YVEkMejtQfsnFVujURaTLUyxPYe',changes,backendChanged:false},null,2));
console.log({dest,changedFiles:changes.length,sharedFiles:changes.filter(x=>shared.includes(x.path)).map(x=>x.path)});

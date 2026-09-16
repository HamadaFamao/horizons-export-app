import fs from 'node:fs';import path from 'node:path';
const base='.vercel/external-sharing-posters-release/source',root='.vercel/broadcast-core-review',dest=root+'/source';
if(fs.existsSync(dest))throw Error('Review snapshot already exists; inspect before replacing it.');
fs.cpSync(base,dest,{recursive:true,filter:p=>!path.relative(base,p).split(path.sep).includes('node_modules')});
const files=['src/lib/broadcast.js','src/lib/broadcastMedia.js','src/hooks/useBroadcast.js','src/hooks/useBroadcastMedia.js','src/components/broadcast/BroadcastVideo.jsx','src/pages/BroadcastDirectory.jsx','src/pages/BroadcastPage.jsx','src/pages/broadcast.css'];
for(const file of files){fs.mkdirSync(path.dirname(path.join(dest,file)),{recursive:true});fs.copyFileSync(file,path.join(dest,file));}
function insert(file,needle,addition){const p=path.join(dest,file),s=fs.readFileSync(p,'utf8');if(!s.includes(needle))throw Error('Baseline anchor missing '+file);fs.writeFileSync(p,s.replace(needle,needle+addition));}
insert('src/App.jsx',"import CollaborationDiscover from '@/pages/CollaborationDiscover';","\nimport BroadcastDirectory from '@/pages/BroadcastDirectory';\nimport BroadcastPage from '@/pages/BroadcastPage';");
insert('src/App.jsx','<Route path="/discover/podcasts" element={<ProtectedRoute><CollaborationDiscover /></ProtectedRoute>} />','\n          <Route path="/live" element={<ProtectedRoute><BroadcastDirectory /></ProtectedRoute>} />\n          <Route path="/live/:broadcastId" element={<ProtectedRoute><BroadcastPage /></ProtectedRoute>} />');
insert('src/pages/CreatorStudioPage.jsx',"{user&&<CreatorEnrollment userId={user.id} showPodcast={selected.id==='podcast'} ar={ar}/>} ","\n    {user&&selected.id==='live'&&<Link className=\"creator-quick\" to=\"/live\">{ar?'افتح Famo Live':'Open Famo Live'}</Link>}");
fs.symlinkSync(path.resolve('node_modules'),path.join(dest,'node_modules'),'junction');
fs.writeFileSync(root+'/scope.json',JSON.stringify({base,files:[...files,'src/App.jsx','src/pages/CreatorStudioPage.jsx'],note:'Two existing files patched against deployed snapshot; unrelated working changes excluded. Local review only.'},null,2));
console.log('Prepared isolated Broadcast local review; no deployment.');

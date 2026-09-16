import fs from 'node:fs';import path from 'node:path';
const base='.vercel/broadcast-core-review/source',root='.vercel/broadcast-social-review',dest=root+'/source';
if(fs.existsSync(dest))throw Error('Snapshot already exists');
fs.cpSync(base,dest,{recursive:true,filter:p=>!path.relative(base,p).split(path.sep).includes('node_modules')});
const files=['src/pages/BroadcastPage.jsx','src/pages/broadcast.css','src/lib/broadcast.js','src/lib/broadcastMedia.js','src/lib/collaborationRealtime.js','src/hooks/useBroadcast.js','src/hooks/useCollaborationInvitations.js','src/components/collaboration/InvitationCenter.jsx','src/components/collaboration/CollaborationInvitations.jsx','src/components/broadcast/BroadcastStage.jsx','src/components/broadcast/BroadcastChat.jsx','src/components/broadcast/BroadcastAudience.jsx'];
for(const f of files){fs.mkdirSync(path.dirname(dest+'/'+f),{recursive:true});fs.copyFileSync(f,dest+'/'+f);}
fs.symlinkSync(path.resolve('node_modules'),dest+'/node_modules','junction');fs.writeFileSync(root+'/scope.json',JSON.stringify({base,files,note:'Local Phase B in progress; no deployment'},null,2));

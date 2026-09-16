import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Local candidate only. This script never commits, publishes or applies SQL.
const baseline='.vercel/friend-sharing-release/source';
const destination='.vercel/phase-a-release/source';
const files=[
 'src/components/ChatGiftModal.jsx','src/components/CoinPacksSection.jsx',
 'src/components/PostGiftPanel.jsx','src/components/room/GiftPanel.jsx',
 'src/components/room/LudoGame.jsx','src/components/room/RaceGame.jsx',
 'src/components/room/SpinGame.jsx','src/components/room/TriviaGame.jsx',
 'src/contexts/CoinsContext.jsx','src/lib/communityGlobalMessage.js',
 'src/lib/giftRequest.js','src/lib/liveRoomGiftService.js',
 'src/lib/roomLockRequest.js','src/lib/sendGiftSecure.js','src/lib/subscription.js',
 'src/pages/LiveRoomPage.jsx','src/pages/PlansPage.jsx',
 'src/pages/recharge/RechargeAgentPage.jsx','src/pages/UserProfilePage.jsx',
];
if(fs.existsSync(destination))throw new Error('Candidate already exists; inspect it before rebuilding a source snapshot.');
fs.cpSync(baseline,destination,{recursive:true,filter:p=>!path.relative(baseline,p).split(path.sep).includes('node_modules')});
for(const file of files){fs.mkdirSync(path.dirname(path.join(destination,file)),{recursive:true});fs.copyFileSync(file,path.join(destination,file));}
fs.symlinkSync(path.resolve('node_modules'),path.join(destination,'node_modules'),'junction');
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
fs.writeFileSync('.vercel/phase-a-release/scope.json',JSON.stringify({
 status:'local-candidate-not-deployed',baseline,files:files.map(file=>({file,baselineSha256:fs.existsSync(path.join(baseline,file))?digest(path.join(baseline,file)):null,sha256:digest(path.join(destination,file))})),
 excluded:'Unrelated Home, Visual CMS and collaboration changes are not overlaid. No backend/Edge deployment.'
},null,2)+'\n');
console.log(`Prepared local candidate with ${files.length} explicit Phase A source files. No deployment.`);

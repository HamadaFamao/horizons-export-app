import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import crypto from 'node:crypto';
const baseline=path.resolve('.vercel/competition-release/store-catalog-source'),target=path.resolve('.vercel/competition-release/cosmetic-release-source');
const proof=JSON.parse(fs.readFileSync('docs/competitions/evidence/cosmetic-release-2026-10-15/production-readonly-preflight.json'));
assert.equal(proof.deployment,'dpl_6cVqeWoYpkwZhBifff6SdwFS2qyN');assert(proof.scripts.includes('/assets/index-c0bd53ac.js'));
if(!fs.existsSync(target)){
 fs.mkdirSync(target);for(const name of ['src','plugins'])fs.cpSync(path.join(baseline,name),path.join(target,name),{recursive:true});
 for(const name of ['public','node_modules'])fs.symlinkSync(path.join(baseline,name),path.join(target,name),'junction');
 for(const name of ['build.mjs','index.html','package.json','postcss.config.js','tailwind.config.js','vite.config.js'])fs.copyFileSync(path.join(baseline,name),path.join(target,name));
}
assert(!fs.existsSync(path.join(target,'src/features/inventory')),'Review existing release candidate before rerun');
const exclusions=['src/pages/ChatPage.jsx','src/pages/ProfilePage.jsx','src/pages/UserProfilePage.jsx','src/components/room/ApprovedRoomBoundary.jsx'];
const patch=execFileSync('git',['diff','--binary','8091943^','--','src',...exclusions.map(p=>':(exclude)'+p)]);
const patchPath=path.resolve('tests/competitions/.runtime/cosmetic-release-rebased.patch');fs.writeFileSync(patchPath,patch);
for(const check of [true,false])execFileSync('git',['apply',...(check?['--check']:[]),'--unsafe-paths','--ignore-space-change','--ignore-whitespace','--directory='+target,patchPath]);
fs.copyFileSync('src/features/inventory/hostedRealtime.js',path.join(target,'src/features/inventory/hostedRealtime.js'));
const replace=(s,old,value)=>{assert.equal(s.split(old).length,2,'Source drift: '+old);return s.replace(old,value)};
for(const page of ['ProfilePage','UserProfilePage','ChatPage']){
 const file='src/pages/'+page+'.jsx',current=fs.readFileSync(file,'utf8');let s=fs.readFileSync(path.join(target,file),'utf8');
 const imports=current.split(/\r?\n/).slice(0,2).join('\n');s=imports+'\n'+s;
 const hooks=current.match(/  const appearanceMap=.*\r?\n(?:  const cosmeticAppearance=.*\r?\n)?/)[0];
 if(page==='ChatPage'){
  s=replace(s,'  const handleSendMessage = async () => {',hooks+'  const handleSendMessage = async () => {');
  s=replace(s,'setEmojiBurst }) => {','setEmojiBurst, cosmeticAppearance }) => {');
  s=replace(s,'<div className={\u0060max-w-[80%] px-4 py-2 rounded-2xl relative shadow-sm','<div {...bubbleStyle(cosmeticAppearance)} className={\u0060max-w-[80%] px-4 py-2 rounded-2xl relative shadow-sm');
  s=replace(s,'{attachment ? <><SharedContentCard','<CosmeticBadge appearance={cosmeticAppearance}/>{attachment ? <><SharedContentCard');
  s=replace(s,'<div className={\u0060flex items-center justify-between mt-1 gap-2','<div className={\u0060cosmetic-message-meta flex items-center justify-between mt-1 gap-2');
  const avatar='<UserAvatar user={otherUser} size="md" className={isVip ? \'ring-2 ring-yellow-400\' : \'\'} />';
  s=replace(s,avatar,'<CosmeticAvatar compact appearance={appearanceMap[recipientId]}>'+avatar+'</CosmeticAvatar>');
  s=replace(s,'{otherUser.name}\r\n','{otherUser.name}<CosmeticBadge appearance={appearanceMap[recipientId]}/>\r\n');
  s=replace(s,'message={message} currentUser={currentUser} userRole={userRole}','cosmeticAppearance={appearanceMap[message.sender_id]} message={message} currentUser={currentUser} userRole={userRole}');
 }else{
  const marker=page==='ProfilePage'?'  const [galleryPhotos, setGalleryPhotos] = useState([]);':"  const [activeTab, setActiveTab] = useState('posts');";
  s=replace(s,marker,page==='ProfilePage'?hooks+marker:marker+'\n'+hooks);
  s=replace(s,'<PublicProfilePhoto ','<CosmeticAvatar appearance={cosmeticAppearance}><PublicProfilePhoto ');
  s=replace(s,'</PublicProfilePhoto>','</PublicProfilePhoto></CosmeticAvatar>');
  const badge=page==='ProfilePage'?'{!staffPresentation && <LevelBadge':'{/* Badges Row */}';s=replace(s,badge,'<CosmeticBadge appearance={cosmeticAppearance}/>'+badge);
 }
 fs.writeFileSync(path.join(target,file),s);
}
let build=fs.readFileSync(path.join(target,'build.mjs'),'utf8');build=replace(build,"NODE_ENV:'production'","NODE_ENV:'production',VITE_COSMETIC_REALTIME_ENABLED:'true'");fs.writeFileSync(path.join(target,'build.mjs'),build);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),changes=[];
function walk(dir){for(const d of fs.readdirSync(path.join(target,dir),{withFileTypes:true})){const file=dir+'/'+d.name;if(d.isDirectory())walk(file);else{const content=fs.readFileSync(path.join(target,file)),prior=path.join(baseline,file);if(!fs.existsSync(prior)||hash(fs.readFileSync(prior))!==hash(content))changes.push({path:file,sha256:hash(content)});}}}walk('src');
fs.writeFileSync('docs/competitions/evidence/cosmetic-release-2026-10-15/frontend-rebase.json',JSON.stringify({expectedDeployment:proof.deployment,source:target,changes,preserved:['PublicProfilePhoto','PersistentProfileCover','PremiumIdText','Staff presentation','Gift message presentation'],excludedLocalOnly:['ApprovedRoomBoundary'],deployed:false},null,2));
console.log('Prepared '+changes.length+' scoped files on the verified production baseline');

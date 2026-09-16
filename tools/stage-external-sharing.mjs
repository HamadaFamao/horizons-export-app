// Reproducible Build Output API packaging; use only an approved isolated source.
import fs from 'node:fs';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {anonymousConfig} from '../server/socialPreview.mjs';
const [sourceArg,buildArg,siteArg]=process.argv.slice(2);
if(!sourceArg||!buildArg||!siteArg)throw Error('Usage: node tools/stage-external-sharing.mjs source build site');
const source=path.resolve(sourceArg),build=path.resolve(buildArg),site=path.resolve(siteArg);
if(fs.existsSync(path.join(site,'.vercel/output')))throw Error('Use a fresh staging directory');
const env={...parseEnv(fs.readFileSync(path.join(source,'.env'),'utf8')),...process.env};
const config=anonymousConfig(env);
const output=path.join(site,'.vercel/output'),func=path.join(output,'functions/api/social-preview.func');
fs.mkdirSync(func,{recursive:true});
fs.cpSync(build,path.join(output,'static'),{recursive:true});
for(const file of ['api/social-preview.mjs','server/socialPreview.mjs']){
 fs.mkdirSync(path.dirname(path.join(func,file)),{recursive:true});fs.copyFileSync(path.join(source,file),path.join(func,file));
}
fs.mkdirSync(path.join(func,'dist'),{recursive:true});fs.copyFileSync(path.join(build,'index.html'),path.join(func,'dist/index.html'));
fs.writeFileSync(path.join(func,'.vc-config.json'),JSON.stringify({runtime:'nodejs22.x',handler:'api/social-preview.mjs',launcherType:'Nodejs',maxDuration:10,environment:{VITE_SUPABASE_URL:config.url,VITE_SUPABASE_ANON_KEY:config.key}},null,2));
fs.writeFileSync(path.join(output,'config.json'),JSON.stringify({version:3,routes:JSON.parse(fs.readFileSync(path.join(source,'vercel.json'),'utf8')).routes},null,2));
fs.copyFileSync('.vercel/project.json',path.join(site,'.vercel/project.json'));
console.log('Staged static frontend + anonymous social-preview function; no privileged keys packaged.');

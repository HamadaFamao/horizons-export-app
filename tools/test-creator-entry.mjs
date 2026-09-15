import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {mkdir,readFile,stat,unlink} from 'node:fs/promises';
import {creatorStudios} from '../src/lib/creatorStudios.js';

await mkdir('.vercel',{recursive:true});
const output=path.resolve('.vercel/creator-entry-test.mjs');
await build({stdin:{contents:"export {default as Creator} from './src/pages/CreatorStudioPage.jsx';export {default as Quick} from './src/pages/NewPostPage.jsx';export {default as Showcase} from './src/components/home/ExploreFamoShowcase.jsx';",resolveDir:process.cwd(),loader:'jsx'},outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'presentation',setup(b){
  const mocks={
    '@/hooks/useDisplayLocation':"export default key=>{const s=globalThis.creatorStudioFixtures.find(s=>key==='creator.hero.'+s.id);return {items:s?[{id:s.id,image_url:'/creator-photos/'+s.id+'.webp',title:s.headline,title_ar:s.arabicHeadline,description:s.hint,description_ar:s.arabicHint,cta:'Start',destination:''}]:[],loading:false};};",
    '@/lib/collaboration':"export const collaboration=async()=>({sessions:[]});export const collaborationMessage=()=>'';",
    'react-i18next':"export const useTranslation=()=>({i18n:{language:globalThis.creatorLanguage||'en'}});",
    'react-helmet':'export const Helmet=()=>null;',
    '@/contexts/AuthContext':'export const useAuth=()=>({user:globalThis.creatorUser,loading:false});',
    '@/components/PostUploader':"import React from 'react';export default function Uploader({initialType}){return React.createElement('form',{'aria-label':'Create a post','data-initial-type':initialType});}",
  };
  b.onResolve({filter:/.*/},a=>a.path in mocks?{path:a.path,namespace:'mock'}:undefined);
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));
  b.onResolve({filter:/^@\//},a=>({path:path.resolve('src',a.path.slice(2)+(path.extname(a.path)?'':a.path.includes('/lib/')?'.js':'.jsx'))}));
}}]});
const pages=await import(pathToFileURL(output));await unlink(output);
globalThis.creatorStudioFixtures=creatorStudios;
globalThis.creatorUser={id:'fixture'};
const render=(Page,url,props={})=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(Page,props)));
test('Home exposes an active Creator link and quick publishing is separate',()=>{
  const home=render(pages.Showcase,'/',{live:true});
  assert.ok(home.includes('href="/creator"'));assert.ok(home.includes('Your ideas, in every format. Create &amp; share.'));
  const quick=render(pages.Quick,'/new-post');assert.ok(quick.includes('data-initial-type="text"'));assert.ok(!quick.includes('Creative Worlds'));
});
test('all ten studio deep links open a workspace immediately without a wizard',()=>{
  for(const s of creatorStudios){const html=render(pages.Creator,`/creator?studio=${s.id}`);assert.ok(html.includes(`aria-label="${s.en}"`));assert.ok(html.includes(`data-initial-type="${s.type}"`));assert.ok(html.includes(`/creator-photos/${s.id}.webp`));assert.ok(html.includes('aria-current="page"'));}
});
test('unknown studio links fall back to a functional Story workspace',()=>{assert.ok(render(pages.Creator,'/creator?studio=unknown').includes('data-initial-type="text"'));});
test('guest can explore but cannot see a publishing form',()=>{
  globalThis.creatorUser=null;
  for(const Page of [pages.Creator,pages.Quick]){const html=render(Page,'/creator');assert.ok(html.includes('href="/auth"'));assert.ok(!html.includes('<form'));}
  globalThis.creatorUser={id:'fixture'};
});
test('Arabic entry remains navigable and has a separate inspiration destination',()=>{
  globalThis.creatorLanguage='ar';const html=render(pages.Creator,'/creator?studio=travel');assert.ok(html.includes('dir="rtl"'));assert.ok(html.includes('استوديو السفر'));assert.ok(html.includes('href="/create"'));globalThis.creatorLanguage='en';
});
test('studio photos are local WebP assets and each stays below 140 KB',async()=>{
  for(const s of creatorStudios){const file=`public/creator-photos/${s.id}.webp`;assert.ok((await stat(file)).size<140000);const bytes=await readFile(file);assert.equal(bytes.toString('ascii',8,12),'WEBP');}
});

test('each hero targets its own workspace without claiming unavailable voice or live tools',()=>{
  for(const s of creatorStudios){
    const html=render(pages.Creator,`/creator?studio=${s.id}`);
    assert.ok(html.includes(`aria-controls="workspace-${s.id}"`));
    assert.ok(html.includes(`id="workspace-${s.id}"`));
    assert.ok(html.includes('Suggested:'));
  }
  assert.ok(render(pages.Creator,'/creator?studio=podcast').includes('Voice · Coming Soon'));
  assert.ok(render(pages.Creator,'/creator?studio=live').includes('Live broadcasting is not available here yet.'));
});

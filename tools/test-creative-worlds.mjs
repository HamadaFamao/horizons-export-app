import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { build } from 'esbuild';
import { mkdir, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { creativeWorlds, creativeWorldById } from '../src/lib/creativeWorlds.js';
import {storyIdeas, storyFormats, storyJourney, storyPath} from '../src/lib/storyWorld.js';

await mkdir('.vercel',{recursive:true});
const output=path.resolve('.vercel/creative-worlds-test-bundle.mjs');
await build({entryPoints:['src/pages/CreativeWorldsPage.jsx'],outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'presentation-only',setup(b){
 b.onResolve({filter:/^react-i18next$/},()=>({path:'language',namespace:'fixture'}));
 b.onResolve({filter:/^react-helmet$/},()=>({path:'head',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='language'?"export const useTranslation=()=>({i18n:{language:'en'}})":"export const Helmet=()=>null",loader:'js'}));
 b.onResolve({filter:/^@\//},a=>({path:path.resolve('src',a.path.slice(2)+(path.extname(a.path)?'':a.path.includes('/lib/')?'.js':'.jsx'))}));
}}]});
const {default:Page}=await import(pathToFileURL(output));
await unlink(output);
const render=entry=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[entry]},React.createElement(Page)));

test('ten distinct worlds have bilingual identities and only known identifiers resolve',()=>{
 assert.equal(creativeWorlds.length,10);assert.equal(new Set(creativeWorlds.map(w=>w.id)).size,10);
 for(const world of creativeWorlds){assert.ok(world.title&&world.ar&&world.mood&&world.arMood);assert.equal(creativeWorldById(world.id),world);}
 assert.equal(creativeWorldById('unknown'),null);assert.equal(creativeWorldById(null),null);
});
test('entrance renders all illustrated gateways without creation or publishing forms',()=>{
 const html=render('/create');
 for(const world of creativeWorlds) assert.ok(html.includes('/create?world='+world.id));
 assert.equal((html.match(/class="creative-world-art"/g)||[]).length,10);
 assert.ok(!/<(?:input|textarea|form|iframe)\b/.test(html));
 assert.ok(html.includes('Back to Famo'));
});
test('unknown deep links keep a usable entrance rather than inventing a world',()=>{
 const html=render('/create?world=unknown');
 assert.ok(html.includes('Every spark.'));assert.ok(!html.includes('role="dialog"'));
});
test('Story World starts with imagination and no creation tools',()=>{
 const html=render('/create?world=story');
 assert.ok(html.includes('What would you like to share today?'));
 for(const idea of storyIdeas) assert.ok(html.includes(idea.en));
 assert.ok(!/<(?:input|textarea|form|iframe)\b/.test(html));
});
test('all 28 idea and format journeys reach the matching visual space',()=>{
 for(const idea of storyIdeas) for(const format of storyFormats){
  const url=storyPath('space',idea,format);
  const state=storyJourney(new URLSearchParams(url.split('?')[1]));
  assert.equal(state.step,'space');assert.equal(state.idea,idea);assert.equal(state.format,format);
  const html=render(url);assert.ok(html.includes('Nothing is created or saved yet.'));assert.ok(html.includes(format.en));
  assert.ok(!/<(?:input|textarea|form|iframe)\b/.test(html));
 }
});
test('incomplete or unrecognised story choices cannot skip the first step',()=>{
 for(const query of ['step=space','step=space&idea=memory&format=unknown','step=way&idea=unknown']) assert.equal(storyJourney(new URLSearchParams(query)).step,'idea');
 const html=render(storyPath('way',storyIdeas[0]));
 for(const format of storyFormats) assert.ok(html.includes(format.en));
});

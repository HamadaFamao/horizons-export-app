import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {build} from 'esbuild';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const out=path.resolve('.vercel/team-arena-d1-tests/view.cjs');fs.mkdirSync(path.dirname(out),{recursive:true});
await build({entryPoints:['src/components/broadcast/TeamArenaPreparation.jsx'],bundle:true,platform:'node',format:'cjs',outfile:out,external:['react'],loader:{'.css':'empty'},alias:{'@':path.resolve('src')},plugins:[{name:'local-only-services-denied',setup(b){b.onResolve({filter:/lib\/livePk$/},()=>({path:'livePk',namespace:'inert-test'}));b.onLoad({filter:/.*/,namespace:'inert-test'},()=>({contents:'export function livePk(){throw Error("no services in presentation test")}',loader:'js'}));}}]});
const {ArenaPreparationView}=require(out);
const model={durationSeconds:180,hosts:['A1','A2','B1','B2'].map((slot,i)=>({actorId:String(i),slot,side:i<2?'A':'B',name:i===0?'<script>bad</script>':'Actual Host '+i,level:4,avatarUrl:null}))};
test('server-rendered real roster view is escaped and contains no media/actions',()=>{
 const html=renderToStaticMarkup(React.createElement(ArenaPreparationView,{model,onClose:()=>{}}));
 assert.equal((html.match(/<article /g)||[]).length,4);assert.equal((html.match(/class="team-arena-preparation-side"/g)||[]).length,2);assert.doesNotMatch(html,/<(?:video|audio|script|canvas|input)\b/);assert.equal((html.match(/<button /g)||[]).length,2);assert.match(html,/Not started/);assert.doesNotMatch(html,/02:34|MOCK|Send Gift|Rematch|12400/);assert.match(html,/&lt;script&gt;bad&lt;\/script&gt;/);
});
test('unknown authority renders no retained roster; grid owns divider and styles stay scoped',()=>{
 const html=renderToStaticMarkup(React.createElement(ArenaPreparationView,{model:null,onClose:()=>{},status:'Access unavailable'}));assert.doesNotMatch(html,/<(?:article|img)\b/);assert.match(html,/Access unavailable/);
 const css=fs.readFileSync('src/components/broadcast/team-arena-preparation.css','utf8');assert.match(css,/grid-template-columns:minmax\(0,1fr\) 24px minmax\(0,1fr\)/);assert.match(css,/\.team-arena-preparation-divider\{grid-column:2;grid-row:1/);assert.match(css,/max-width:350px/);assert.match(css,/min-width:700px/);assert.doesNotMatch(css,/:root|100vh\s*\*|@keyframes/);
});

test('D2 shows reservation-only controls while media, Battle and Gifts remain absent',()=>{
 const prepared=renderToStaticMarkup(React.createElement(ArenaPreparationView,{model,onClose:()=>{},preparation:{prepared:true,canCancel:true},onCancel:()=>{}}));
 assert.match(prepared,/Ownership plan prepared/);assert.match(prepared,/Cancel ownership preparation/);assert.doesNotMatch(prepared,/Prepare ownership plan|<video|<audio|Send Gift|Start Battle/);
 const available=renderToStaticMarkup(React.createElement(ArenaPreparationView,{model,onClose:()=>{},preparation:{canPrepare:true},onPrepare:()=>{}}));assert.match(available,/Prepare ownership plan/);assert.doesNotMatch(available,/Cancel ownership preparation/);
});

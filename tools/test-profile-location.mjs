import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {profileLocations,normalizeCountry} from '../src/lib/profileLocation.js';

test('both profile presentations use the existing saved location fields',()=>{
 assert.deepEqual(profileLocations({living_in_code:'EG',from_code:'EG',country:'EG',country_code:null}),{living:'EG',origin:'',location:''});
 assert.deepEqual(profileLocations({living_in_code:'NO',from_code:'EG',location:'Oslo'}),{living:'NO',origin:'EG',location:'Oslo'});
 assert.equal(profileLocations({country:'EG'}).living,'EG');assert.equal(profileLocations({living_in:'Egypt'}).living,'Egypt');
 assert.equal(profileLocations({from_country:'EG'}).origin,'EG');assert.equal(profileLocations({country_code:'NO'}).living,'NO');
 assert.deepEqual(profileLocations({}),{living:'',origin:'',location:''});
});
test('legacy flags, case and whitespace normalize without changing stored data',()=>{
 assert.equal(normalizeCountry(' eg '),'EG');assert.equal(normalizeCountry('https://flagcdn.com/w40/eg.png'),'EG');
 assert.equal(normalizeCountry(null),'');assert.equal(normalizeCountry('Egypt'),'Egypt');
});
const react=`export const useState=x=>{const i=globalThis.cursor++;if(!(i in globalThis.slots))globalThis.slots[i]=x;return[globalThis.slots[i],v=>globalThis.slots[i]=v]};export const useEffect=fn=>{globalThis.cleanup?.();globalThis.cleanup=fn();};export default {createElement:(type,props,...children)=>({type,props:props||{},children})};`;
const {outputFiles}=await build({entryPoints:['src/components/CountryDisplay.jsx'],bundle:true,write:false,format:'esm',alias:{'@':'./src'},plugins:[{name:'mock',setup(b){b.onResolve({filter:/^(react|@\/lib\/countries)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='react'?react:'export const getAllCountries=()=>globalThis.lookup();'}));}}]});
const {default:Country}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const render=code=>{globalThis.cursor=0;return Country({code,prefix:'Lives in'});};
const nodes=t=>!t||typeof t!=='object'?[]:[t,...(t.children||[]).flat(Infinity).flatMap(nodes)];
const label=t=>nodes(t).filter(n=>n.type==='span').flatMap(n=>n.children).filter(x=>typeof x==='string').join('');
const reset=()=>{globalThis.cleanup?.();globalThis.slots=[];};
test('flag and country code remain visible when country lookup rejects',async()=>{
 reset();globalThis.lookup=()=>Promise.reject(new Error('offline'));
 let t=render('EG');assert.equal(nodes(t).find(n=>n.type==='img').props.src,'https://flagcdn.com/w40/eg.png');
 await new Promise(resolve=>setImmediate(resolve));t=render('EG');assert.match(label(t),/EG/);
 nodes(t).find(n=>n.type==='img').props.onError();t=render('EG');assert.match(label(t),/EG/);assert.equal(nodes(t).some(n=>n.type==='img'),false);
});
test('successful lookup displays country name and does not show a previous account country',async()=>{
 reset();globalThis.lookup=()=>Promise.resolve([{code:'EG',name:'Egypt'}]);render('EG');await new Promise(resolve=>setImmediate(resolve));
 assert.match(label(render('EG')),/Egypt/);assert.doesNotMatch(label(render('NO')),/Egypt/);assert.match(label(render('NO')),/NO/);
});
test('late response from a previous account cannot replace the new country',async()=>{
 reset();const resolve=[];globalThis.lookup=()=>new Promise(r=>resolve.push(r));render('EG');render('NO');
 resolve[1]([{code:'NO',name:'Norway'}]);await new Promise(r=>setImmediate(r));resolve[0]([{code:'EG',name:'Egypt'}]);await new Promise(r=>setImmediate(r));
 assert.match(label(render('NO')),/Norway/);
});

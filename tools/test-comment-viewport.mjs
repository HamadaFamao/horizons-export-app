import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const {outputFiles} = await build({entryPoints:['src/hooks/useCommentViewport.js'],bundle:true,write:false,format:'esm',plugins:[{name:'react-hook-harness',setup(b){b.onResolve({filter:/^react$/},()=>({path:'react',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const useState = initial => [initial, value => globalThis.layout = value]; export const useEffect = fn => {globalThis.cleanup = fn();};'}));}}]});
const {default:useViewport} = await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
test('composer tracks visible keyboard viewport and restores feed after dismissal',()=>{
  const viewport = Object.assign(new EventTarget(),{height:844,offsetTop:0,scale:1});
  globalThis.window=Object.assign(new EventTarget(),{visualViewport:viewport,innerHeight:844,innerWidth:390,scrollX:0,scrollY:720,location:{href:'http://fixture/wall'},scrollTo:position=>{window.scrollY=position.top;}});
  let focused=false;
  globalThis.document=Object.assign(new EventTarget(),{activeElement:{matches:()=>focused}});
  globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.cancelAnimationFrame=()=>{};
  useViewport(true,{current:{getBoundingClientRect:()=>({left:0,width:390,height:750})}});
  assert.equal(layout.typing,false);
  focused=true;viewport.height=430;viewport.offsetTop=12;viewport.dispatchEvent(new Event('resize'));
  assert.equal(layout.typing,true);
  assert.equal(layout.sheetStyle.top+layout.sheetStyle.height,442,'composer bottom equals visible viewport bottom');
  assert.ok(layout.sheetStyle.top>12,'media remains above sheet');
  assert.equal(layout.mediaStyle.minHeight,750,'feed layout does not collapse');
  window.scrollY=800;focused=false;viewport.height=844;viewport.dispatchEvent(new Event('resize'));
  assert.equal(layout.typing,false);assert.equal(window.scrollY,720);
  cleanup();
});
test('pinch zoom is not treated as a software keyboard',()=>{
  window.visualViewport.height=400;window.visualViewport.scale=2;document.activeElement.matches=()=>true;
  useViewport(true,{current:null});assert.equal(layout.typing,false);cleanup();
});

test('blur retains keyboard layout until the visible viewport actually expands',()=>{
 window.visualViewport.scale=1;window.visualViewport.height=844;window.innerHeight=844;document.activeElement.matches=()=>true;
 useViewport(true,{current:null});window.visualViewport.height=400;window.innerHeight=400;window.visualViewport.dispatchEvent(new Event('resize'));
 document.activeElement.matches=()=>false;document.dispatchEvent(new Event('focusout'));
 assert.equal(layout.typing,true);assert.equal(layout.sheetStyle.top+layout.sheetStyle.height,window.visualViewport.offsetTop+400);
 window.visualViewport.height=844;window.innerHeight=844;window.visualViewport.dispatchEvent(new Event('resize'));assert.equal(layout.typing,false);cleanup();
});
test('overlay keyboard uses its top edge without subtracting height twice',()=>{
 const keyboard=Object.assign(new EventTarget(),{boundingRect:{height:444,top:400}});
 Object.defineProperty(navigator,'virtualKeyboard',{value:keyboard,configurable:true});
 window.innerHeight=400;window.visualViewport.height=400;window.visualViewport.offsetTop=0;document.activeElement.matches=()=>true;
 useViewport(true,{current:null});assert.equal(layout.typing,true);assert.equal(layout.sheetStyle.top+layout.sheetStyle.height,400);cleanup();delete navigator.virtualKeyboard;
});

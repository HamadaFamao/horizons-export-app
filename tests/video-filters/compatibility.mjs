import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyVideoFilterRuntime,getVideoFilterEligibility,hasNativeVideoFilterCapabilities,FILTER_UNAVAILABLE_MESSAGE} from '../../src/lib/liveVideoFilterEligibility.js';
import {createVideoFilterBinding} from '../../src/lib/liveVideoFilterBinding.js';
import {createLiveVideoFilter,videoFilterResources} from '../../src/lib/liveVideoFilter.js';
const evidence={browser:'Chrome',major:153,platform:'Android',osMajor:10,model:''};
const capabilities=()=>({isSecureContext:true,MediaStreamTrackProcessor:class{},WebGLRenderingContext:class{},HTMLCanvasElement:class{captureStream(){}},CanvasCaptureMediaStreamTrack:class{requestFrame(){}}});
const runtime=(hints={platformVersion:'10.0.0',model:'',fullVersionList:[{brand:'Google Chrome',version:'153.0.8010.53'}]})=>({...capabilities(),navigator:{userAgent:'Mozilla/5.0 (Linux; Android 10; K) Chrome/153.0.0.0 Mobile Safari/537.36',userAgentData:{platform:'Android',getHighEntropyValues:async()=>hints}}});
test('Android10 Chrome153 is unverified by registry regardless of model, not known unsupported',()=>{
 for(const model of ['', 'SM-N975F','SM-OTHER','other-model'])assert.deepEqual(classifyVideoFilterRuntime({...evidence,model}),{status:'unverified',rule:null});
});
test('Farah combination with ALL required APIs still fails the positive registry',async()=>{
 const r=runtime();assert.equal(hasNativeVideoFilterCapabilities(r),true);
 assert.deepEqual(await getVideoFilterEligibility(r),{status:'unverified',rule:null,eligible:false,capable:true});
});
test('WebGL alone is insufficient even on a verified registry runtime',async()=>{
 const r=runtime({platformVersion:'12.0.0',model:'SM-N975F',fullVersionList:[{brand:'Google Chrome',version:'153.0.8010.53'}]});delete r.MediaStreamTrackProcessor;
 const result=await getVideoFilterEligibility(r);assert.equal(result.status,'eligible');assert.equal(result.capable,false);assert.equal(result.eligible,false);
});
for(const missing of ['isSecureContext','MediaStreamTrackProcessor','WebGLRenderingContext','HTMLCanvasElement','CanvasCaptureMediaStreamTrack'])test('native prerequisites remain independently required: '+missing,()=>{const r=capabilities();delete r[missing];assert.equal(hasNativeVideoFilterCapabilities(r),false);});
test('reduced Android10 UA can represent verified Android12; hints determine actual OS',async()=>{
 const result=await getVideoFilterEligibility(runtime({platformVersion:'12.0.0',model:'SM-N975F',fullVersionList:[{brand:'Google Chrome',version:'153.0.8010.53'}]}));assert.equal(result.eligible,true);
});
test('missing/rejected hints leave Android10 unverified without assuming incompatibility',async()=>{
 const r=runtime();r.navigator.userAgentData.getHighEntropyValues=async()=>{throw Error('not available');};r.navigator.userAgentData.brands=[{brand:'Google Chrome',version:'153'}];
 const result=await getVideoFilterEligibility(r);assert.equal(result.status,'unverified');assert.equal(result.capable,true);assert.equal(result.eligible,false);
});
test('S7 explicit failure rule wins even with every API present',async()=>{
 const r={...capabilities(),navigator:{userAgent:'Mozilla/5.0 (Linux; Android 8.0.0; SM-G935F) Chrome/101.0.0.0 Mobile Safari/537.36'}};
 assert.deepEqual(await getVideoFilterEligibility(r),{status:'unsupported',rule:'android8-chrome101-readback',eligible:false,capable:true});
});
test('registry rejection restores Original and allocates no processing or publication',async()=>{
 const r=runtime(),updates=[];const binding=createVideoFilterBinding({getEligibility:()=>getVideoFilterEligibility(r),createProcessor:()=>assert.fail('registry must stop before allocation'),onChange:p=>updates.push(p)});
 assert.equal(await binding.apply({setProcessor(){assert.fail('no SDK attachment');}},{id:'warm',intensity:40}),false);
 assert.deepEqual(updates.at(-1),{videoFilter:{id:'original',intensity:0},videoFilterError:FILTER_UNAVAILABLE_MESSAGE});await binding.stop();
 const processor=createLiveVideoFilter({id:'warm',intensity:40},{runtime:r,document:{createElement(){assert.fail('no GPU/native allocation');}}});
 await assert.rejects(processor.init({track:{}}),/filter_runtime_unsupported/);await processor.destroy();assert.ok(Object.values(videoFilterResources()).every(n=>n===0));
});

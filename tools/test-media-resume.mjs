import test from 'node:test';
import assert from 'node:assert/strict';
import {readPlayback, savePlayback, restorePlayback, playbackState} from '../src/lib/mediaResume.js';
let stored = '{}';
globalThis.sessionStorage = {getItem:()=>stored,setItem:(_key,value)=>{stored=value;}};
test('paused playback survives a fresh module instance in the same browsing session', async()=>{
  const node={currentTime:42,paused:true,muted:false,volume:.4,playbackRate:1.25};
  savePlayback('/clip',playbackState(node));
  const fresh=await import('../src/lib/mediaResume.js?fresh');
  const saved=fresh.readPlayback('/clip');
  const target={duration:120};restorePlayback(target,saved);
  assert.equal(target.currentTime,42);assert.equal(saved.paused,true);assert.equal(target.volume,.4);assert.equal(target.playbackRate,1.25);
});
test('completed videos restart, and seeking backwards replaces an older position',()=>{
  savePlayback('/clip',{time:90});savePlayback('/clip',{time:10});
  assert.equal(readPlayback('/clip').time,10);
  const node={duration:10};restorePlayback(node,readPlayback('/clip'));assert.equal(node.currentTime,0);
});
test('unavailable or corrupt storage does not prevent playback',()=>{
  stored='invalid JSON';assert.doesNotThrow(()=>readPlayback('/clip'));
  sessionStorage.setItem=()=>{throw new Error('blocked')};
  assert.doesNotThrow(()=>savePlayback('/offline',{time:12}));assert.equal(readPlayback('/offline').time,12);
  sessionStorage.setItem=(_key,value)=>{stored=value;};
});
test('invalid positions are ignored and history is bounded',()=>{
  savePlayback('/invalid',{time:NaN});assert.equal(readPlayback('/invalid'),null);
  for(let i=0;i<120;i++)savePlayback('/'+i,{time:i});
  assert.equal(Object.keys(JSON.parse(stored)).length,100);
});

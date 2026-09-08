import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaDestination } from '../src/lib/mediaNavigation.js';
const items=[{type:'photo',album_id:'a'},{type:'photo',album_id:'a'},{type:'video'},{type:'photo',album_id:'b'},{type:'photo',album_id:'b'}];
test('vertical navigation skips remaining photos in current album',()=>{assert.equal(mediaDestination(items,0,1),2);assert.equal(mediaDestination(items,2,1),3);assert.equal(mediaDestination(items,3,-1),2);});
test('horizontal navigation stays in a photo album',()=>{assert.equal(mediaDestination(items,0,1,'horizontal'),1);assert.equal(mediaDestination(items,1,1,'horizontal'),1);assert.equal(mediaDestination(items,2,1,'horizontal'),2);});
test('navigation never wraps to unrelated posts',()=>{assert.equal(mediaDestination(items,0,-1),0);assert.equal(mediaDestination(items,4,1),4);assert.equal(mediaDestination([],0,1),0);});

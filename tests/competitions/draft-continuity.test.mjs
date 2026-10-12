import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDraftContinuity } from '../../src/features/competitions/draft-continuity.js';
const editor={can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:false,can_review_competition_results:false};
const identity=(token='first',userId='alice',endpoint='/local')=>({token,userId,endpoint});
const state={draft:{id:'cycle',title:'Private unsaved title',revision:3,reward_tiers:[{rewards:[{kind:'vip',days:9}]}]},original:'unchanged baseline',expectedPool:[{gift_id:2,enabled:false}],creating:true,createDate:'2030-01-13'};
function setup(){
 const store=createDraftContinuity(),owner=identity();store.transition(owner);
 const lease=store.accept(owner,'session-one',editor);lease.write(state);
 return {store,owner,lease};
}
test('same-session token rotation suspends old handles and preserves exact unsaved data after verification',()=>{
 const {store,lease}=setup(),next=identity('renewed');store.transition(next);
 assert.equal(lease.read(),null);lease.write({draft:{title:'late save'}});
 const restored=store.accept(next,'session-one',editor);
 assert.deepEqual(restored.read(),state);assert.equal(restored.read().draft.revision,3);
 const copy=restored.read();copy.draft.title='mutated copy';assert.deepEqual(restored.read(),state);
});
test('account switches, endpoint switches, logout and new same-user sessions erase recovery',()=>{
 for(const next of [identity('new','bob'),identity('new','alice','/different'),identity(null)]){
  const {store,lease}=setup();store.transition(next);lease.write(state);
  const back=identity('back');store.transition(back);
  assert.equal(store.accept(back,'session-one',editor).read(),null);
 }
 const {store}=setup(),next=identity('new');store.transition(next);
 assert.equal(store.accept(next,'different-session',editor).read(),null);
});
test('revocation and later regrant cannot resurrect an earlier draft or handle',()=>{
 for(const permissions of [{...editor,can_manage_competitions:false},{...editor,can_view_competitions:false}]){
  const {store,owner,lease}=setup();assert.equal(store.accept(owner,'session-one',permissions),null);
  lease.write(state);assert.equal(store.accept(owner,'session-one',editor).read(),null);
 }
 const {store,owner,lease}=setup();store.deny(owner);lease.write(state);
 assert.equal(store.accept(owner,'session-one',editor).read(),null);
});
test('temporary verification failure keeps data sealed until fresh verification and permits no old writes',()=>{
 const {store,owner,lease}=setup();store.suspend(owner);
 assert.equal(lease.read(),null);lease.write({draft:{title:'late'}});
 assert.deepEqual(store.accept(owner,'session-one',editor).read(),state);
});
test('late verification or rejection from a previous token cannot affect the active session',()=>{
 const {store,owner,lease}=setup(),next=identity('new');store.transition(next);
 const active=store.accept(next,'session-one',editor);
 assert.equal(store.accept(owner,'session-one',editor),null);
 store.deny(owner);store.suspend(owner);lease.discard();lease.write({draft:{title:'late'}});
 assert.deepEqual(active.read(),state);
});
test('a fresh read-only workspace can discard recovery even before permission polling catches up',()=>{
 const {store,owner,lease}=setup();lease.discard();
 assert.equal(lease.read(),null);lease.write(state);
 assert.equal(store.accept(owner,'session-one',editor).read(),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreAdminWorkspace} from '../../src/features/competitions/admin-continuity.js';
import {createDraftContinuity} from '../../src/features/competitions/draft-continuity.js';
test('refresh retains selected published cycle using fresh server state, never old edits',()=>{
 const saved={draft:{id:'selected',state:'draft',revision:1,title:'Unsaved'},original:'old',expectedPool:[],mode:'receiver',creating:true};
 const live={id:'selected',state:'active',revision:4,title:'Approved'};
 const w={competitions:[{id:'other',state:'draft'},live],gift_pool:[{gift_id:2,enabled:true,rotation_order:1}]};
 const restored=restoreAdminWorkspace(saved,w);
 assert.equal(restored.draft.id,'selected');assert.equal(restored.draft.title,'Approved');assert.equal(restored.draft.revision,4);
 assert.equal(restored.original,JSON.stringify(restored.draft));assert.equal(restored.creating,false);assert.equal(restored.mode,'receiver');
 restored.draft.title='Detached';assert.equal(live.title,'Approved');
});
test('dirty draft retains its conflict revision; missing or denied selection is discarded',()=>{
 const saved={draft:{id:'a',state:'draft',revision:1,title:'Edit'}};
 assert.equal(restoreAdminWorkspace(saved,{competitions:[{id:'a',state:'draft',revision:2}]}),saved);
 assert.equal(restoreAdminWorkspace(saved,{competitions:[]}),null);assert.equal(restoreAdminWorkspace(null,{competitions:[]}),null);
});
test('selected cycle lease cannot survive account/session changes or permission withdrawal',()=>{
 const c=createDraftContinuity(),owner={userId:'a',token:'one',endpoint:'/local'},permissions={can_view_competitions:true,can_manage_competitions:true};
 c.transition(owner);const lease=c.accept(owner,'session',permissions);lease.write({draft:{id:'selected',state:'active'}});
 const refreshed={...owner,token:'two'};c.transition(refreshed);assert.equal(lease.read(),null);
 assert.equal(c.accept(refreshed,'session',permissions).read().draft.id,'selected');
 c.deny(refreshed);assert.equal(c.accept(refreshed,'session',permissions).read(),null);
 c.accept(refreshed,'session',permissions).write({draft:{id:'a'}});const other={...refreshed,userId:'b'};c.transition(other);assert.equal(c.accept(other,'other',permissions).read(),null);
});

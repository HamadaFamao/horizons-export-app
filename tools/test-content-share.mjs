import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sharePath,shareText,internalSharePath} from '../src/lib/contentShare.js';
const id='12345678-1234-4234-8234-123456789012',origin='https://getfamo.com';
test('posts, rooms, sessions and profiles share canonical links only',()=>{
 for(const[kind,path]of [['post','/post/24'],['room','/rooms/24'],['profile','/user/24']])assert.equal(sharePath({kind,id:24}),path);
 assert.equal(sharePath({kind:'studio',id}),'/creator/session/'+id);
});
test('private content captions and media URLs are not included in a share',()=>{
 assert.equal(shareText({kind:'post',id:24,title:'Private caption',media_url:'secret'},origin),'Famo post\nhttps://getfamo.com/post/24');
});
test('malformed descriptors cannot inject another route or external URL',()=>{
 for(const content of [{kind:'admin',id:1},{kind:'room',id:'../admin'},{kind:'post',id:'1?x=secret'},{kind:'studio',id:1},{kind:'room',id:'https://evil.example'}])assert.equal(sharePath(content),null);
});
test('received supported links open within Famo, unsafe or external links stay plain text',()=>{
 assert.equal(internalSharePath(origin+'/rooms/'+id,origin),'/rooms/'+id);
 assert.equal(internalSharePath(origin+'/creator/session/'+id,origin),'/creator/session/'+id);
 for(const url of ['javascript:alert(1)','https://getfamo.com.evil.example/post/24',origin+'/admin',origin+'/post/24?token=abc','https://user:pass@getfamo.com/post/24'])assert.equal(internalSharePath(url,origin),null);
});
test('chat share handoff is bound to the selected recipient, consumed once and never auto-sends',()=>{
 const source=fs.readFileSync('src/pages/ChatPage.jsx','utf8');
 const start=source.indexOf('  useEffect(()=>{\n    const share=sharedLocation.state?.contentShare;');
 const end=source.indexOf('\n  useEffect(() => {',start+1);
 const block=source.slice(start,end);assert.ok(block.includes('share.recipient!==routeParamId'));assert.ok(block.includes('replace:true,state:rest'));assert.ok(!block.includes('.insert('));assert.ok(!block.includes('handleSendMessage'));
 assert.ok(source.indexOf('pendingContentShare.current=null',source.indexOf('const handleSendMessage'))>source.indexOf("if (error) { toast({ title: 'Error', description: 'Failed to send message'"));
});

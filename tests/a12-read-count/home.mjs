import {build} from 'esbuild';import path from 'node:path';import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'../..');
let log=[];const rows=[{id:10,post_gifts:[{count:0}]},{id:9,post_gifts:[{count:0}]}];
globalThis.__a12Client={
 rpc:async(name,args)=>{log.push([name,args]);if(name==='get_post_save_counts')return {data:[{post_id:10,save_count:4}]};assert.equal(name,'get_post_engagement_counts');return {data:[{post_id:10,like_count:8,comment_count:3},{post_id:9,like_count:6,comment_count:2}]};},
 from:table=>{const q={};for(const method of ['select','eq','in','lte','order','range'])q[method]=(...args)=>{log.push([table,method,...args]);return q;};q.then=(ok,bad)=>Promise.resolve({data:table==='posts'?rows:table==='post_likes'?[{post_id:9}]:[]}).then(ok,bad);return q;}
};
const result=await build({entryPoints:[path.join(root,'src/lib/homeApi.js')],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'synthetic-client',setup(b){b.onResolve({filter:/supabaseClient/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const supabase=globalThis.__a12Client;'}));}}]});
const {loadHomePosts}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
const data=await loadHomePosts({offset:12,limit:2,userId:'self',before:'2026-10-05',postId:10});
assert.deepEqual(data.posts.map(p=>[p.id,p.like_count,p.comment_count,p.is_liked]),[[10,8,3,false],[9,6,2,true]]);
assert.equal(data.hasMore,true);assert.equal(data.posts[0].save_count,4);
assert.ok(log.some(x=>JSON.stringify(x)===JSON.stringify(['posts','range',12,13])));
for(const [field,value] of [['is_public',true],['is_active',true],['visibility','public'],['id',10]])assert.ok(log.some(x=>JSON.stringify(x)===JSON.stringify(['posts','eq',field,value])));
assert.ok(log.some(x=>x[0]==='posts'&&x[1]==='lte'&&x[2]==='created_at'));
assert.deepEqual(log.filter(x=>x[0]==='posts'&&x[1]==='order').map(x=>x[2]),['created_at','id']);
const select=log.find(x=>x[0]==='posts'&&x[1]==='select')[2];assert.ok(!/post_shares|post_likes|post_comments/.test(select));
console.log('PASS Home actual adapter: totals/own-like, saved counts, ordering, pagination, visibility, before/postId filters, no share-row dependency');
delete globalThis.__a12Client;

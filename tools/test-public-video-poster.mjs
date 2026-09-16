import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const mocks={
 '@/lib/videoPoster':'export const generateVideoPoster=async()=>{globalThis.posterCalls++;if(globalThis.posterFailure)throw Error("Preview unavailable");return new Blob(["jpeg"],{type:"image/jpeg"})};',
 react:`export const useState=x=>{const i=globalThis.cursor++;if(!(i in globalThis.slots))globalThis.slots[i]=x;return[globalThis.slots[i],v=>globalThis.slots[i]=typeof v==='function'?v(globalThis.slots[i]):v]};export const useRef=x=>{const i=globalThis.cursor++;return globalThis.slots[i]??=( {current:x} )};export const useEffect=()=>{};export default {createElement:(type,props,...children)=>({type,props:props||{},children})};`,
 '@/lib/supabaseClient':'export const supabase=globalThis.db;',
 '@/contexts/AuthContext':'export const useAuth=()=>({user:globalThis.testUser});',
 '@/contexts/QualityGateContext':'export const useQualityGate=()=>({requireQuality:()=>true,status:{enabled:true,complete:true}});',
 '@/lib/qualityGate':'export const qualityError=(error,fallback)=>error?.message||fallback;',
 '@/components/ui/use-toast':'export const useToast=()=>({toast:()=>{}});',
 '@/lib/utils':'export const cn=(...s)=>s.join(" ");',
 'lucide-react':'export const Image="icon",Video="icon",X="icon",Loader2="icon",Upload="icon";'
};
let inserts,uploads,insertError,uploadError,created,paths;
globalThis.db={from:()=>({insert:async data=>{inserts.push(data);return {error:insertError}}}),storage:{from:()=>({upload:async(name)=>{paths.push(name);uploads++;return{error:uploadError||(globalThis.failPosterUpload&&name.includes('/posters/')?{message:'Poster upload failed'}:null)}},getPublicUrl:()=>({data:{publicUrl:'https://fixture.test/media'}})})}};
const {outputFiles}=await build({entryPoints:['src/components/PostUploader.jsx'],bundle:true,write:false,format:'esm',plugins:[{name:'mocks',setup(b){b.onResolve({filter:/.*/},a=>a.path in mocks?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));}}]});
const {default:Uploader}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const render=()=>{globalThis.cursor=0;return Uploader({onPostCreated:()=>created++});};
const nodes=t=>!t||typeof t!=='object'?[]:[t,...t.children.flat(Infinity).flatMap(nodes)];
const find=(t,p)=>nodes(t).find(p);
const reset=()=>{globalThis.slots=[];globalThis.posterCalls=0;globalThis.posterFailure=false;globalThis.failPosterUpload=false;paths=[];globalThis.testUser={id:'owner'};inserts=[];uploads=0;insertError=null;uploadError=null;created=0;};
const prepare=(type='text')=>{let t=render();find(t,n=>n.type==='button'&&n.children.flat().includes(type==='text'?'Text':type==='photo'?'Photo':'Video')).props.onClick();t=render();find(t,n=>n.props['aria-label']==='Post caption').props.onChange({target:{value:'My Famo draft'}});if(type!=='text'){globalThis.slots[1]={name:type==='photo'?'photo.jpg':'video.mp4'};}return render();};
const submit=t=>t.props.onSubmit({preventDefault(){}});
test('text post inserts once without Storage or redundant auth calls',async()=>{reset();const t=prepare();await Promise.all([submit(t),submit(t)]);assert.equal(inserts.length,1);assert.equal(uploads,0);assert.equal(inserts[0].media_url,null);assert.equal(created,1);});
for(const type of ['photo','video'])test(`${type} uploads then stores attachment URL`,async()=>{reset();await submit(prepare(type));assert.equal(uploads,type==='video'?2:1);assert.equal(globalThis.posterCalls,type==='video'?1:0);if(type==='video'){assert.ok(paths[1].startsWith('owner/posters/'));assert.equal(inserts[0].thumbnail_url,'https://fixture.test/media');}assert.equal(inserts[0].media_url,'https://fixture.test/media');assert.equal(inserts[0].type,type);});
test('failed insert keeps draft and allows retry',async()=>{reset();insertError={message:'Network interrupted'};await submit(prepare());let t=render();assert.equal(find(t,n=>n.props['aria-label']==='Post caption').props.value,'My Famo draft');assert.ok(find(t,n=>n.props.role==='alert'));assert.equal(created,0);insertError=null;await submit(t);assert.equal(created,1);});
test('failed upload never inserts a post',async()=>{reset();uploadError={message:'Upload failed'};await submit(prepare('photo'));assert.equal(inserts.length,0);assert.equal(created,0);assert.ok(find(render(),n=>n.props.role==='alert'));});
test('missing session gives actionable error without writes',async()=>{reset();globalThis.testUser=null;await submit(prepare());assert.equal(inserts.length,0);assert.ok(find(render(),n=>n.props.role==='alert'));});

test('private video does not create or upload a public poster',async()=>{reset();let t=prepare('video');find(t,n=>n.type==='button'&&n.children.flat().includes('🔒 Private')).props.onClick();t=render();await submit(t);assert.equal(globalThis.posterCalls,0);assert.equal(uploads,1);assert.equal(inserts[0].visibility,'private');assert.equal(inserts[0].thumbnail_url,undefined);});
test('poster generation failure preserves draft and prevents all uploads/inserts',async()=>{reset();globalThis.posterFailure=true;await submit(prepare('video'));assert.equal(uploads,0);assert.equal(inserts.length,0);assert.equal(created,0);assert.ok(find(render(),n=>n.props.role==='alert'));});
test('poster upload failure prevents incomplete public publication',async()=>{reset();globalThis.failPosterUpload=true;await submit(prepare('video'));assert.equal(uploads,2);assert.equal(inserts.length,0);assert.equal(created,0);assert.ok(find(render(),n=>n.props.role==='alert'));});
test('double tap on public video still inserts one post',async()=>{reset();const t=prepare('video');await Promise.all([submit(t),submit(t)]);assert.equal(inserts.length,1);assert.equal(uploads,2);assert.equal(globalThis.posterCalls,1);});

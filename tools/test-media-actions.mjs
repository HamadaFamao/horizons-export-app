import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const mocks={
 '@/hooks/useSilentPreview':'export default ()=>{};',
 '@/lib/mediaResume':fs.readFileSync('src/lib/mediaResume.js','utf8'),
 react:`export const useState=x=>{const i=globalThis.cursor++;if(!(i in globalThis.slots))globalThis.slots[i]=typeof x==='function'?x():x;return[globalThis.slots[i],v=>globalThis.slots[i]=typeof v==='function'?v(globalThis.slots[i]):v]};export const useRef=x=>{const i=globalThis.cursor++;return globalThis.slots[i]??={current:x}};export const useEffect=()=>{};export default {createElement:(type,props,...children)=>({type,props:props||{},children})};`,
 'react-dom':'export const createPortal=x=>x;',
 'react-router-dom':'export const useNavigate=()=>()=>{};',
 '@/lib/supabaseClient':'export const supabase=globalThis.db;',
 '@/components/ui/use-toast':'export const useToast=()=>({toast:()=>{}});',
 '@/lib/utils':'export const cn=(...x)=>x.join(" ");',
 '@/lib/postMedia':'export const nextViewCount=x=>x;',
 '@/hooks/useCommentViewport':'export default ()=>({typing:false});',
 '@/hooks/useSharedIdentities':'export default ()=>x=>x;',
 'date-fns':'export const formatDistanceToNow=()=>"now";',
 'lucide-react':'export const Heart="icon",MessageCircle="icon",Repeat2="icon",Bookmark="icon",Gift="icon",Eye="icon",Play="icon",Loader2="icon",X="icon",MoreVertical="icon",Share2="icon";',
 '@radix-ui/react-dialog':'export const Root="DialogRoot",Portal="DialogPortal",Overlay="DialogOverlay",Content="DialogContent",Title="DialogTitle",Close="DialogClose";'
};
const {outputFiles}=await build({entryPoints:['src/components/PostCard.jsx'],bundle:true,write:false,format:'esm',plugins:[{name:'mock',setup(b){b.onResolve({filter:/.*/},a=>a.path in mocks||a.path.startsWith('@/')||a.path.endsWith('.css')?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]||`export default ${JSON.stringify(a.path)};`}));}}]});
let calls=[],dismissed=0;
globalThis.db={rpc:async(name,args)=>{calls.push([name,args]);return{data:{liked:true,like_count:1},error:null}},from:()=>{const q={then:resolve=>Promise.resolve({data:[],error:null}).then(resolve)};for(const k of ['select','eq','is','order','limit'])q[k]=()=>q;return q;}};
globalThis.requestAnimationFrame=fn=>fn();
const {default:Card}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const nodes=t=>!t||typeof t!=='object'?[]:[t,...(t.children||[]).flat(Infinity).flatMap(nodes)];
const find=(tree,label)=>nodes(tree).find(n=>n.props['aria-label']===label);
const post={id:71,user_id:'author',type:'video',media_url:'/fixture.mp4'};
const render=(overrides={})=>{globalThis.cursor=0;return Card({post:{...post,...overrides},currentUserId:'viewer',mediaActionHost:{node:{},dismiss:()=>dismissed++}});};
const reset=()=>{globalThis.slots=[];calls=[];dismissed=0;};
test('media Like and Save call the existing RPCs for the active post',async()=>{reset();let t=render();await find(find(t,'Post actions'),'Like').props.onClick();t=render();assert.equal(find(find(t,'Post actions'),'Unlike').props['aria-pressed'],true);await find(find(t,'Post actions'),'Save').props.onClick();assert.deepEqual(calls,[['toggle_post_like',{p_post_id:71}],['toggle_post_save',{p_post_id:71}]]);assert.equal(dismissed,0);});
test('media Comment restores feed before opening existing comment sheet',()=>{reset();const t=render();find(find(t,'Post actions'),'Comment').props.onClick();assert.equal(dismissed,1);assert.ok(nodes(render()).some(n=>n.type==='DialogRoot'&&n.props.open));});
test('media Gift opens the existing panel without sending or spending',()=>{reset();find(find(render(),'Post actions'),'Gift').props.onClick();assert.equal(dismissed,1);assert.ok(nodes(render()).some(n=>n.type==='@/components/PostGiftPanel'&&n.props.postId===71));assert.equal(calls.length,0);});
test('ineligible gift states remain disabled',()=>{reset();assert.equal(find(find(render({user_id:'viewer'}),'Post actions'),'Gift').props.disabled,true);reset();assert.equal(find(find(render({type:'photo'}),'Post actions'),'Gift').props.disabled,true);});
test('media Repost opens confirmation without publishing',()=>{reset();find(find(render(),'Post actions'),'Repost').props.onClick();assert.equal(dismissed,1);assert.ok(nodes(render()).some(n=>n.type==='button'&&n.children.includes('Repost ✓')));assert.equal(calls.length,0);});


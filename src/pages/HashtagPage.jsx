import React,{useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import Layout from '@/components/Layout';
import PostCard from '@/components/PostCard';
import {useAuth} from '@/contexts/AuthContext';
import {loadHomePosts} from '@/lib/homeApi';
import {hashtagName} from '@/lib/hashtags';
export default function HashtagPage(){const {tag}=useParams(),{user}=useAuth();let name;try{name=hashtagName(tag);}catch{}return <Layout>{name?<Results key={name+':'+(user?.id||'guest')} name={name} userId={user?.id}/>:<main className="p-6"><h1>Invalid hashtag</h1><Link to="/">Back to Home</Link></main>}</Layout>;}
function Results({name,userId}){
 const [posts,setPosts]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(false),[more,setMore]=useState(true);
 const state=useRef({active:true,busy:false,offset:0,before:new Date().toISOString()});
 async function next(){const s=state.current;if(!s.active||s.busy||!more)return;s.busy=true;setLoading(true);setError(false);
 try{const result=await loadHomePosts({hashtag:name,userId,offset:s.offset,before:s.before,limit:12});if(!s.active)return;
 setPosts(old=>[...new Map([...old,...result.posts].map(p=>[String(p.id),p])).values()]);s.offset+=12;setMore(result.hasMore);
 }catch{if(s.active)setError(true);}finally{s.busy=false;if(s.active)setLoading(false);}}
 useEffect(()=>{const s=state.current;s.active=true;void next();return()=>{s.active=false;};},[]);
 return <main className="max-w-2xl mx-auto px-3 py-5 pb-24 text-foreground"><Link to="/" className="underline">Home</Link><h1 className="text-2xl font-bold my-4 break-words">#{name}</h1><p className="text-sm mb-4">Public posts you can view, newest first.</p>
 <div className="space-y-4">{posts.map(post=><PostCard key={post.id} post={post} currentUserId={userId}/>)}</div>
 {loading&&<p role="status" className="p-4">Loading posts…</p>}
 {error?<div role="alert" className="p-4">Posts could not be loaded. <button onClick={next} className="underline">Retry</button></div>:!loading&&(more?<button className="border rounded-full px-5 py-3 my-4" onClick={next}>Load more posts</button>:<p className="p-4">{posts.length?'You have reached the end.':'No visible posts for this hashtag yet.'}</p>)}
 </main>;
}

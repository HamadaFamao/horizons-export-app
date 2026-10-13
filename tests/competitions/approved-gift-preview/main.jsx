import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {supabase} from './client.js';
import {installLocalApprovedGiftActivity} from '@/lib/approvedGlobalGiftActivity';
import useRoomGiftActivity from '@/hooks/useRoomGiftActivity';
import GiftActivityBanner from '@/components/room/GiftActivityBanner';
installLocalApprovedGiftActivity({client:supabase,origin:location.origin});
window.__giftLab={setSession:s=>supabase.auth.setSession(s),session:()=>supabase.auth.getSession()};
function App(){
 const [user,setUser]=useState(null),[events,setEvents]=useState([]),[error,setError]=useState('');
 useEffect(()=>{const {data}=supabase.auth.onAuthStateChange((_e,s)=>setUser(s?.user||null));return()=>data.subscription.unsubscribe();},[]);
 useRoomGiftActivity(true,p=>setEvents(a=>[...a,p].slice(-4)),()=>setEvents([]));
 const last=events.at(-1);
 return <main><style>{`
 *{box-sizing:border-box}body{margin:0;background:#0d1120;color:#eceff9;font:15px system-ui}
 main{max-width:820px;margin:28px auto;padding:20px}h1{font-size:26px;margin:10px 0}
 .notice{color:#c9b3ff;font-size:12px;letter-spacing:1px}section{background:#171e31;border:1px solid #303953;border-radius:18px;padding:20px;margin-top:20px;overflow:hidden}
 label{display:grid;gap:4px;margin:10px 0}input,button{font:inherit;border-radius:8px;border:1px solid #586384;padding:10px;background:#202b43;color:inherit;max-width:100%}
 button{cursor:pointer}form{max-width:360px}.controls{display:flex;gap:8px;flex-wrap:wrap}.muted{color:#acb7d0}.flex{display:flex}.items-center{align-items:center}.overflow-hidden{overflow:hidden}.flex-1{flex:1}.w-full{width:100%}.w-7{width:28px}.h-7{height:28px}.text-sm{font-size:14px}li{overflow-wrap:anywhere;margin:12px 0}p{line-height:1.5}
 `}</style><div className="notice">FAMO · LOCAL SECURITY PREVIEW</div><h1>Approved Gift activity</h1>
 <p className="muted">Synthetic accounts · actual Auth and Realtime · no Production data</p>
 <section><h2>Verified session</h2>{!user?<form onSubmit={async e=>{e.preventDefault();const data=new FormData(e.currentTarget);const r=await supabase.auth.signInWithPassword({email:data.get('email'),password:data.get('password')});setError(r.error?.message||'');}}>
 <label>Email<input name="email" type="email"/></label><label>Password<input name="password" type="password"/></label><button>Sign in</button></form>:<><p aria-label="Session identity">{user.email}</p><div className="controls"><button onClick={()=>supabase.auth.refreshSession()}>Refresh token</button><button onClick={()=>supabase.auth.signOut()}>Sign out</button></div></>}{error&&<p role="alert">{error}</p>}</section>
 <section aria-label="Approved public gifts"><h2>Global ticker</h2><p className="muted">Public, unlocked sources only. Names follow current privacy. Photos remain protected.</p>
 {last?<GiftActivityBanner largeGiftBanner={{senderName:last.sender_name,receiverName:last.receiver_name,giftName:last.gift_name,giftIcon:last.gift_icon,isGlobal:last.is_global}}/>:<p role="status">Waiting for a server-approved Gift</p>}
 <ul>{events.map(p=><li key={p.event_id} data-event-id={p.event_id}>{p.sender_name} sent {p.gift_name} to {p.receiver_name}</li>)}</ul></section>
 </main>;
}
createRoot(document.getElementById('root')).render(<App/>);

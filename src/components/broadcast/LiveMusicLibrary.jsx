import React,{useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabaseClient';
import RoomMusicPanel from '@/components/room/RoomMusicPanel';
export default function LiveMusicLibrary({userId,media,onClose}){
 const [playlist,setPlaylist]=useState([]),[error,setError]=useState(''),[uploading,setUploading]=useState(false),[progress,setProgress]=useState(0),[volume,setVolume]=useState(.8);
 const lock=useRef(false),input=useRef(null),active=useRef(true);
 const load=useCallback(async()=>{const {data,error}=await supabase.from('room_songs').select('id,title,file_url,uploaded_by,sort_order').eq('uploaded_by',userId).order('sort_order');if(error)throw error;if(active.current)setPlaylist(data||[]);},[userId]);
 useEffect(()=>{active.current=true;void load().catch(()=>setError('Could not load My Music.'));return()=>{active.current=false;};},[load]);
 useEffect(()=>{const timer=setInterval(()=>{const s=media.musicStatus();setProgress(s?.duration?s.currentTime/s.duration*100:0);},500);return()=>clearInterval(timer);},[media.musicStatus]);
 const run=async fn=>{if(lock.current)return;lock.current=true;setError('');try{if(await fn()===false)throw Error('Audio could not start. Please retry.');}catch(e){if(active.current)setError(e.message||'Please retry.');}finally{lock.current=false;}};
 const upload=e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;void run(async()=>{
  if(file.size>50*1024*1024)throw Error('File too large. Max 50MB');
  if(!['audio/mpeg','audio/mp3','audio/wav','audio/ogg'].includes(file.type))throw Error('Only MP3, WAV, OGG supported');
  setUploading(true);const name=`${userId}/${crypto.randomUUID()}.${file.name.split('.').pop()}`;
  try{const uploaded=await supabase.storage.from('room-songs').upload(name,file,{upsert:false});if(uploaded.error)throw uploaded.error;
   const file_url=supabase.storage.from('room-songs').getPublicUrl(name).data.publicUrl;
   const saved=await supabase.from('room_songs').insert({uploaded_by:userId,title:file.name.replace(/\.[^/.]+$/,''),file_url,sort_order:playlist.length});
   if(saved.error){await supabase.storage.from('room-songs').remove([name]);throw saved.error;}await load();
  }finally{if(active.current)setUploading(false);}
 });};
 const index=playlist.findIndex(s=>s.id===media.musicSongId);
 const remove=id=>run(async()=>{const song=playlist.find(s=>s.id===id);if(!song||song.uploaded_by!==userId)throw Error('Song unavailable');
  if(media.musicSongId===id)media.stopMusic();
  // Preserve Room playlist removal. Personal uploads also remove the owned file.
  const marker='/storage/v1/object/public/room-songs/',url=new URL(song.file_url),base=new URL(supabase.storage.from('room-songs').getPublicUrl('').data.publicUrl);
  if(url.origin===base.origin&&url.pathname.includes(marker)){const path=decodeURIComponent(url.pathname.split(marker)[1]);if(path.startsWith(userId+'/')){const r=await supabase.storage.from('room-songs').remove([path]);if(r.error)throw r.error;}}
  const deleted=await supabase.from('room_songs').delete().eq('id',id).eq('uploaded_by',userId).select('id');if(deleted.error)throw deleted.error;if(!deleted.data?.length)throw Error('Song could not be removed');
  await load();
 });
 const move=(i,direction)=>run(async()=>{const next=[...playlist],to=i+(direction==='up'?-1:1);if(to<0||to>=next.length)return;[next[i],next[to]]=[next[to],next[i]];for(const [order,song]of next.entries()){const r=await supabase.from('room_songs').update({sort_order:order}).eq('id',song.id).eq('uploaded_by',userId);if(r.error)throw r.error;}await load();});
 const player={getDuration:()=>media.musicStatus()?.duration||0,seekTo:s=>media.musicControl('seek',s),pause:()=>media.musicControl('pause'),resume:()=>media.musicControl('resume')};
 return <><RoomMusicPanel embedded title="My Music" setShowMusicPanel={onClose} playlist={playlist} musicPlaying={!!media.musicPlaying} currentSongIndex={index<0?null:index} canModerate playSong={i=>run(()=>media.playMusic(playlist[i],playlist))} stopMusic={media.stopMusic} musicProgress={progress} roomMusicPlayer={player} musicVolume={volume} changeMusicVolume={v=>{setVolume(v);void media.musicControl('volume',v);}} songInputRef={input} handleSongUpload={upload} uploadingSong={uploading} setMusicPlaying={()=>{}} moveSong={move} deleteSong={remove}/>{error&&<p role="alert">{error}</p>}</>;
}

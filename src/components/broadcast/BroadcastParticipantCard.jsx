import React,{useState} from 'react';
import ChannelBans from './ChannelBans';
import {Link} from 'react-router-dom';
import ParticipantIdentity from '@/components/room/ParticipantIdentity';
import ConnectionUserCard from '@/components/ConnectionUserCard';
import useSharedIdentities from '@/hooks/useParticipantIdentities';
export default function BroadcastParticipantCard({person,state,isHost,canModerate,busy,act,selfId,onMention}) {
 const [banning,setBanning]=useState(false);
 const profile=person?{...person,id:person.user_id||person.id}:null,identityFor=useSharedIdentities(profile?[profile]:[]);
 if(!person)return <p>This participant is no longer in the audience.</p>;
 const id=person.user_id||person.id,host=id===state.broadcast.host_id;
 const guest=state.guests?.find(g=>g.user_id===id),joined=!!person.joined_at||!!guest;
 const manageable=canModerate&&!host&&id!==selfId&&(isHost||!person.moderator);
 const request=state.requests?.find(r=>r.user_id===id&&r.status==='pending');
 return <section aria-label="Participant card" className="live-participant-card"><ConnectionUserCard profile={identityFor(profile)} identity={<ParticipantIdentity profile={identityFor(profile)} selectedUserId={id} hostUserId={state.broadcast.host_id} selectedUserIsMod={person.moderator}/>}><span className="live-participant-role">{host?'Host':guest?'Guest':joined?'Joined viewer':'Outside preview'}</span>{onMention&&<button onClick={()=>onMention({...person,user_id:id})}>@ Mention</button>}
 <Link className="social-action" to={'/user/'+(identityFor(profile)?.profile_id||person.profile_id||id)}>View profile</Link>
 {id===selfId&&guest&&<button disabled={busy} onClick={()=>act('guest_leave')}>Leave seat · keep watching</button>}
 {manageable&&<div className="broadcast-controls">
 {!state.guestManagementRestricted&&!guest&&(request?<span role="status">{request.kind==='invite'?'Guest invitation pending':'Guest request pending'}</span>:<button disabled={busy||!state.broadcast.host_connected} onClick={()=>act('guest_invite',{userId:id})}>Invite as Guest</button>)}
 {isHost&&joined&&state.broadcast.channel_id&&<button disabled={busy} onClick={()=>act('moderator_set',{userId:id,enabled:!person.moderator,permanent:true})}>{person.moderator?'Remove Moderator permanently':'Make Channel Moderator'}</button>}
 {guest&&<><button disabled={busy} onClick={()=>act('guest_remove',{userId:id})}>Remove from seat</button><button disabled={busy} onClick={()=>act(guest.mic_blocked?'guest_allow_mic':'guest_mute',{userId:id})}>{guest.mic_blocked?'Allow microphone use':'Mute microphone'}</button></>}
 {isHost&&!state.guestManagementRestricted&&guest&&(state.broadcast.main_stage_user_id===id?<span role="status">On Main Stage</span>:<button disabled={busy||!guest.connected||!state.broadcast.host_connected||state.broadcast.host_away} onClick={()=>act('stage_delegate',{userId:id})}>Give Main Stage</button>)}
 <button disabled={busy} onClick={()=>act('chat_mute',{userId:id,enabled:!person.chat_muted})}>{person.chat_muted?'Allow chat':'Mute chat'}</button>
 <button disabled={busy} onClick={()=>act('audience_kick',{userId:id})}>Remove from Live</button>
 <button disabled={busy} onClick={()=>setBanning(v=>!v)}>Ban options</button>
 </div>}
 {isHost&&state.broadcast.main_stage_user_id&&<button disabled={busy} onClick={()=>act('stage_reclaim')}>Reclaim Main Stage</button>}
 {banning&&manageable&&<ChannelBans channelId={state.broadcast.channel_id} broadcastId={state.broadcast.id} target={person} onDone={()=>setBanning(false)}/>}
 </ConnectionUserCard>
 </section>;
}

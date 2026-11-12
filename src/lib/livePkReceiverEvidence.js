// Uses public RTCRtpReceiver/RTCDtlsTransport APIs. Unsupported evidence stays unknown.
export function createReceiverEvidence(){
 const owners=new Map();let sequence=0;
 function stop(track){const o=owners.get(track);if(!o)return;for(const [el,v] of o.elements)el.cancelVideoFrameCallback?.(v.handle);owners.delete(track);}
 return {clear(){for(const t of owners.keys())stop(t);},async read(track){
  const receiver=track.receiver,media=track.mediaStreamTrack;
  let owner=owners.get(track);
  if(owner&&(owner.receiver!==receiver||owner.media!==media)){stop(track);owner=null;}
  if(!owner){owner={receiver,media,id:++sequence,elements:new Map()};owners.set(track,owner);}
  for(const t of owners.keys())if(t!==track&&t.mediaStreamTrack?.readyState==='ended')stop(t);
  const attached=track.attachedElements||[];
  for(const [el,v] of owner.elements)if(!attached.includes(el)){el.cancelVideoFrameCallback?.(v.handle);owner.elements.delete(el);}
  for(const el of attached)if(el.tagName==='VIDEO'&&el.requestVideoFrameCallback&&!owner.elements.has(el)){
   const v={frames:0,handle:null};owner.elements.set(el,v);
   const frame=()=>{if(!owner.elements.has(el)||!owners.has(track))return;v.frames++;v.handle=el.requestVideoFrameCallback(frame);};
   v.handle=el.requestVideoFrameCallback(frame);
  }
  const report=await track.getRTCStatsReport?.();if(!report)return null;
  const rows=[...report.values()],inbounds=rows.filter(s=>s.type==='inbound-rtp'&&!s.isRemote);
  if(inbounds.length!==1)return null;const s=inbounds[0];
  const transport=report.get(s.transportId),pair=transport&&report.get(transport.selectedCandidatePairId);
  const dtls=receiver?.transport,ice=dtls?.iceTransport;
  const healthy=dtls?.state==='connected'&&['connected','completed'].includes(ice?.state)&&pair?.state==='succeeded';
  const element=[...owner.elements].find(([el])=>!el.paused&&!el.ended&&el.readyState>=2&&el.getClientRects?.().length);
  return {...s,transportHealthy:healthy,epoch:JSON.stringify([owner.id,s.id,s.ssrc,s.mid,transport?.id,transport?.selectedCandidatePairId]),presentedFrames:element?.[1].frames};
 },prune(tracks){for(const t of owners.keys())if(!tracks.includes(t))stop(t);}};
}

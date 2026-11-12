// Refresh provider proof through the existing authenticated Team command.
// Retained consent is never sufficient to skip countdown or media admission.
export async function prepareTeamCandidate({observe,observeWithEvidence,prepare,uuid=()=>crypto.randomUUID()},item){
 const body={broadcastId:item.broadcastId,pkId:item.pkId};
 const observed=observeWithEvidence?await observeWithEvidence(item.actorId,'team_read',body):{snapshot:await observe(item.actorId,'team_read',body)};
 const snapshot=observed.snapshot;
 const session=snapshot.assemblies?.find(s=>s.id===item.pkId);
 if(!session||session.result!=null)throw Error('pk_closed');
 if(['assembled','team_countdown','battle'].includes(session.state))return false;
 if(session.state!=='media_pending')throw Error('pk_media_pending');
 await prepare(item.actorId,'team_media_prepare',{broadcastId:item.broadcastId,pkId:item.pkId,requestId:uuid(),expectedRevision:session.revision,expectedConfigRevision:session.team_config_revision},snapshot,observed.evidence);
 return true;
}


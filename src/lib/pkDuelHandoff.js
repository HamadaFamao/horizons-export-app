// Presentation selection only; media admission remains server-authorized.
export function duelSuccessor(state){
 const session=state?.lobby?.session||state?.session;
 const hosts=state?.lobby?.hosts||state?.sides||[];
 return state?.arena?.pkId&&session?.id&&session.id!==state.arena.pkId&&hosts.length===2&&['assembling','assembled','setup','countdown','battle'].includes(session.state)?session.id:null;
}

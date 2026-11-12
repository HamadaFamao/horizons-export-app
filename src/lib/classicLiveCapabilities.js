export function classicLiveCapabilities(actorId,snapshot){
 if(!actorId||snapshot?.actorId!==actorId)return {loading:!!actorId,classicEligible:false,pkEligible:false,musicEligible:false,retirementRequired:false};
 return {...snapshot,loading:false,classicEligible:snapshot.classicEligible===true,pkEligible:snapshot.pkEligible===true,musicEligible:snapshot.musicEligible===true,retirementRequired:snapshot.retirementRequired===true};
}


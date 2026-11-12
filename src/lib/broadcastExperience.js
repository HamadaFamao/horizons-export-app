export function liveCounts(state){
 return {watching:state?.watching||0,joined:state?.joined||0,guests:(state?.guests||[]).filter(g=>g.connected).length};
}
export function actionDescription(action){
 return ({join:'Connecting',start:'Starting Live',end:'Ending Live',leave:'Leaving',join_audience:'Joining conversation',leave_audience:'Returning to preview',guest_request:'Requesting a seat',guest_invite:'Sending invitation',guest_accept:'Accepting guest',guest_decline:'Declining request',guest_cancel:'Cancelling invitation',guest_remove:'Removing guest seat',guest_leave:'Leaving guest seat',guest_mute:'Muting guest microphone',guest_allow_mic:'Allowing microphone use',moderator_set:'Updating moderator',chat_mute:'Updating chat permission',chat_delete:'Removing message',audience_kick:'Removing from Live',audience_ban:'Banning from this Live',stage_delegate:'Moving guest to Main Stage',stage_reclaim:'Returning Main Stage to host',allow:'Granting access',revoke:'Revoking access'})[action]||'Updating Live';
}

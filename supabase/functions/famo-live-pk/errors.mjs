// Only known public error codes may leave the server. Never return SQL details.
export function publicPkError(message) {
 if(['staff_competition_entry_unavailable','staff_pk_participant_unavailable'].includes(message))return 'pk_staff_policy_pending';
 return typeof message==='string'&&/^pk_[a-z_]{1,60}$/.test(message)?message:'pk_service_unverified';
}

// PostgREST can return transient PostgreSQL failures as HTTP 400. They are not
// evidence of revoked access and must never trigger a whole-lobby teardown.
export function rpcFailureClass(kind,status,data,safe){
 if(safe==='pk_unavailable')return 'authorization_invalid';
 if(kind==='famo_rpc'&&['57014','55P03','40P01','40001','53300','57P03'].includes(data?.code))return 'famo_rpc_transport_failure';
 return status>=500?kind+'_gateway_failure':kind+'_rejected';
}


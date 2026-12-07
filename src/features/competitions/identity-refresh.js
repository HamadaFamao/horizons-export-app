// Refresh within the existing 30-second authorization; never extend it locally.
export const IDENTITY_REFRESH_LEAD_MS=15000;
export function competitionPollDelay(data,now=performance.now()){
 if(data?.identity_state==='available'&&Number.isFinite(data.identity_valid_until))
  return Math.min(30000,Math.max(1000,data.identity_valid_until-now-IDENTITY_REFRESH_LEAD_MS));
 return 90000;
}

export function resolvedDraftOwner({user,session,loading,isHydrating}){
 if(loading||isHydrating)return null;
 const id=session?.user?.id;
 return typeof id==='string'&&id&&user?.id===id?id:null;
}
// No endpoint or paid provider can be enabled by a caller.
export const CLOUD_EXPORT_ENABLED=false;

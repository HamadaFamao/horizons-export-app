import {createProtectedIdentitySource} from './protected-identity-source';
export function createHostedIdentitySource(credentials){
 if(import.meta.env.VITE_COMPETITION_IDENTITY_ENABLED!=='true')return null;
 if(location.origin!=='https://getfamo.com')return null;
 return createProtectedIdentitySource(credentials);
}

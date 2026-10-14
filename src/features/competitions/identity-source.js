import {createProtectedIdentitySource} from './protected-identity-source';
// Opt-in LOCAL transport. The server alone decides profile and media visibility.
export function createLocalIdentitySource({endpoint,accessToken,viewerId}){
 const url=new URL(endpoint,location.origin);
 if(location.hostname!=='127.0.0.1'||url.origin!==location.origin||url.pathname!=='/__competition_local/api')
  throw Error('Local Competition endpoint required.');
 return createProtectedIdentitySource({endpoint:url.href,accessToken,viewerId});
}

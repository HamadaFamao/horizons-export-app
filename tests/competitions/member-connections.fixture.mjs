import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installManagementSession} from '../../server/security/local-candidate/install-management-session.mjs';
import {installIdentityRoomsPackage} from '../../server/security/release-candidate/identity-rooms-package.mjs';
import {installMemberConnections} from '../../server/security/release-candidate/member-connections.mjs';
import {memberLogins} from '../../server/security/release-candidate/member-boundary.mjs';
import {provisionLocalGateway} from './gateway-login.fixture.mjs';
export async function installMemberStack(db){await installCompletePackage(db);await installManagementSession(db);await installIdentityRoomsPackage(db);return installMemberConnections(db);}
export async function provisionMemberPools(db){
 const pools={};try{for(const [key,role] of Object.entries(memberLogins))pools[key+'Pool']=await provisionLocalGateway(db,{role});return pools;}
 catch(e){await Promise.allSettled(Object.values(pools).map(p=>p.end()));throw e;}
}
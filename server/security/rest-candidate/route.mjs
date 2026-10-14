// Accept the canonical URL or the exact fixed Vercel rewrite. No identity is supplied here.
export function normalizeIdentityPath(raw){
 const u=new URL(raw,'https://getfamo.com'),canonical=/^\/(?:api\/competitions\/identity\/|competition-identity-media\/)/;
 if(!raw.startsWith('/')||raw.startsWith('//')||u.origin!=='https://getfamo.com'||u.hash)throw Error('Invalid route');
 let p=u.pathname;
 if(u.search){
  if([...u.searchParams.keys()].length!==1||!u.searchParams.has('_identity_path'))throw Error('Invalid route');
  const destination=u.searchParams.get('_identity_path');
  if(p!=='/api/competition-identity'&&p!==destination)throw Error('Invalid route');
  p=destination;
 }
 if(!canonical.test(p)||/[\\%?#]/.test(p))throw Error('Invalid route');
 return p;
}

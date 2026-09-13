import {AccessToken} from 'npm:livekit-server-sdk@2.19.0';
import {AwsClient} from 'npm:aws4fetch@1.0.20';
export function recordingProviders() {
  const apiKey=Deno.env.get('LIVEKIT_API_KEY'),apiSecret=Deno.env.get('LIVEKIT_API_SECRET');
  const livekit=(Deno.env.get('LIVEKIT_URL')||'wss://famoapp-5d96xq43.livekit.cloud').replace('wss:','https:').replace(/\/$/,'');
  const bucket=Deno.env.get('MEETING_RECORDING_S3_BUCKET'),region=Deno.env.get('MEETING_RECORDING_S3_REGION');
  const accessKey=Deno.env.get('MEETING_RECORDING_S3_ACCESS_KEY'),secret=Deno.env.get('MEETING_RECORDING_S3_SECRET_KEY');
  const endpoint=Deno.env.get('MEETING_RECORDING_S3_ENDPOINT')||`https://s3.${region}.amazonaws.com`;
  const available=!!(apiKey&&apiSecret&&bucket&&region&&accessKey&&secret&&/^https:\/\/[^/?#@]+\/?$/.test(endpoint)&&/^https:\/\/[^/]+\.livekit\.cloud$/.test(livekit));
  const rpc=async(service:string,method:string,body:Record<string,unknown>,missingOK=false)=>{
    if(!apiKey||!apiSecret)throw Error('recording_unavailable');
    const token=new AccessToken(apiKey,apiSecret,{ttl:60});token.addGrant(service==='Egress'?{roomRecord:true}:{roomAdmin:true,room:body.room as string});
    const res=await fetch(`${livekit}/twirp/livekit.${service}/${method}`,{method:'POST',headers:{Authorization:`Bearer ${await token.toJwt()}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    const result=await res.json();if(!res.ok){if(missingOK&&result.code==='not_found')return null;throw Error('recording_unavailable');}return result;
  };
  return {available,live:(method:string,body:Record<string,unknown>,missing=false)=>rpc('RoomService',method,body,missing),egress:{
    start:(roomName:string,filepath:string)=>rpc('Egress','StartRoomCompositeEgress',{roomName,layout:'speaker',audioOnly:false,videoOnly:false,fileOutputs:[{fileType:'MP4',filepath,disableManifest:true,s3:{bucket,region,accessKey,secret,endpoint,forcePathStyle:true}}],webhooks:[{url:`${Deno.env.get('SUPABASE_URL')}/functions/v1/family-meeting-recording-hook`,signingKey:apiKey}]}),
    list:async(roomName:string)=>(await rpc('Egress','ListEgress',{roomName})).items||[],
    stop:(egressId:string)=>rpc('Egress','StopEgress',{egressId}),
  },presign:async(path:string,name:string)=>{
    if(!available)throw Error('recording_not_configured');
    const url=new URL(`${endpoint.replace(/\/$/,'')}/${encodeURIComponent(bucket!)}/${path.split('/').map(encodeURIComponent).join('/')}`);
    url.searchParams.set('X-Amz-Expires','60');url.searchParams.set('response-content-disposition',`attachment; filename="${name}"`);
    const client=new AwsClient({accessKeyId:accessKey!,secretAccessKey:secret!,service:'s3',region:region!});
    return (await client.sign(url.toString(),{method:'GET',aws:{signQuery:true}})).url;
  }};
}

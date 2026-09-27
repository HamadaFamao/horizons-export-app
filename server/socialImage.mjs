// Bounded binary inspection for crawler images. Never trust Content-Type alone.
export function imageInfo(bytes) {
  const b = Buffer.from(bytes);
  if (b.length >= 24 && b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return valid('image/png',b.readUInt32BE(16),b.readUInt32BE(20));
  if (b.length >= 10 && /^GIF8[79]a$/.test(b.toString('ascii',0,6))) return valid('image/gif',b.readUInt16LE(6),b.readUInt16LE(8));
  if (b.length >= 30 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP') {
    const format=b.toString('ascii',12,16);
    if(format==='VP8X') return valid('image/webp',1+b.readUIntLE(24,3),1+b.readUIntLE(27,3));
    if(format==='VP8 ' && b[23]===0x9d && b[24]===0x01 && b[25]===0x2a) return valid('image/webp',b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff);
    if(format==='VP8L' && b[20]===0x2f) return valid('image/webp',1+(((b[22]&0x3f)<<8)|b[21]),1+(((b[24]&0x0f)<<10)|(b[23]<<2)|((b[22]&0xc0)>>6)));
  }
  if(b.length>4 && b[0]===0xff && b[1]===0xd8) {
    let p=2;
    while(p+4<=b.length) {
      if(b[p]!==0xff)return null;
      while(p<b.length&&b[p]===0xff)p++;
      const marker=b[p++];
      if(marker===0xd9||marker===0xda)break;
      if(marker===0x01||(marker>=0xd0&&marker<=0xd8))continue;
      if(p+2>b.length)return null;
      const n=b.readUInt16BE(p);if(n<2||p+n>b.length)return null;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&n>=7)return valid('image/jpeg',b.readUInt16BE(p+5),b.readUInt16BE(p+3));
      p+=n;
    }
  }
  return null;
}
function valid(type,width,height){return width>0&&height>0&&width<=65535&&height<=65535?{type,width,height}:null;}

export async function readImageResponse(response,{prefix=false,maxBytes=8*1024*1024}={}){
  if(!response.ok || !response.body)throw Error('Image unavailable');
  const declared=response.headers.get('content-type')?.split(';')[0].toLowerCase();
  if(!['image/jpeg','image/png','image/webp','image/gif'].includes(declared))throw Error('Not an image');
  const total=Number(response.headers.get('content-range')?.split('/')[1] || response.headers.get('content-length'));
  if(total>maxBytes)throw Error('Image too large');
  const reader=response.body.getReader(),chunks=[];let count=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;const remaining=(prefix?65536:maxBytes)-count;
      if(!prefix&&value.length>remaining)throw Error('Image too large');
      const part=prefix?value.subarray(0,remaining):value;chunks.push(Buffer.from(part));count+=part.length;
      if(prefix&&count>=65536)break;
    }
  }finally{await reader.cancel().catch(()=>{});}
  const bytes=Buffer.concat(chunks),info=imageInfo(bytes);
  if(!info||info.type!==declared)throw Error('Invalid image bytes');
  return {bytes,...info};
}

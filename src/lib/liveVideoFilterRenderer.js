export const VIDEO_FILTERS=Object.freeze(['Original','Soft','Warm','Cool','Natural','Vivid','Cinema','B&W','Vintage'].map(name=>({id:name==='B&W'?'bw':name.toLowerCase(),name})));
const vertex='attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.0)*0.5,(1.0-p.y)*0.5);gl_Position=vec4(p,0.,1.);}';
const fragment=`precision mediump float;
varying vec2 uv;uniform sampler2D image;uniform float amount;uniform int look;
void main(){vec3 c=texture2D(image,uv).rgb;vec3 t=c;float l=dot(c,vec3(.2126,.7152,.0722));vec3 m=c*(1.-c)*4.;
if(look==1)t=mix(c,vec3(.5),.10)+.018*(1.-c);
if(look==2)t=c+vec3(.075,.015,-.055)*m;
if(look==3)t=c+vec3(-.045,.009,.065)*m;
if(look==4)t=mix(vec3(l),c,1.035)+.045*(c-.5)*m;
if(look==5)t=c+(c-vec3(l))*.28*m+.12*(c-.5)*m;
if(look==6)t=mix(vec3(l),c,.88)+mix(vec3(-.023,.007,.027),vec3(.035,.012,-.018),l)*m;
if(look==7)t=vec3(l);
if(look==8)t=mix(vec3(l),c,.82)*.94+vec3(.036,.023,.010)*(1.-c);
gl_FragColor=vec4(clamp(mix(c,t,amount),0.,1.),1.);}`;

// Same shader for publication and low-resolution captured-frame thumbnails.
export function createVideoFilterRenderer(canvas){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false});
 if(!gl)throw Error('filter_gpu_unavailable');
 let program,buffer,texture,released=false;const shaders=[];
 const destroy=()=>{if(released)return;released=true;if(texture)gl.deleteTexture(texture);if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);shaders.forEach(s=>gl.deleteShader(s));gl.getExtension('WEBGL_lose_context')?.loseContext();canvas.width=canvas.height=1;};
 try{
  const compile=(type,source)=>{const s=gl.createShader(type);if(!s)throw Error('filter_shader');shaders.push(s);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('filter_shader');return s;};
  program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('filter_link');gl.useProgram(program);
  buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  const amount=gl.getUniformLocation(program,'amount'),look=gl.getUniformLocation(program,'look');let first=true;
  return {draw(source,selection,width,height){if(released||gl.isContextLost())throw Error('filter_context_lost');if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}gl.viewport(0,0,width,height);gl.uniform1f(amount,selection.intensity/100);gl.uniform1i(look,VIDEO_FILTERS.findIndex(f=>f.id===selection.id));gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(first){first=false;if(gl.getError()!==gl.NO_ERROR)throw Error('filter_draw');}},destroy};
 }catch(e){destroy();throw e;}
}

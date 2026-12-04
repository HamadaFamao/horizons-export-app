export const VIDEO_FILTERS = Object.freeze([
  { id: 'original', name: 'Original', group: 'all' },
  { id: 'beauty', name: 'Soft Skin', group: 'beauty' },
  { id: 'glow', name: 'Clear Glow', group: 'beauty' },
  { id: 'studio_light', name: 'Studio Light', group: 'beauty' },
  { id: 'rosy_fresh', name: 'Fresh Rosy', group: 'beauty' },
  { id: 'natural', name: 'Natural', group: 'classic' },
  { id: 'warm', name: 'Golden Warm', group: 'classic' },
  { id: 'cool', name: 'Crisp Cool', group: 'classic' },
  { id: 'cinema', name: 'Cinema', group: 'classic' },
  { id: 'soft', name: 'Soft Film', group: 'classic' },
  { id: 'bw', name: 'Noir B&W', group: 'classic' },
]);

const vertex =
  'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.0)*0.5,(1.0-p.y)*0.5);gl_Position=vec4(p,0.,1.);}';

const fragment = `precision mediump float;
varying vec2 uv;
uniform sampler2D image;
uniform float amount;
uniform int look;
uniform vec2 texel;

float luma(vec3 v){ return dot(v, vec3(0.2126, 0.7152, 0.0722)); }

float skinWeight(vec3 c){
  float cb = 0.5 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr = 0.5 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  float wCb = 1.0 - smoothstep(0.055, 0.130, abs(cb - 0.42));
  float wCr = 1.0 - smoothstep(0.055, 0.130, abs(cr - 0.60));
  return clamp(wCb * wCr, 0.0, 1.0);
}

vec3 surfaceSmooth(vec3 c, float radius){
  vec2 d = texel * radius;
  vec2 d2 = texel * (radius * 2.0);
  vec3 acc = c * 1.4;
  float sumW = 1.4;
  vec3 s;
  float w;

  s = texture2D(image, uv + vec2(d.x, 0.0)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.0);        acc += s * w; sumW += w;
  s = texture2D(image, uv - vec2(d.x, 0.0)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.0);        acc += s * w; sumW += w;
  s = texture2D(image, uv + vec2(0.0, d.y)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.0);        acc += s * w; sumW += w;
  s = texture2D(image, uv - vec2(0.0, d.y)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.0);        acc += s * w; sumW += w;

  s = texture2D(image, uv + vec2(d.x, d.y)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.4) * 0.8;  acc += s * w; sumW += w;
  s = texture2D(image, uv + vec2(-d.x, d.y)).rgb; w = max(0.0, 1.0 - length(s - c) * 6.4) * 0.8;  acc += s * w; sumW += w;
  s = texture2D(image, uv + vec2(d.x, -d.y)).rgb; w = max(0.0, 1.0 - length(s - c) * 6.4) * 0.8;  acc += s * w; sumW += w;
  s = texture2D(image, uv - vec2(d.x, d.y)).rgb;  w = max(0.0, 1.0 - length(s - c) * 6.4) * 0.8;  acc += s * w; sumW += w;

  s = texture2D(image, uv + vec2(d2.x, 0.0)).rgb; w = max(0.0, 1.0 - length(s - c) * 7.2) * 0.55; acc += s * w; sumW += w;
  s = texture2D(image, uv - vec2(d2.x, 0.0)).rgb; w = max(0.0, 1.0 - length(s - c) * 7.2) * 0.55; acc += s * w; sumW += w;
  s = texture2D(image, uv + vec2(0.0, d2.y)).rgb; w = max(0.0, 1.0 - length(s - c) * 7.2) * 0.55; acc += s * w; sumW += w;
  s = texture2D(image, uv - vec2(0.0, d2.y)).rgb; w = max(0.0, 1.0 - length(s - c) * 7.2) * 0.55; acc += s * w; sumW += w;

  return acc / sumW;
}

void main(){
  vec3 c = texture2D(image, uv).rgb;
  vec3 t = c;
  float l = luma(c);
  vec3 m = c * (1.0 - c) * 4.0;

  // 1: Soft Skin (targeted YCbCr bilateral skin smoothing + crisp non-skin details)
  if(look==1){
    float sw = skinWeight(c);
    vec3 sm = surfaceSmooth(c, 1.85);
    t = mix(c, sm, 0.84 * sw);
    t += (c - sm) * (1.0 - sw) * 0.22;
    t += vec3(0.022, 0.015, 0.012) * m;
  }

  // 2: Clear Glow (luminous clean filmic lift + smooth complexion)
  if(look==2){
    float sw = skinWeight(c);
    vec3 sm = surfaceSmooth(c, 2.0);
    vec3 b = mix(c, sm, 0.88 * sw);
    b += (c - sm) * (1.0 - sw) * 0.20;
    vec3 lifted = 1.0 - (1.0 - b) * 0.90;
    t = mix(vec3(luma(lifted)), lifted, 1.04) + vec3(0.012, 0.012, 0.018) * m;
  }

  // 3: Studio Light (balanced key-light shadow fill + natural sharpness)
  if(look==3){
    float sw = skinWeight(c);
    vec3 sm = surfaceSmooth(c, 1.55);
    vec3 b = mix(c, sm, 0.72 * sw);
    b += (c - sm) * (1.0 - sw) * 0.26;
    vec3 fill = pow(max(b, vec3(0.0001)), vec3(0.92));
    t = mix(b, fill, 0.85) + 0.03 * (fill - 0.5) * m;
  }

  // 4: Fresh Rosy (clean healthy warmth strictly on skin, zero red background cast)
  if(look==4){
    float sw = skinWeight(c);
    vec3 sm = surfaceSmooth(c, 1.65);
    vec3 b = mix(c, sm, 0.78 * sw);
    b += (c - sm) * (1.0 - sw) * 0.20;
    t = mix(vec3(luma(b)), b, 1.06) + vec3(0.034, 0.006, 0.014) * sw * m + vec3(0.010, 0.008, 0.010) * m;
  }

  // 5: Natural
  if(look==5) t = mix(vec3(l), c, 1.05) + 0.045 * (c - 0.5) * m;

  // 6: Golden Warm
  if(look==6) t = c + vec3(0.070, 0.018, -0.050) * m;

  // 7: Crisp Cool
  if(look==7) t = c + vec3(-0.042, 0.010, 0.060) * m;

  // 8: Cinema
  if(look==8) t = mix(vec3(l), c, 0.90) + mix(vec3(-0.022, 0.007, 0.026), vec3(0.034, 0.012, -0.016), l) * m;

  // 9: Soft Film
  if(look==9) t = mix(c, vec3(0.5), 0.09) + 0.018 * (1.0 - c);

  // 10: Noir B&W
  if(look==10){
    float bwContrast = clamp((l - 0.5) * 1.12 + 0.5, 0.0, 1.0);
    t = vec3(bwContrast);
  }

  gl_FragColor = vec4(clamp(mix(c, t, amount), 0.0, 1.0), 1.0);
}`;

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
  const amount=gl.getUniformLocation(program,'amount'),look=gl.getUniformLocation(program,'look'),texel=gl.getUniformLocation(program,'texel');let first=true;
  return {draw(source,selection,width,height){if(released||gl.isContextLost())throw Error('filter_context_lost');if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}gl.viewport(0,0,width,height);gl.uniform1f(amount,selection.intensity/100);gl.uniform1i(look,VIDEO_FILTERS.findIndex(f=>f.id===selection.id));if(texel)gl.uniform2f(texel,1/Math.max(1,width),1/Math.max(1,height));gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(first){first=false;if(gl.getError()!==gl.NO_ERROR)throw Error('filter_draw');}},destroy};
 }catch(e){destroy();throw e;}
}

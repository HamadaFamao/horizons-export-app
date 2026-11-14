export const VIDEO_FILTERS = Object.freeze([
  { id: 'original', name: 'Original', group: 'all' },
  { id: 'soft', name: 'Soft', group: 'classic' },
  { id: 'warm', name: 'Warm', group: 'classic' },
  { id: 'cool', name: 'Cool', group: 'classic' },
  { id: 'natural', name: 'Natural', group: 'classic' },
  { id: 'vivid', name: 'Vivid', group: 'classic' },
  { id: 'cinema', name: 'Cinema', group: 'classic' },
  { id: 'bw', name: 'B&W', group: 'classic' },
  { id: 'vintage', name: 'Vintage', group: 'classic' },
  { id: 'beauty', name: 'AI Beauty', group: 'ai' },
  { id: 'makeup', name: 'Makeup', group: 'ai' },
  { id: 'glow', name: 'Porcelain', group: 'ai' },
  { id: 'barbie', name: 'Barbie', group: 'ai' },
  { id: 'cartoon', name: 'Cartoon', group: 'ai' },
  { id: 'anime', name: 'Anime', group: 'ai' },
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

vec3 bilateralSkin(vec3 c, float radiusScale){
  vec2 d = texel * radiusScale;
  vec3 c1 = texture2D(image, uv + vec2(d.x, 0.0)).rgb;
  vec3 c2 = texture2D(image, uv - vec2(d.x, 0.0)).rgb;
  vec3 c3 = texture2D(image, uv + vec2(0.0, d.y)).rgb;
  vec3 c4 = texture2D(image, uv - vec2(0.0, d.y)).rgb;
  float w1 = max(0.0, 1.0 - length(c1 - c) * 5.2);
  float w2 = max(0.0, 1.0 - length(c2 - c) * 5.2);
  float w3 = max(0.0, 1.0 - length(c3 - c) * 5.2);
  float w4 = max(0.0, 1.0 - length(c4 - c) * 5.2);
  float sumW = 1.0 + w1 + w2 + w3 + w4;
  return (c + c1 * w1 + c2 * w2 + c3 * w3 + c4 * w4) / sumW;
}

void main(){
  vec3 c = texture2D(image, uv).rgb;
  vec3 t = c;
  float l = luma(c);
  vec3 m = c * (1.0 - c) * 4.0;

  if(look==1) t = mix(c, vec3(0.5), 0.10) + 0.018 * (1.0 - c);
  if(look==2) t = c + vec3(0.075, 0.015, -0.055) * m;
  if(look==3) t = c + vec3(-0.045, 0.009, 0.065) * m;
  if(look==4) t = mix(vec3(l), c, 1.035) + 0.045 * (c - 0.5) * m;
  if(look==5) t = c + (c - vec3(l)) * 0.28 * m + 0.12 * (c - 0.5) * m;
  if(look==6) t = mix(vec3(l), c, 0.88) + mix(vec3(-0.023, 0.007, 0.027), vec3(0.035, 0.012, -0.018), l) * m;
  if(look==7) t = vec3(l);
  if(look==8) t = mix(vec3(l), c, 0.82) * 0.94 + vec3(0.036, 0.023, 0.010) * (1.0 - c);

  // 9: AI Beauty (edge-preserving skin smoothing + soft warm radiance)
  if(look==9){
    vec3 smoothC = bilateralSkin(c, 1.8);
    float skinMask = clamp((c.r - c.b) * 2.2, 0.15, 1.0);
    t = mix(c, smoothC, 0.78 * skinMask);
    t = t * 1.045 + vec3(0.022, 0.012, 0.014) * m;
  }

  // 10: Glam Makeup (velvet skin + rosy lip/cheek boost + crisp eye/lash contrast)
  if(look==10){
    vec3 smoothC = bilateralSkin(c, 1.5);
    float detail = l - luma(smoothC);
    float darkLash = clamp((0.35 - l) * 3.0, 0.0, 1.0);
    vec3 base = mix(smoothC, c + vec3(detail * 0.7), darkLash);
    float rosy = clamp((base.r - max(base.g, base.b)) * 2.6, 0.0, 1.0);
    t = mix(vec3(luma(base)), base, 1.22);
    t += vec3(0.065, -0.008, 0.028) * rosy + vec3(0.02, 0.008, 0.015) * m;
  }

  // 11: Porcelain Glow (glass-skin pearlescent K-beauty finish)
  if(look==11){
    vec3 smoothC = bilateralSkin(c, 2.0);
    vec3 lifted = 1.0 - (1.0 - smoothC) * 0.92;
    t = mix(vec3(luma(lifted)), lifted, 1.06) + vec3(0.018, 0.016, 0.028) * m;
  }

  // 12: Barbie Glam (iconic pastel rose-magenta grade + luminous doll complexion)
  if(look==12){
    vec3 smoothC = bilateralSkin(c, 1.6);
    vec3 sat = mix(vec3(luma(smoothC)), smoothC, 1.42);
    t = vec3(
      sat.r * 1.09 + 0.032,
      sat.g * 0.96 + 0.010,
      sat.b * 1.08 + 0.042
    ) + vec3(0.045, -0.012, 0.048) * m;
  }

  // 13: AI Cartoon (cel-shaded color bands + comic ink edge outlines)
  if(look==13){
    vec2 d = texel * 1.35;
    float lR = luma(texture2D(image, uv + vec2(d.x, 0.0)).rgb);
    float lL = luma(texture2D(image, uv - vec2(d.x, 0.0)).rgb);
    float lU = luma(texture2D(image, uv - vec2(0.0, d.y)).rgb);
    float lD = luma(texture2D(image, uv + vec2(0.0, d.y)).rgb);
    float edge = abs(lR - lL) + abs(lU - lD);
    float ink = 1.0 - smoothstep(0.09, 0.25, edge) * 0.85;
    vec3 base = bilateralSkin(c, 1.4);
    vec3 vividC = clamp(mix(vec3(luma(base)), base, 1.68), 0.0, 1.0);
    vec3 cel = floor(vividC * 6.0 + 0.5) / 6.0;
    t = cel * ink;
  }

  // 14: AI Anime (luminous cel tones + sakura sky vibrance + fine linework)
  if(look==14){
    vec2 d = texel * 1.15;
    float edge = abs(luma(texture2D(image, uv + vec2(d.x, 0.0)).rgb) - luma(texture2D(image, uv - vec2(d.x, 0.0)).rgb))
               + abs(luma(texture2D(image, uv + vec2(0.0, d.y)).rgb) - luma(texture2D(image, uv - vec2(0.0, d.y)).rgb));
    float line = 1.0 - smoothstep(0.11, 0.28, edge) * 0.62;
    vec3 base = bilateralSkin(c, 1.4);
    vec3 vividC = clamp(mix(vec3(luma(base)), base, 1.52), 0.0, 1.0);
    vec3 cel = mix(vividC, floor(vividC * 8.0 + 0.5) / 8.0, 0.65);
    t = (cel + vec3(0.025, 0.010, 0.038) * m) * line;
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


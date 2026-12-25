/**
 * Real-time 60fps WebGL GPU YCbCr Chroma Key Engine (Green / Blue / Custom Color).
 * Replaces slow CPU getImageData loops with a hardware-accelerated GLSL fragment shader
 * featuring cover-fit UVs, mirror flip, smooth matte ramp, and luminance-preserving spill suppression.
 */

export const CHROMA_KEY_PRESETS = Object.freeze({
  chroma_green: '#00b140',
  chroma_blue: '#0047bb',
});

export function hexToRgbNorm(hex, fallback = [0, 0.694, 0.251]) {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    const g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    const b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
    return [r, g, b];
  }
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return fallback;
}

const VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform vec3 u_keyColor;
  uniform float u_threshold;
  uniform float u_smoothness;
  uniform float u_spill;
  uniform float u_mirror;
  uniform vec2 u_uvScale;
  varying vec2 v_uv;

  vec2 rgbToCbCr(vec3 c) {
    float cb = 0.5 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
    float cr = 0.5 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
    return vec2(cb, cr);
  }

  void main() {
    vec2 uv = v_uv;
    // Flip Y for Canvas/Video texture orientation
    uv.y = 1.0 - uv.y;
    if (u_mirror > 0.5) {
      uv.x = 1.0 - uv.x;
    }
    // Cover-fit crop in UV space
    uv = (uv - 0.5) * u_uvScale + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec4 color = texture2D(u_tex, uv);
    vec2 pixelChroma = rgbToCbCr(color.rgb);
    vec2 keyChroma = rgbToCbCr(u_keyColor);
    float dist = distance(pixelChroma, keyChroma);

    float alpha = smoothstep(u_threshold, u_threshold + max(0.01, u_smoothness), dist);
    if (alpha <= 0.005) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Luminance-preserving despill removes green/blue halos cleanly on hair & edges
    vec3 outRgb = color.rgb;
    if (u_spill > 0.001) {
      float spillAmt = (1.0 - smoothstep(u_threshold, u_threshold + max(0.08, u_smoothness * 2.5), dist)) * u_spill;
      float luma = dot(outRgb, vec3(0.299, 0.587, 0.114));
      float targetG = min(outRgb.g, max(outRgb.r, outRgb.b));
      float targetB = min(outRgb.b, max(outRgb.r, outRgb.g));
      vec3 keyNorm = u_keyColor;
      if (keyNorm.g >= keyNorm.r && keyNorm.g >= keyNorm.b) {
        outRgb.g = mix(outRgb.g, targetG, spillAmt);
      } else if (keyNorm.b >= keyNorm.r && keyNorm.b >= keyNorm.g) {
        outRgb.b = mix(outRgb.b, targetB, spillAmt);
      } else {
        outRgb = mix(outRgb, vec3(luma), spillAmt * 0.45);
      }
      // Slight luma compensation so edges never look muddy
      float newLuma = dot(outRgb, vec3(0.299, 0.587, 0.114));
      outRgb += (luma - newLuma) * 0.35 * spillAmt;
    }

    gl_FragColor = vec4(clamp(outRgb, 0.0, 1.0), color.a * alpha);
  }
`;

let glCanvas = null;
let gl = null;
let glProgram = null;
let glTex = null;
let glUniforms = null;
let glUnavailable = false;

function compileShader(context, type, source) {
  const shader = context.createShader(type);
  context.shaderSource(shader, source);
  context.compileShader(shader);
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    context.deleteShader(shader);
    return null;
  }
  return shader;
}

function ensureGlPipeline() {
  if (glUnavailable || typeof document === 'undefined') return null;
  if (gl && glProgram && glTex && glUniforms) return gl;

  try {
    glCanvas = document.createElement('canvas');
    const context =
      glCanvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
      }) ||
      glCanvas.getContext('experimental-webgl', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      });

    if (!context) {
      glUnavailable = true;
      return null;
    }

    const vs = compileShader(context, context.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(context, context.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      glUnavailable = true;
      return null;
    }

    const prog = context.createProgram();
    context.attachShader(prog, vs);
    context.attachShader(prog, fs);
    context.linkProgram(prog);
    if (!context.getProgramParameter(prog, context.LINK_STATUS)) {
      glUnavailable = true;
      return null;
    }

    context.useProgram(prog);

    const buf = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, buf);
    context.bufferData(
      context.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      context.STATIC_DRAW
    );

    const aPos = context.getAttribLocation(prog, 'a_pos');
    context.enableVertexAttribArray(aPos);
    context.vertexAttribPointer(aPos, 2, context.FLOAT, false, 0, 0);

    const tex = context.createTexture();
    context.bindTexture(context.TEXTURE_2D, tex);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.LINEAR);

    glCanvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      gl = null;
      glProgram = null;
      glTex = null;
      glUniforms = null;
    });

    gl = context;
    glProgram = prog;
    glTex = tex;
    glUniforms = {
      tex: context.getUniformLocation(prog, 'u_tex'),
      keyColor: context.getUniformLocation(prog, 'u_keyColor'),
      threshold: context.getUniformLocation(prog, 'u_threshold'),
      smoothness: context.getUniformLocation(prog, 'u_smoothness'),
      spill: context.getUniformLocation(prog, 'u_spill'),
      mirror: context.getUniformLocation(prog, 'u_mirror'),
      uvScale: context.getUniformLocation(prog, 'u_uvScale'),
    };
    return gl;
  } catch {
    glUnavailable = true;
    return null;
  }
}

export function isWebGlChromaAvailable() {
  return Boolean(ensureGlPipeline());
}

/**
 * Hardware-accelerated YCbCr chroma key composite onto `targetCtx`.
 * Returns `true` if drawn on GPU, `false` if caller should fall back to CPU keying.
 */
export function compositeWebGlChromaKey(
  targetCtx,
  mediaEl,
  srcW,
  srcH,
  dstW,
  dstH,
  {
    mirror = false,
    filterCss = 'none',
    keyHex = CHROMA_KEY_PRESETS.chroma_green,
    sensitivity = 0.42,
    smoothness = 0.14,
    spill = 0.72,
  } = {}
) {
  if (!targetCtx || !mediaEl || !srcW || !srcH || !dstW || !dstH) return false;
  if (typeof HTMLVideoElement !== 'undefined' && mediaEl instanceof HTMLVideoElement) {
    if (mediaEl.readyState < 2) return false;
  }

  const context = ensureGlPipeline();
  if (!context || !glCanvas || !glProgram || !glTex || !glUniforms) return false;

  const rw = Math.max(64, Math.round(dstW));
  const rh = Math.max(64, Math.round(dstH));
  if (glCanvas.width !== rw || glCanvas.height !== rh) {
    glCanvas.width = rw;
    glCanvas.height = rh;
  }

  const srcRatio = srcW / srcH;
  const dstRatio = rw / rh;
  const uvScaleX = srcRatio > dstRatio ? dstRatio / srcRatio : 1;
  const uvScaleY = srcRatio > dstRatio ? 1 : srcRatio / dstRatio;

  const [kr, kg, kb] = hexToRgbNorm(keyHex);
  const threshold = Math.max(0.05, 0.34 - (Number(sensitivity) - 0.15) * 0.42);
  const smoothBand = Math.max(0.02, Number(smoothness) * 0.75);

  try {
    context.viewport(0, 0, rw, rh);
    context.clearColor(0, 0, 0, 0);
    context.clear(context.COLOR_BUFFER_BIT);

    context.useProgram(glProgram);
    context.activeTexture(context.TEXTURE0);
    context.bindTexture(context.TEXTURE_2D, glTex);
    context.texImage2D(
      context.TEXTURE_2D,
      0,
      context.RGBA,
      context.RGBA,
      context.UNSIGNED_BYTE,
      mediaEl
    );

    context.uniform1i(glUniforms.tex, 0);
    context.uniform3f(glUniforms.keyColor, kr, kg, kb);
    context.uniform1f(glUniforms.threshold, threshold);
    context.uniform1f(glUniforms.smoothness, smoothBand);
    context.uniform1f(glUniforms.spill, Math.min(1, Math.max(0, Number(spill) || 0)));
    context.uniform1f(glUniforms.mirror, mirror ? 1.0 : 0.0);
    context.uniform2f(glUniforms.uvScale, uvScaleX, uvScaleY);

    context.drawArrays(context.TRIANGLES, 0, 6);

    targetCtx.save();
    targetCtx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.drawImage(glCanvas, 0, 0, dstW, dstH);
    targetCtx.restore();
    return true;
  } catch {
    return false;
  }
}

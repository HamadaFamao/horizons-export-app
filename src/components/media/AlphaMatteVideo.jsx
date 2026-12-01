import React, { useEffect, useRef, useState } from 'react';

export const SBS_ALPHA_VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = vec2((a_position.x + 1.0) * 0.5, (1.0 - a_position.y) * 0.5);
}
`;

export const SBS_ALPHA_FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D u_texture;
uniform vec2 u_texelSize;
varying vec2 v_uv;

void main() {
  float halfPad = max(u_texelSize.x * 1.5, 0.0005);
  float vPad = max(u_texelSize.y * 0.5, 0.0005);
  float u = clamp(v_uv.x, 0.0, 1.0);
  float v = clamp(v_uv.y, vPad, 1.0 - vPad);

  vec2 rgbUv = vec2(mix(halfPad, 0.5 - halfPad, u), v);
  vec2 alphaUv = vec2(mix(0.5 + halfPad, 1.0 - halfPad, u), v);

  vec3 rgb = texture2D(u_texture, rgbUv).rgb;
  vec3 maskRgb = texture2D(u_texture, alphaUv).rgb;
  float alpha = clamp(dot(maskRgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);

  gl_FragColor = vec4(rgb * alpha, alpha);
}
`;

/**
 * Computes visible 16:9 (half-width) output dimensions from a packed SBS RGB+Alpha frame.
 */
export function computeSbsVisibleDimensions(videoWidth, videoHeight) {
  const sw = Number(videoWidth) || 0;
  const sh = Number(videoHeight) || 0;
  if (!(sw > 0 && sh > 0)) {
    return {
      sourceWidth: 1920,
      sourceHeight: 540,
      visibleWidth: 960,
      visibleHeight: 540,
      aspect: 16 / 9,
    };
  }
  const visibleWidth = Math.max(1, Math.floor(sw / 2));
  const visibleHeight = Math.max(1, Math.floor(sh));
  return {
    sourceWidth: Math.floor(sw),
    sourceHeight: visibleHeight,
    visibleWidth,
    visibleHeight,
    aspect: visibleWidth / visibleHeight,
  };
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function initWebGlPipeline(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const attrs = {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
  } catch {
    gl = null;
  }
  if (!gl || gl.isContextLost?.()) return null;

  const vert = compileShader(gl, gl.VERTEX_SHADER, SBS_ALPHA_VERTEX_SHADER);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, SBS_ALPHA_FRAGMENT_SHADER);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, 'a_position');
  const texLoc = gl.getUniformLocation(program, 'u_texture');
  const texelLoc = gl.getUniformLocation(program, 'u_texelSize');

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  let pipelineDisposed = false;

  return {
    kind: 'webgl',
    draw(video, dims) {
      if (gl.isContextLost?.()) {
        return false;
      }
      if (canvas.width !== dims.visibleWidth || canvas.height !== dims.visibleHeight) {
        canvas.width = dims.visibleWidth;
        canvas.height = dims.visibleHeight;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.uniform1i(texLoc, 0);
      gl.uniform2f(texelLoc, 1 / dims.sourceWidth, 1 / dims.sourceHeight);

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return true;
    },
    dispose() {
      if (pipelineDisposed) return;
      pipelineDisposed = true;
      try {
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      } catch {
        // Best-effort GPU cleanup.
      }
      canvas.width = 1;
      canvas.height = 1;
      queueMicrotask(() => {
        if (!canvas.isConnected) {
          try {
            gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
          } catch {
            // Ignore loseContext failures on already-lost or mocked contexts.
          }
        }
      });
    },
  };
}

function init2dFallbackPipeline(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function' || typeof document === 'undefined') {
    return null;
  }
  let ctx = null;
  try {
    ctx = canvas.getContext('2d', { alpha: true });
  } catch {
    ctx = null;
  }
  if (!ctx || typeof ctx.putImageData !== 'function') return null;

  const sourceCanvas = document.createElement('canvas');
  const sourceCtx =
    typeof sourceCanvas.getContext === 'function'
      ? sourceCanvas.getContext('2d', { willReadFrequently: true })
      : null;
  if (!sourceCtx) return null;

  return {
    kind: '2d',
    draw(video, dims) {
      const { sourceWidth, sourceHeight, visibleWidth, visibleHeight } = dims;
      if (sourceCanvas.width !== sourceWidth || sourceCanvas.height !== sourceHeight) {
        sourceCanvas.width = sourceWidth;
        sourceCanvas.height = sourceHeight;
      }
      if (canvas.width !== visibleWidth || canvas.height !== visibleHeight) {
        canvas.width = visibleWidth;
        canvas.height = visibleHeight;
      }
      sourceCtx.drawImage(video, 0, 0, sourceWidth, sourceHeight);
      const srcPixels = sourceCtx.getImageData(0, 0, sourceWidth, sourceHeight).data;
      const outImage = ctx.createImageData(visibleWidth, visibleHeight);
      const outPixels = outImage.data;
      const stride = sourceWidth * 4;
      const halfOffset = visibleWidth * 4;

      for (let y = 0; y < visibleHeight; y += 1) {
        const rowOffset = y * stride;
        const outRow = y * halfOffset;
        for (let x = 0; x < visibleWidth; x += 1) {
          const px = x * 4;
          const rgbIdx = rowOffset + px;
          const maskIdx = rowOffset + halfOffset + px;
          const outIdx = outRow + px;
          const alpha = Math.min(
            255,
            Math.max(
              0,
              Math.round(
                0.299 * srcPixels[maskIdx] +
                  0.587 * srcPixels[maskIdx + 1] +
                  0.114 * srcPixels[maskIdx + 2]
              )
            )
          );
          outPixels[outIdx] = srcPixels[rgbIdx];
          outPixels[outIdx + 1] = srcPixels[rgbIdx + 1];
          outPixels[outIdx + 2] = srcPixels[rgbIdx + 2];
          outPixels[outIdx + 3] = alpha;
        }
      }
      ctx.putImageData(outImage, 0, 0);
      return true;
    },
    dispose() {
      sourceCanvas.width = 0;
      sourceCanvas.height = 0;
    },
  };
}

/**
 * Renders packed side-by-side RGB + Alpha videos onto a transparent WebGL canvas
 * (with Canvas 2D fallback) while preserving embedded audio playback.
 */
export default function AlphaMatteVideo({
  src,
  layout = 'sbs_rgb_alpha',
  muted = false,
  paused = false,
  loop = false,
  stallTimeoutMs = 10000,
  className = '',
  style,
  testId = 'alpha-matte-video',
  onReady,
  onEnded,
  onError,
  onStats,
}) {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const pipelineRef = useRef(null);
  const readyReportedRef = useRef(false);
  const endedReportedRef = useRef(false);
  const erroredRef = useRef(false);
  const audioFallbackMutedRef = useRef(false);
  const mutedRef = useRef(Boolean(muted));
  mutedRef.current = Boolean(muted);
  const pausedRef = useRef(Boolean(paused));
  pausedRef.current = Boolean(paused);
  const [visibleAspect, setVisibleAspect] = useState(16 / 9);

  const callbacksRef = useRef({ onReady, onEnded, onError, onStats });
  callbacksRef.current = { onReady, onEnded, onError, onStats };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (muted) {
      audioFallbackMutedRef.current = false;
    }
    if (paused) {
      try {
        video.pause();
      } catch {
        // Ignore pause errors on torn-down media elements.
      }
      return;
    }
    video.muted = Boolean(muted || audioFallbackMutedRef.current);
  }, [muted, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!src || !canvas || !video || layout !== 'sbs_rgb_alpha') return undefined;

    let disposed = false;
    let rafId = null;
    let rvfcId = null;
    let watchdogId = null;
    let lastProgressAt = performance.now();
    let lastVideoTime = -1;
    let drawCalls = 0;
    let totalRenderMs = 0;
    let maxRenderMs = 0;
    let lastStatsEmitAt = 0;

    readyReportedRef.current = false;
    endedReportedRef.current = false;
    erroredRef.current = false;
    audioFallbackMutedRef.current = false;

    let pipeline = initWebGlPipeline(canvas) || init2dFallbackPipeline(canvas);
    pipelineRef.current = pipeline;

    if (!pipeline) {
      erroredRef.current = true;
      callbacksRef.current.onError?.(new Error('AlphaMatteVideo could not initialize a canvas renderer'));
      return undefined;
    }

    const cancelFrameLoops = () => {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (rvfcId != null && typeof video.cancelVideoFrameCallback === 'function') {
        try {
          video.cancelVideoFrameCallback(rvfcId);
        } catch {
          // Ignore callback cancellation errors.
        }
        rvfcId = null;
      }
    };

    try {
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('playsinline', 'true');
    } catch {
      // Node DOM shims may omit setAttribute nuances.
    }
    video.playsInline = true;
    video.preload = 'auto';
    video.loop = Boolean(loop);
    video.muted = Boolean(muted);
    video.volume = 1;

    const emitTelemetry = (force = false) => {
      if (disposed || !callbacksRef.current.onStats || !pipeline) return;
      const now = performance.now();
      if (!force && now - lastStatsEmitAt < 250) return;
      lastStatsEmitAt = now;
      const dims = computeSbsVisibleDimensions(video.videoWidth, video.videoHeight);
      const playbackQuality =
        typeof video.getVideoPlaybackQuality === 'function'
          ? video.getVideoPlaybackQuality()
          : null;
      callbacksRef.current.onStats({
        renderer: pipeline.kind,
        drawCalls,
        framesPresented: playbackQuality?.totalVideoFrames ?? drawCalls,
        droppedFrames: playbackQuality?.droppedVideoFrames ?? 0,
        avgRenderMs: drawCalls > 0 ? Number((totalRenderMs / drawCalls).toFixed(2)) : 0,
        maxRenderMs: Number(maxRenderMs.toFixed(2)),
        videoWidth: Number(video.videoWidth) || dims.sourceWidth,
        videoHeight: Number(video.videoHeight) || dims.sourceHeight,
        visibleWidth: dims.visibleWidth,
        visibleHeight: dims.visibleHeight,
        aspect: dims.aspect,
        currentTime: Number((video.currentTime || 0).toFixed(3)),
        duration: Number.isFinite(video.duration) ? Number(video.duration.toFixed(3)) : 0,
        muted: Boolean(video.muted),
        audioMutedFallback: audioFallbackMutedRef.current,
      });
    };

    let hasContextLostListener = false;
    const detachContextLostListener = () => {
      if (!hasContextLostListener) return;
      hasContextLostListener = false;
      canvas.removeEventListener?.('webglcontextlost', handleWebGlContextLost);
    };

    const switchTo2dFallback = () => {
      if (disposed || erroredRef.current) return false;
      if (pipeline?.kind === '2d') return true;
      detachContextLostListener();
      try {
        pipeline?.dispose?.();
      } catch {
        // Best-effort cleanup of lost WebGL pipeline.
      }
      const fallback = init2dFallbackPipeline(canvas);
      if (!fallback) {
        pipeline = null;
        pipelineRef.current = null;
        erroredRef.current = true;
        cancelFrameLoops();
        callbacksRef.current.onError?.(
          new Error('AlphaMatteVideo WebGL context lost and 2D fallback unavailable')
        );
        return false;
      }
      pipeline = fallback;
      pipelineRef.current = fallback;
      emitTelemetry(true);
      return true;
    };

    function handleWebGlContextLost(event) {
      if (typeof event?.preventDefault === 'function') {
        event.preventDefault();
      }
      if (disposed || erroredRef.current) return;
      if (switchTo2dFallback()) {
        renderCurrentFrame();
      }
    }

    if (pipeline.kind === 'webgl') {
      canvas.addEventListener?.('webglcontextlost', handleWebGlContextLost);
      hasContextLostListener = true;
    }

    const renderCurrentFrame = () => {
      if (disposed || erroredRef.current || !pipeline) return false;
      if (Number(video.readyState || 0) < 2 || !(video.videoWidth > 0 && video.videoHeight > 0)) {
        return false;
      }

      const dims = computeSbsVisibleDimensions(video.videoWidth, video.videoHeight);
      const startMs = performance.now();
      try {
        let drawn = pipeline.draw(video, dims);
        if (drawn === false) {
          if (pipeline.kind === 'webgl' && switchTo2dFallback()) {
            drawn = pipeline.draw(video, dims);
          }
          if (drawn === false) {
            return false;
          }
        }
      } catch (err) {
        erroredRef.current = true;
        callbacksRef.current.onError?.(err);
        return false;
      }
      const elapsedMs = performance.now() - startMs;
      drawCalls += 1;
      totalRenderMs += elapsedMs;
      if (elapsedMs > maxRenderMs) maxRenderMs = elapsedMs;

      const cur = Number(video.currentTime || 0);
      if (Math.abs(cur - lastVideoTime) > 0.0005 || drawCalls === 1) {
        lastVideoTime = cur;
        lastProgressAt = performance.now();
      }

      if (!readyReportedRef.current) {
        readyReportedRef.current = true;
        setVisibleAspect(dims.aspect);
        callbacksRef.current.onReady?.({
          ...dims,
          durationMs: Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration * 1000) : 0,
          renderer: pipeline.kind,
        });
        emitTelemetry(true);
      } else {
        emitTelemetry(false);
      }
      return true;
    };

    const supportsRvfc = typeof video.requestVideoFrameCallback === 'function';

    const scheduleNextFrame = () => {
      if (disposed || erroredRef.current || endedReportedRef.current) return;
      if (rvfcId != null || rafId != null) return;
      if (supportsRvfc) {
        rvfcId = video.requestVideoFrameCallback(() => {
          rvfcId = null;
          if (disposed) return;
          renderCurrentFrame();
          if (!pausedRef.current && !video.ended) {
            scheduleNextFrame();
          }
        });
        return;
      }
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (disposed) return;
        renderCurrentFrame();
        if (!pausedRef.current && !video.ended) {
          scheduleNextFrame();
        }
      });
    };

    const startPlayback = async () => {
      if (disposed || pausedRef.current) return;
      try {
        video.muted = Boolean(mutedRef.current || audioFallbackMutedRef.current);
        const result = video.play?.();
        if (result && typeof result.then === 'function') {
          await result;
        }
      } catch (err) {
        if (disposed) return;
        if (err?.name === 'NotAllowedError' && !video.muted) {
          audioFallbackMutedRef.current = true;
          video.muted = true;
          emitTelemetry(true);
          try {
            const retry = video.play?.();
            if (retry && typeof retry.then === 'function') {
              await retry;
            }
          } catch (retryErr) {
            if (!disposed) {
              erroredRef.current = true;
              callbacksRef.current.onError?.(retryErr);
            }
          }
          return;
        }
        if (err?.name !== 'AbortError') {
          erroredRef.current = true;
          callbacksRef.current.onError?.(err);
        }
      }
    };

    const handleLoadedFrame = () => {
      if (disposed) return;
      renderCurrentFrame();
      scheduleNextFrame();
    };

    const handleEnded = () => {
      if (disposed || endedReportedRef.current) return;
      renderCurrentFrame();
      endedReportedRef.current = true;
      cancelFrameLoops();
      emitTelemetry(true);
      callbacksRef.current.onEnded?.();
    };

    const handleMediaError = () => {
      if (disposed || erroredRef.current) return;
      erroredRef.current = true;
      cancelFrameLoops();
      callbacksRef.current.onError?.(video.error || new Error('AlphaMatteVideo media decode failure'));
    };

    const handleTimeUpdate = () => {
      if (disposed) return;
      const cur = Number(video.currentTime || 0);
      if (Math.abs(cur - lastVideoTime) > 0.0005) {
        lastVideoTime = cur;
        lastProgressAt = performance.now();
      }
      if (!readyReportedRef.current || !supportsRvfc) {
        renderCurrentFrame();
      }
    };

    const handleAudioUnlocked = () => {
      if (disposed || pausedRef.current || mutedRef.current) return;
      if (audioFallbackMutedRef.current) {
        audioFallbackMutedRef.current = false;
        video.muted = false;
        if (video.paused && !video.ended) {
          try {
            const resumePromise = video.play?.();
            if (resumePromise && typeof resumePromise.catch === 'function') {
              resumePromise.catch(() => {});
            }
          } catch {
            // Ignore resume play error on synthetic/restricted shims.
          }
        }
        emitTelemetry(true);
      }
    };

    video.addEventListener('loadeddata', handleLoadedFrame);
    video.addEventListener('canplay', handleLoadedFrame);
    video.addEventListener('playing', handleLoadedFrame);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleMediaError);
    window.addEventListener('famo-audio-unlocked', handleAudioUnlocked);

    watchdogId = setInterval(() => {
      if (disposed || endedReportedRef.current || erroredRef.current || pausedRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        lastProgressAt = performance.now();
        return;
      }
      if (!video.ended && performance.now() - lastProgressAt > stallTimeoutMs) {
        erroredRef.current = true;
        cancelFrameLoops();
        callbacksRef.current.onError?.(new Error('AlphaMatteVideo stalled before completion'));
      }
    }, 400);

    try {
      video.load?.();
    } catch {
      // Safe no-op in mocked environments.
    }
    if (!paused) {
      void startPlayback();
      scheduleNextFrame();
    }

    return () => {
      disposed = true;
      cancelFrameLoops();
      if (watchdogId != null) {
        clearInterval(watchdogId);
        watchdogId = null;
      }
      video.removeEventListener('loadeddata', handleLoadedFrame);
      video.removeEventListener('canplay', handleLoadedFrame);
      video.removeEventListener('playing', handleLoadedFrame);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleMediaError);
      window.removeEventListener('famo-audio-unlocked', handleAudioUnlocked);
      detachContextLostListener();
      try {
        video.pause();
        video.removeAttribute('src');
        video.load?.();
      } catch {
        // Best-effort media element teardown.
      }
      pipeline?.dispose();
      pipelineRef.current = null;
    };
  }, [src, layout, loop, paused, stallTimeoutMs]);

  return (
    <div
      data-testid={testId}
      data-alpha-layout={layout}
      className={className}
      style={{
        position: 'relative',
        aspectRatio: `${visibleAspect}`,
        pointerEvents: 'none',
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        data-testid={`${testId}-canvas`}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          objectFit: 'contain',
          pointerEvents: 'none',
        }}
      />
      <video
        ref={videoRef}
        src={src}
        crossOrigin="anonymous"
        playsInline
        preload="auto"
        muted={muted}
        aria-hidden="true"
        tabIndex={-1}
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '2px',
          height: '2px',
          opacity: 0,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const EMPTY_PLAYERS = [];

export const SEAT_COLORS = [
  '#f43f5e',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#6366f1',
  '#84cc16',
];

export function useSpinAudio(soundMuted = false) {
  const audioCtxRef = useRef(null);
  const spinAudioRef = useRef(null);
  const spinGainRef = useRef(null);
  const soundMutedRef = useRef(Boolean(soundMuted));

  const ensureAudioContext = useCallback(async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        let timerId = null;
        try {
          const resumePromise = Promise.resolve(audioCtxRef.current.resume());
          resumePromise.catch(() => {});
          await Promise.race([
            resumePromise,
            new Promise((r) => {
              timerId = setTimeout(r, 200);
            }),
          ]);
        } finally {
          if (timerId !== null) clearTimeout(timerId);
        }
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const stopSpinSound = useCallback(() => {
    try {
      const sound = spinAudioRef.current;
      const gain = spinGainRef.current;
      const ctx = audioCtxRef.current;
      if (!ctx || !sound?.carrier || !gain) return;
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      sound.carrier.stop(now + 0.2);
      setTimeout(() => {
        try {
          sound.carrier.disconnect();
          sound.filter?.disconnect?.();
          gain.disconnect();
        } catch {
          // ignore
        }
      }, 240);
    } catch {
      // ignore
    } finally {
      spinAudioRef.current = null;
      spinGainRef.current = null;
    }
  }, []);

  useEffect(() => {
    soundMutedRef.current = Boolean(soundMuted);
    if (soundMuted) {
      stopSpinSound();
    }
  }, [soundMuted, stopSpinSound]);

  const startSpinSound = useCallback(async (durationSec = 8.5) => {
    try {
      if (soundMutedRef.current || spinAudioRef.current) return;
      const ctx = await ensureAudioContext();
      if (!ctx) return;

      const dur = Math.max(2, Number(durationSec) || 8.5);
      const carrier = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      carrier.type = 'square';
      carrier.frequency.setValueAtTime(34, ctx.currentTime);
      carrier.frequency.exponentialRampToValueAtTime(1.1, ctx.currentTime + dur);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, ctx.currentTime);
      filter.Q.setValueAtTime(5, ctx.currentTime);

      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.65, ctx.currentTime + 0.05);

      carrier.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      carrier.start();

      spinAudioRef.current = { carrier, filter };
      spinGainRef.current = gain;
    } catch {
      // ignore
    }
  }, [ensureAudioContext]);

  const playCountdownTick = useCallback(async () => {
    try {
      if (soundMutedRef.current) return;
      const ctx = await ensureAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // ignore
    }
  }, [ensureAudioContext]);

  const playResultSound = useCallback(async () => {
    try {
      if (soundMutedRef.current) return;
      const ctx = await ensureAudioContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const startAt = ctx.currentTime + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0, startAt);
        gain.gain.linearRampToValueAtTime(0.18, startAt + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.38);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + 0.4);
      });
    } catch {
      // ignore
    }
  }, [ensureAudioContext]);

  useEffect(() => {
    return () => {
      stopSpinSound();
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close();
          audioCtxRef.current = null;
        }
      } catch {
        // ignore
      }
    };
  }, [stopSpinSound]);

  return {
    ensureAudioContext,
    startSpinSound,
    stopSpinSound,
    playResultSound,
    playCountdownTick,
  };
}

function SpinWheelCanvas({
  slots = 4,
  players = EMPTY_PLAYERS,
  rotation = 0,
  size = 240,
  spinning = false,
  prizeCoins = 0,
  staffPractice = false,
  renderer = 'canvas',
  className = '',
  discRef = null,
}) {
  const { t } = useTranslation();
  const canvasRef = useRef(null);
  const svgWedgesRef = useRef(null);
  const htmlDiscRef = useRef(null);
  const liveRotationRef = useRef(Number(rotation) || 0);
  const imageCache = useRef({});
  const drawRef = useRef(() => {});

  const isSvg = renderer === 'svg';
  const svgCenter = size / 2;

  useEffect(() => {
    liveRotationRef.current = Number(rotation) || 0;
  }, [rotation]);

  useImperativeHandle(
    discRef,
    () => ({
      setAngleRad(rad) {
        const numeric = Number(rad) || 0;
        liveRotationRef.current = numeric;
        const degStr = ((numeric * 180) / Math.PI).toFixed(2);
        if (svgWedgesRef.current) {
          svgWedgesRef.current.setAttribute(
            'transform',
            `rotate(${degStr} ${svgCenter} ${svgCenter})`
          );
        }
        if (htmlDiscRef.current) {
          htmlDiscRef.current.style.transform = `rotate(${degStr}deg)`;
        }
      },
      reset() {
        liveRotationRef.current = 0;
        if (svgWedgesRef.current) {
          svgWedgesRef.current.removeAttribute('transform');
        }
        if (htmlDiscRef.current) {
          htmlDiscRef.current.style.transform = '';
        }
      },
    }),
    [svgCenter]
  );

  const drawWheel = useCallback(() => {
    if (isSvg) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const pxSize = Math.round(size * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const center = size / 2;
    const radius = Math.max(40, center - 12);
    const totalSlots = Math.max(2, Number(slots) || 4);
    const anglePerSlice = (2 * Math.PI) / totalSlots;

    // Subtle canvas-native outer golden glow (avoids CSS box-shadow/filter GPU texture issues)
    ctx.beginPath();
    ctx.arc(center, center, radius + 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Outer dark bezel (crisp flat fill for smooth mobile GPU rendering)
    ctx.beginPath();
    ctx.arc(center, center, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    // Metallic gold outer ring
    const ringGrad = ctx.createLinearGradient(0, 0, size, size);
    ringGrad.addColorStop(0, '#fef08a');
    ringGrad.addColorStop(0.5, '#f59e0b');
    ringGrad.addColorStop(1, '#b45309');
    ctx.beginPath();
    ctx.arc(center, center, radius + 3.5, 0, Math.PI * 2);
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = 6;
    ctx.stroke();

    // Draw slices
    for (let i = 0; i < totalSlots; i += 1) {
      const startAngle = rotation + i * anglePerSlice;
      const endAngle = startAngle + anglePerSlice;
      const player = players.find((p) => Number(p.seat_number) === i + 1) || players[i] || null;

      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.arc(center, center, radius - 2, startAngle, endAngle);
      ctx.closePath();

      ctx.fillStyle = SEAT_COLORS[i % SEAT_COLORS.length];
      ctx.fill();

      const gloss = ctx.createRadialGradient(center, center, radius * 0.16, center, center, radius);
      gloss.addColorStop(0, 'rgba(255,255,255,0.38)');
      gloss.addColorStop(0.62, 'rgba(255,255,255,0)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = gloss;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const midAngle = startAngle + anglePerSlice / 2;
      const labelRadius = radius * (totalSlots >= 8 ? 0.72 : 0.66);
      const textX = center + labelRadius * Math.cos(midAngle);
      const textY = center + labelRadius * Math.sin(midAngle);

      if (player) {
        const avatarSize = totalSlots >= 8 ? Math.max(22, size * 0.11) : Math.max(26, size * 0.13);
        const drawTextOnly = () => {
          ctx.save();
          ctx.translate(textX, textY);
          ctx.rotate(midAngle + Math.PI / 2);
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${size < 220 ? 11 : 13}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = 'rgba(15,23,42,0.9)';
          const shortName = String(player.name || t('s2.spinGame.fallbackUser')).slice(0, 8);
          ctx.strokeText(shortName, 0, 4);
          ctx.fillText(shortName, 0, 4);
          ctx.restore();
        };

        const drawAvatar = (img) => {
          ctx.save();
          try {
            ctx.translate(textX, textY);
            ctx.rotate(midAngle + Math.PI / 2);

            ctx.beginPath();
            ctx.arc(0, -avatarSize * 0.25, avatarSize / 2 + 2, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(0, -avatarSize * 0.25, avatarSize / 2, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(img, -avatarSize / 2, -avatarSize * 0.75, avatarSize, avatarSize);
          } finally {
            ctx.restore();
          }

          ctx.save();
          ctx.translate(textX, textY);
          ctx.rotate(midAngle + Math.PI / 2);
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${size < 220 ? 10 : 12}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = 'rgba(15,23,42,0.92)';
          const shortName = String(player.name || t('s2.spinGame.fallbackUser')).slice(0, 7);
          ctx.strokeText(shortName, 0, avatarSize * 0.68);
          ctx.fillText(shortName, 0, avatarSize * 0.68);
          ctx.restore();
        };

        const avatarUrl = player.avatar_url;
        const cached = avatarUrl ? imageCache.current[avatarUrl] : null;
        if (cached && typeof cached === 'object' && cached.complete && cached.naturalWidth > 0) {
          let drewAvatar = false;
          try {
            drawAvatar(cached);
            drewAvatar = true;
          } catch {
            // fallback to text-only slice label
          }
          if (!drewAvatar) {
            drawTextOnly();
          }
        } else {
          if (avatarUrl && cached === undefined && typeof Image !== 'undefined') {
            imageCache.current[avatarUrl] = 'loading';
            const img = new Image();
            img.onload = () => {
              imageCache.current[avatarUrl] = img;
              drawRef.current?.();
            };
            img.onerror = () => {
              imageCache.current[avatarUrl] = false;
            };
            img.src = avatarUrl;
          }
          drawTextOnly();
        }
      } else {
        ctx.save();
        ctx.translate(textX, textY);
        ctx.rotate(midAngle + Math.PI / 2);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `800 ${totalSlots >= 8 ? 11 : 13}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(15,23,42,0.85)';
        ctx.strokeText(`#${i + 1}`, 0, 4);
        ctx.fillText(`#${i + 1}`, 0, 4);
        ctx.restore();
      }
    }

    // Rim jewel studs
    const studCount = Math.max(12, totalSlots * 2);
    for (let s = 0; s < studCount; s += 1) {
      const a = rotation * 0.25 + (s * Math.PI * 2) / studCount;
      const sx = center + (radius + 3.2) * Math.cos(a);
      const sy = center + (radius + 3.2) * Math.sin(a);
      ctx.beginPath();
      ctx.arc(sx, sy, s % 2 === 0 ? 2.4 : 1.7, 0, Math.PI * 2);
      ctx.fillStyle = s % 2 === 0 ? '#fef9c3' : '#ffffff';
      ctx.fill();
    }

    // Center metallic hub
    const hubRadius = Math.max(22, Math.round(size * 0.11));
    ctx.beginPath();
    ctx.arc(center, center, hubRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    if (prizeCoins > 0 && !staffPractice) {
      ctx.fillStyle = '#fcd34d';
      ctx.font = `900 ${size < 220 ? 9 : 10}px sans-serif`;
      const compactPrize = prizeCoins >= 1000 ? `${(prizeCoins / 1000).toFixed(prizeCoins % 1000 === 0 ? 0 : 1)}K` : String(prizeCoins);
      ctx.fillText(compactPrize, center, center + 3);
    } else {
      ctx.fillStyle = '#fbbf24';
      ctx.font = `700 ${size < 220 ? 15 : 18}px sans-serif`;
      ctx.fillText('★', center, center + 6);
    }
  }, [isSvg, slots, players, rotation, size, prizeCoins, staffPractice, t]);

  drawRef.current = drawWheel;

  useEffect(() => {
    if (isSvg) return;
    drawWheel();
  }, [isSvg, drawWheel]);

  const renderSvgWheel = () => {
    const center = size / 2;
    const radius = Math.max(36, center - 12);
    const totalSlots = Math.max(2, Number(slots) || 4);
    const anglePerSlice = (2 * Math.PI) / totalSlots;
    const sliceRadius = radius - 1.5;
    const labelRadius = radius * (totalSlots >= 8 ? 0.69 : 0.62);
    const activeRotation = spinning ? liveRotationRef.current : rotation;
    const rotationDeg = ((Number(activeRotation) || 0) * 180) / Math.PI;
    const hasRotation = Math.abs(rotationDeg) > 0.001;
    const studCount = Math.max(12, totalSlots * 2);
    const hubRadius = Math.max(18, Math.round(size * 0.135));
    const showAvatars = size >= 150;
    const avatarSize =
      totalSlots >= 10 ? 22 : totalSlots >= 8 ? 25 : 30;
    const anchorRadius = radius * (totalSlots >= 8 ? 0.68 : 0.62);
    const nameFontSize = totalSlots >= 10 ? 8.5 : totalSlots >= 8 ? 9 : 10;
    const emptyFontSize =
      size < 150 ? (totalSlots >= 8 ? 8.5 : 9.5) : (totalSlots >= 8 ? 9.5 : 11);
    const compactPrize =
      prizeCoins >= 1000
        ? `${(prizeCoins / 1000).toFixed(prizeCoins % 1000 === 0 ? 0 : 1)}K`
        : String(prizeCoins);
    const slotPlayers = Array.from(
      { length: totalSlots },
      (_, i) => players.find((p) => Number(p.seat_number) === i + 1) || null
    );

    const badgeEntries = [];

    return (
      <>
        <svg
          data-testid="spin-wheel-svg"
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="block select-none"
        >
          <circle cx={center} cy={center} r={radius + 4.5} fill="#0f172a" />
          <circle
            cx={center}
            cy={center}
            r={radius + 3}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="4.5"
          />

          <g
            ref={svgWedgesRef}
            data-testid="spin-wheel-svg-wedges"
            transform={hasRotation ? `rotate(${rotationDeg.toFixed(2)} ${center} ${center})` : undefined}
          >
            {slotPlayers.map((player, i) => {
              const startAngle = i * anglePerSlice;
              const endAngle = startAngle + anglePerSlice;
              const x1 = center + sliceRadius * Math.cos(startAngle);
              const y1 = center + sliceRadius * Math.sin(startAngle);
              const x2 = center + sliceRadius * Math.cos(endAngle);
              const y2 = center + sliceRadius * Math.sin(endAngle);
              const largeArcFlag = anglePerSlice > Math.PI ? 1 : 0;
              const pathD = `M${center},${center} L${x1.toFixed(2)},${y1.toFixed(2)} A${sliceRadius},${sliceRadius} 0 ${largeArcFlag},1 ${x2.toFixed(2)},${y2.toFixed(2)} Z`;

              const midAngle = startAngle + anglePerSlice / 2;
              const lx = center + labelRadius * Math.cos(midAngle);
              const ly = center + labelRadius * Math.sin(midAngle);
              const ax = center + anchorRadius * Math.cos(midAngle);
              const ay = center + anchorRadius * Math.sin(midAngle);

              const displayName = player
                ? String(player.name || t('s2.spinGame.fallbackUser')).trim() || t('s2.spinGame.fallbackUser')
                : '';
              const shortName = player
                ? displayName.slice(0, totalSlots >= 8 ? 6 : 8)
                : `#${i + 1}`;
              const initial = player ? displayName.slice(0, 1).toUpperCase() : '';

              badgeEntries.push({
                i,
                player,
                displayName,
                shortName,
                initial,
                lx,
                ly,
                ax,
                ay,
              });

              return (
                <path
                  key={i}
                  d={pathD}
                  fill={SEAT_COLORS[i % SEAT_COLORS.length]}
                  stroke="rgba(255,255,255,0.88)"
                  strokeWidth="1.4"
                />
              );
            })}
          </g>

          {Array.from({ length: studCount }, (_, s) => {
            const a = (s * Math.PI * 2) / studCount;
            const sx = center + (radius + 3) * Math.cos(a);
            const sy = center + (radius + 3) * Math.sin(a);
            return (
              <circle
                key={s}
                cx={sx.toFixed(2)}
                cy={sy.toFixed(2)}
                r={s % 2 === 0 ? 1.9 : 1.35}
                fill={s % 2 === 0 ? '#fef9c3' : '#ffffff'}
              />
            );
          })}

          <circle
            cx={center}
            cy={center}
            r={hubRadius}
            fill="#0f172a"
            stroke="#fbbf24"
            strokeWidth="2.6"
          />
          <polygon
            data-testid="spin-wheel-svg-pointer"
            points={`${center},16 ${center - 8.5},1.5 ${center + 8.5},1.5`}
            fill="#fbbf24"
            stroke="#78350f"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx={center} cy="5.5" r="2" fill="#fffbeb" />
        </svg>

        <div
          ref={htmlDiscRef}
          data-testid="spin-wheel-disc"
          className="pointer-events-none absolute inset-0 select-none"
          style={hasRotation ? { transform: `rotate(${rotationDeg.toFixed(2)}deg)` } : undefined}
        >
          {badgeEntries.map(({ i, player, displayName, shortName, initial, lx, ly, ax, ay }) => {
            if (player && showAvatars) {
              const boxW = totalSlots >= 10 ? 38 : totalSlots >= 8 ? 44 : 52;
              const boxH = avatarSize + 15;
              return (
                <div
                  key={i}
                  data-testid={`spin-wheel-seat-badge-${i + 1}`}
                  className="absolute flex flex-col items-center justify-center"
                  style={{
                    left: `${(ax - boxW / 2).toFixed(1)}px`,
                    top: `${(ay - boxH / 2).toFixed(1)}px`,
                    width: `${boxW}px`,
                    height: `${boxH}px`,
                  }}
                >
                  <div
                    className="relative rounded-full bg-slate-800 border-2 border-white flex items-center justify-center overflow-hidden shrink-0"
                    style={{ width: `${avatarSize}px`, height: `${avatarSize}px` }}
                  >
                    <span
                      className="text-amber-100 font-black leading-none"
                      style={{ fontSize: `${Math.max(9, Math.round(avatarSize * 0.45))}px` }}
                    >
                      {initial}
                    </span>
                    {player.avatar_url ? (
                      <img
                        data-testid={`spin-wheel-avatar-${i + 1}`}
                        src={player.avatar_url}
                        alt={displayName}
                        className="absolute inset-0 w-full h-full object-cover rounded-full"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : null}
                  </div>
                  <span
                    dir="auto"
                    className="mt-0.5 px-1 py-0.5 rounded bg-slate-900/90 text-white font-extrabold leading-none truncate max-w-full text-center"
                    style={{ fontSize: `${nameFontSize}px` }}
                  >
                    {shortName}
                  </span>
                </div>
              );
            }

            const emptyBoxW = 28;
            const emptyBoxH = 16;
            return (
              <div
                key={i}
                data-testid={`spin-wheel-seat-badge-${i + 1}`}
                className="absolute flex items-center justify-center"
                style={{
                  left: `${(lx - emptyBoxW / 2).toFixed(1)}px`,
                  top: `${(ly - emptyBoxH / 2).toFixed(1)}px`,
                  width: `${emptyBoxW}px`,
                  height: `${emptyBoxH}px`,
                }}
              >
                <span
                  className="px-1 py-0.5 rounded bg-slate-900/90 text-white font-extrabold leading-none"
                  style={{ fontSize: `${emptyFontSize}px` }}
                >
                  {shortName}
                </span>
              </div>
            );
          })}
        </div>

        <div
          data-testid="spin-wheel-hub-label"
          className="pointer-events-none absolute flex items-center justify-center font-black leading-none select-none"
          style={{
            left: `${(center - hubRadius).toFixed(1)}px`,
            top: `${(center - hubRadius).toFixed(1)}px`,
            width: `${(hubRadius * 2).toFixed(1)}px`,
            height: `${(hubRadius * 2).toFixed(1)}px`,
            color: prizeCoins > 0 && !staffPractice ? '#fcd34d' : '#fbbf24',
            fontSize: `${size >= 180 ? 11.5 : 9.5}px`,
          }}
        >
          {prizeCoins > 0 && !staffPractice ? compactPrize : '★'}
        </div>
      </>
    );
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {!isSvg ? (
        /* Top golden diamond pointer */
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none"
        >
          <polygon
            points="12,23 2,3 22,3"
            fill="#fbbf24"
            stroke="#78350f"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="7" r="2.2" fill="#fffbeb" />
        </svg>
      ) : null}
      {isSvg ? (
        renderSvgWheel()
      ) : (
        <canvas
          ref={canvasRef}
          style={{ width: size, height: size }}
          className="block"
        />
      )}
    </div>
  );
}

export default React.memo(SpinWheelCanvas);

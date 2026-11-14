import { overlayFontPx } from '@/lib/postFilters';

export const MAX_IMAGE_OVERLAYS = 5;

export const TEXT_STYLE_PRESETS = [
  { id: 'classic', labelKey: 'studio_ai.layers.style_classic', fallback: 'Classic' },
  { id: 'glass', labelKey: 'studio_ai.layers.style_glass', fallback: 'Glass' },
  { id: 'neon', labelKey: 'studio_ai.layers.style_neon', fallback: 'Neon' },
  { id: 'banner', labelKey: 'studio_ai.layers.style_banner', fallback: 'TV Banner' },
  { id: 'gradient', labelKey: 'studio_ai.layers.style_gradient', fallback: 'Gradient' },
];

export const IMAGE_SHAPE_PRESETS = [
  { id: 'rounded', labelKey: 'studio_ai.layers.shape_rounded', fallback: 'Card' },
  { id: 'free', labelKey: 'studio_ai.layers.shape_free', fallback: 'Transparent' },
  { id: 'circle', labelKey: 'studio_ai.layers.shape_circle', fallback: 'Circle' },
  { id: 'polaroid', labelKey: 'studio_ai.layers.shape_polaroid', fallback: 'Polaroid' },
];

export const VIDEO_SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));

function roundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function resolveTextStylePreset(overlay) {
  if (overlay?.stylePreset && TEXT_STYLE_PRESETS.some((p) => p.id === overlay.stylePreset)) {
    return overlay.stylePreset;
  }
  return overlay?.bg ? 'glass' : 'classic';
}

/**
 * Shared CSS style object for rendering text overlays identically in StudioPreview & Feed players.
 */
export function getTextOverlayDomStyle(overlay, containerWidth = 360) {
  const stylePreset = resolveTextStylePreset(overlay);
  const fontPx = overlayFontPx(overlay, containerWidth);
  const color = overlay?.color || '#ffffff';

  const base = {
    left: `${clamp(overlay?.x ?? 0.5, 0, 1) * 100}%`,
    top: `${clamp(overlay?.y ?? 0.5, 0, 1) * 100}%`,
    transform: 'translate(-50%, -50%)',
    maxWidth: stylePreset === 'banner' ? '94%' : '90%',
    color,
    fontSize: `${fontPx}px`,
    fontWeight: overlay?.bold === false ? 500 : 800,
    textAlign: overlay?.align || 'center',
    lineHeight: 1.25,
  };

  switch (stylePreset) {
    case 'glass':
      return {
        ...base,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        padding: '0.28em 0.65em',
        borderRadius: '0.65em',
        border: '1px solid rgba(255,255,255,0.22)',
        boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
        textShadow: 'none',
      };
    case 'neon': {
      const glowColor = color.toLowerCase() === '#ffffff' ? '#ec4899' : color;
      return {
        ...base,
        color: '#ffffff',
        background: 'rgba(9, 13, 22, 0.35)',
        padding: '0.18em 0.5em',
        borderRadius: '0.5em',
        textShadow: `0 0 6px ${glowColor}, 0 0 14px ${glowColor}, 0 2px 4px rgba(0,0,0,0.85)`,
      };
    }
    case 'banner':
      return {
        ...base,
        minWidth: '72%',
        background: 'linear-gradient(90deg, rgba(15,23,42,0.92), rgba(49,46,129,0.90))',
        padding: '0.36em 0.85em',
        borderRadius: '0.55em',
        borderLeft: `4px solid ${color === '#ffffff' ? '#f43f5e' : color}`,
        borderRight: `4px solid ${color === '#ffffff' ? '#f43f5e' : color}`,
        boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
        textShadow: 'none',
      };
    case 'gradient':
      return {
        ...base,
        color: '#ffffff',
        background: 'linear-gradient(135deg, #db2777, #7c3aed, #4f46e5)',
        padding: '0.3em 0.75em',
        borderRadius: '999px',
        border: '1px solid rgba(255,255,255,0.32)',
        boxShadow: '0 5px 16px rgba(124,58,237,0.45)',
        textShadow: '0 1px 2px rgba(0,0,0,0.35)',
      };
    case 'classic':
    default:
      return {
        ...base,
        background: 'transparent',
        padding: '0.1em 0.25em',
        textShadow: '0 2px 6px rgba(0,0,0,0.82), 0 0 2px rgba(0,0,0,0.9)',
      };
  }
}

function wrapCanvasLines(ctx, rawText, maxWidth, maxLines = 4) {
  const paragraphs = String(rawText || '').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) break;
      }
    }
    lines.push(current);
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

/**
 * Draws live Text Overlays onto a 2D Canvas (used during live camera recording & video baking).
 * Returns normalized hit-boxes `[{ id, kind: 'text', x, y, w, h }]`.
 */
export function drawTextOverlaysOnCanvas(ctx, overlays = [], width, height) {
  if (!ctx || !width || !height || !Array.isArray(overlays) || !overlays.length) return [];
  const boxes = [];

  for (const ov of overlays) {
    if (!ov || ov.visible === false) continue;
    if (ov.kind === 'source_post' || ov.kind === 'comment_reply') continue;
    const text = String(ov.text || '').trim();
    if (!text) continue;

    const stylePreset = resolveTextStylePreset(ov);
    const fontPx = overlayFontPx(ov, width);
    const weight = ov.bold === false ? 500 : 800;
    const isRtl = /[\u0600-\u06FF]/.test(text);

    ctx.save();
    ctx.font = `${weight} ${fontPx}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = isRtl ? 'rtl' : 'ltr';

    const maxTextW = Math.round(width * (stylePreset === 'banner' ? 0.84 : 0.82));
    const lines = wrapCanvasLines(ctx, text, maxTextW, 4);
    if (!lines.length) {
      ctx.restore();
      continue;
    }

    let measuredW = 0;
    for (const ln of lines) {
      measuredW = Math.max(measuredW, ctx.measureText(ln).width);
    }

    const lineH = Math.round(fontPx * 1.28);
    const padX = Math.round(fontPx * (stylePreset === 'classic' ? 0.25 : 0.72));
    const padY = Math.round(fontPx * (stylePreset === 'classic' ? 0.16 : 0.38));
    const minBannerW = stylePreset === 'banner' ? Math.round(width * 0.72) : 0;
    const boxW = Math.min(width - 16, Math.max(minBannerW, Math.ceil(measuredW) + padX * 2));
    const boxH = lines.length * lineH + padY * 2;

    const cx = clamp(ov.x ?? 0.5, boxW / (2 * width) + 0.01, 1 - boxW / (2 * width) - 0.01);
    const cy = clamp(ov.y ?? 0.5, boxH / (2 * height) + 0.02, 1 - boxH / (2 * height) - 0.02);
    const left = Math.round(cx * width - boxW / 2);
    const top = Math.round(cy * height - boxH / 2);
    const color = ov.color || '#ffffff';

    if (stylePreset === 'glass') {
      const rad = Math.round(fontPx * 0.6);
      roundedRect(ctx, left, top + 3, boxW, boxH, rad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fill();
      roundedRect(ctx, left, top, boxW, boxH, rad);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = Math.max(1.5, width * 0.0025);
      ctx.stroke();
    } else if (stylePreset === 'banner') {
      const rad = Math.round(fontPx * 0.45);
      roundedRect(ctx, left, top + 4, boxW, boxH, rad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fill();
      const grad = ctx.createLinearGradient(left, top, left + boxW, top);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.94)');
      grad.addColorStop(1, 'rgba(49, 46, 129, 0.92)');
      roundedRect(ctx, left, top, boxW, boxH, rad);
      ctx.fillStyle = grad;
      ctx.fill();
      const accent = color.toLowerCase() === '#ffffff' ? '#f43f5e' : color;
      ctx.fillStyle = accent;
      ctx.fillRect(left, top + 4, 5, Math.max(4, boxH - 8));
      ctx.fillRect(left + boxW - 5, top + 4, 5, Math.max(4, boxH - 8));
    } else if (stylePreset === 'gradient') {
      const rad = Math.round(boxH / 2);
      roundedRect(ctx, left, top + 3, boxW, boxH, rad);
      ctx.fillStyle = 'rgba(79, 70, 229, 0.32)';
      ctx.fill();
      const grad = ctx.createLinearGradient(left, top, left + boxW, top + boxH);
      grad.addColorStop(0, '#db2777');
      grad.addColorStop(0.5, '#7c3aed');
      grad.addColorStop(1, '#4f46e5');
      roundedRect(ctx, left, top, boxW, boxH, rad);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (stylePreset === 'neon') {
      const rad = Math.round(fontPx * 0.45);
      roundedRect(ctx, left, top, boxW, boxH, rad);
      ctx.fillStyle = 'rgba(9, 13, 22, 0.38)';
      ctx.fill();
    }

    const startY = top + padY + lineH / 2;
    for (let i = 0; i < lines.length; i += 1) {
      const ly = startY + i * lineH;
      const lx = Math.round(cx * width);
      if (stylePreset === 'neon') {
        const glowColor = color.toLowerCase() === '#ffffff' ? '#ec4899' : color;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = Math.max(4, Math.round(fontPx * 0.22));
        ctx.globalAlpha = 0.55;
        ctx.strokeText(lines[i], lx, ly);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lines[i], lx, ly);
      } else if (stylePreset === 'classic') {
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.lineWidth = Math.max(3, Math.round(fontPx * 0.14));
        ctx.strokeText(lines[i], lx, ly);
        ctx.fillStyle = color;
        ctx.fillText(lines[i], lx, ly);
      } else {
        ctx.fillStyle = stylePreset === 'gradient' ? '#ffffff' : color;
        ctx.fillText(lines[i], lx, ly);
      }
    }

    ctx.restore();
    boxes.push({
      id: ov.id,
      kind: 'text',
      x: cx,
      y: cy,
      w: boxW / width,
      h: boxH / height,
    });
  }

  return boxes;
}

/**
 * Draws Image Overlays (`PNG` stickers, screenshots, photos) onto a 2D Canvas.
 * `imageMap` is a `Map<id, HTMLImageElement>` or plain object `{ [id]: HTMLImageElement }`.
 * Returns normalized hit-boxes `[{ id, kind: 'image', x, y, w, h }]`.
 */
export function drawImageLayersOnCanvas(ctx, imageLayers = [], imageMap = null, width, height) {
  if (!ctx || !width || !height || !Array.isArray(imageLayers) || !imageLayers.length) return [];
  const boxes = [];

  for (const layer of imageLayers) {
    if (!layer || layer.visible === false) continue;
    const img =
      imageMap instanceof Map
        ? imageMap.get(layer.id) || imageMap.get(layer.url)
        : imageMap?.[layer.id] || imageMap?.[layer.url] || null;
    const iw = img?.naturalWidth || img?.width || 0;
    const ih = img?.naturalHeight || img?.height || 0;
    if (!img || !iw || !ih) continue;

    const scale = clamp(layer.scale ?? 0.36, 0.1, 0.92);
    const opacity = clamp(layer.opacity ?? 1, 0.15, 1);
    const shape = layer.shape || 'rounded';

    let drawW = Math.round(width * scale);
    let drawH = Math.round(drawW * (ih / iw));
    if (shape === 'circle') {
      drawH = drawW;
    } else if (drawH > height * 0.78) {
      drawH = Math.round(height * 0.78);
      drawW = Math.round(drawH * (iw / ih));
    }

    const polaroidPad = shape === 'polaroid' ? Math.max(8, Math.round(drawW * 0.055)) : 0;
    const polaroidBottom = shape === 'polaroid' ? Math.max(20, Math.round(drawW * 0.16)) : 0;
    const totalW = drawW + polaroidPad * 2;
    const totalH = drawH + polaroidPad + polaroidBottom;

    const cx = clamp(layer.x ?? 0.5, totalW / (2 * width) + 0.01, 1 - totalW / (2 * width) - 0.01);
    const cy = clamp(layer.y ?? 0.36, totalH / (2 * height) + 0.01, 1 - totalH / (2 * height) - 0.01);
    const left = Math.round(cx * width - totalW / 2);
    const top = Math.round(cy * height - totalH / 2);

    ctx.save();
    ctx.globalAlpha = opacity;

    if (shape === 'polaroid') {
      roundedRect(ctx, left, top + 5, totalW, totalH, 10);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fill();
      roundedRect(ctx, left, top, totalW, totalH, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.drawImage(img, left + polaroidPad, top + polaroidPad, drawW, drawH);
    } else if (shape === 'circle') {
      const r = drawW / 2;
      const centerX = left + r;
      const centerY = top + r;
      ctx.beginPath();
      ctx.arc(centerX, centerY + 4, r + 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      const coverScale = Math.max(drawW / iw, drawH / ih);
      const sw = drawW / coverScale;
      const sh = drawH / coverScale;
      ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, left, top, drawW, drawH);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = Math.max(2, Math.round(width * 0.004));
      ctx.stroke();
    } else if (shape === 'rounded') {
      const rad = Math.max(10, Math.round(Math.min(drawW, drawH) * 0.08));
      roundedRect(ctx, left, top + 4, drawW, drawH, rad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fill();

      ctx.save();
      roundedRect(ctx, left, top, drawW, drawH, rad);
      ctx.clip();
      ctx.drawImage(img, left, top, drawW, drawH);
      ctx.restore();

      roundedRect(ctx, left, top, drawW, drawH, rad);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = Math.max(1.5, Math.round(width * 0.003));
      ctx.stroke();
    } else {
      // 'free' transparent sticker / PNG logo
      ctx.drawImage(img, left, top, drawW, drawH);
    }

    ctx.restore();
    boxes.push({
      id: layer.id,
      kind: 'image',
      x: cx,
      y: cy,
      w: totalW / width,
      h: totalH / height,
    });
  }

  return boxes;
}

/**
 * Hit-tests normalized pointer `(nx, ny)` against drawn boxes in top-down z-order.
 */
export function hitTestLayerBoxes(boxes = [], nx, ny, pad = 0.03) {
  for (let i = boxes.length - 1; i >= 0; i -= 1) {
    const b = boxes[i];
    if (
      Math.abs(nx - b.x) <= b.w / 2 + pad &&
      Math.abs(ny - b.y) <= b.h / 2 + pad
    ) {
      return b;
    }
  }
  return null;
}

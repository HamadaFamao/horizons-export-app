/**
 * Video Comment Composition & Creator Comment-Reply Sticker Engine.
 * Powers real-time PiP / Split-Screen video comments and interactive creator comment replies
 * across live camera recording (`MusicRecorder`), studio preview (`StudioPreview`),
 * canvas baking (`aiVideoRenderer`), and interactive feed playback (`VideoPostPlayer`).
 */

export const COMPOSITION_LAYOUTS = [
  { id: 'pip-tr', labelKey: 'studio_ai.composition.pip_tr', fallbackLabel: 'أعلى اليمين', icon: '↗️' },
  { id: 'pip-tl', labelKey: 'studio_ai.composition.pip_tl', fallbackLabel: 'أعلى اليسار', icon: '↖️' },
  { id: 'pip-br', labelKey: 'studio_ai.composition.pip_br', fallbackLabel: 'أسفل اليمين', icon: '↘️' },
  { id: 'pip-bl', labelKey: 'studio_ai.composition.pip_bl', fallbackLabel: 'أسفل اليسار', icon: '↙️' },
  { id: 'split-top', labelKey: 'studio_ai.composition.split_top', fallbackLabel: 'انقسام علوي', icon: '⬆️' },
  { id: 'split-side', labelKey: 'studio_ai.composition.split_side', fallbackLabel: 'جنباً إلى جنب', icon: '↔️' },
];

export const COMPOSITION_SIZES = [
  { id: 'sm', labelKey: 'studio_ai.composition.size_sm', fallbackLabel: 'صغير S', widthFrac: 0.25 },
  { id: 'md', labelKey: 'studio_ai.composition.size_md', fallbackLabel: 'متوسط M', widthFrac: 0.34 },
  { id: 'lg', labelKey: 'studio_ai.composition.size_lg', fallbackLabel: 'كبير L', widthFrac: 0.44 },
];

export const DEFAULT_COMPOSITION_CONFIG = {
  layout: 'pip-tr',
  size: 'md',
  scale: null,
  customX: null,
  customY: null,
  sourceMuted: false,
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Resolves normalized rectangle `{ rx, ry, rw, rh, x, y, w, h, isSplit }` in [0..1] canvas coordinates.
 * `rx, ry` = top-left; `x, y` = center; `rw/w, rh/h` = width/height fraction.
 */
export function resolveCompositionBox(config = DEFAULT_COMPOSITION_CONFIG, aspectRatio = '9:16') {
  const layout = config?.layout || 'pip-tr';
  const sizeObj = COMPOSITION_SIZES.find((s) => s.id === config?.size) || COMPOSITION_SIZES[1];
  const customScale = Number(config?.scale);
  const hasCustomScale = Number.isFinite(customScale) && customScale > 0.08;

  if (layout === 'split-top') {
    const rw = 1;
    const rh = hasCustomScale ? clamp(customScale, 0.25, 0.68) : 0.44;
    const rx = 0;
    const ry = 0;
    return { rx, ry, rw, rh, x: 0.5, y: rh / 2, w: rw, h: rh, isSplit: true, layout };
  }

  if (layout === 'split-side') {
    const rw = hasCustomScale ? clamp(customScale, 0.28, 0.68) : 0.48;
    const rh = 0.72;
    const rx = 0.02;
    const ry = 0.11;
    return { rx, ry, rw, rh, x: rx + rw / 2, y: ry + rh / 2, w: rw, h: rh, isSplit: true, layout };
  }

  const isLandscape = aspectRatio === '16:9';
  const baseWidthFrac = hasCustomScale
    ? clamp(customScale, 0.16, 0.86)
    : sizeObj.widthFrac;
  const rw = isLandscape ? clamp(baseWidthFrac * 0.82, 0.15, 0.65) : baseWidthFrac;
  const rh = isLandscape ? clamp(rw * 1.15, 0.18, 0.76) : clamp(rw * 0.96, 0.16, 0.78);

  const marginX = 0.045;
  const topMarginY = 0.095;
  const bottomSafeMaxY = 0.73; // Stays clear of bottom author bar & mobile footer

  let defaultX = 1 - marginX - rw / 2;
  let defaultY = topMarginY + rh / 2;

  if (layout === 'pip-tl') {
    defaultX = marginX + rw / 2;
    defaultY = topMarginY + rh / 2;
  } else if (layout === 'pip-br') {
    defaultX = 1 - marginX - rw / 2;
    defaultY = bottomSafeMaxY - rh / 2;
  } else if (layout === 'pip-bl') {
    defaultX = marginX + rw / 2;
    defaultY = bottomSafeMaxY - rh / 2;
  }

  const cx = Number.isFinite(config?.customX)
    ? clamp(config.customX, rw / 2 + 0.02, 1 - rw / 2 - 0.02)
    : defaultX;
  const cy = Number.isFinite(config?.customY)
    ? clamp(config.customY, rh / 2 + 0.05, 0.84 - rh / 2)
    : defaultY;

  const rx = cx - rw / 2;
  const ry = cy - rh / 2;

  return {
    rx,
    ry,
    rw,
    rh,
    x: Number(cx.toFixed(4)),
    y: Number(cy.toFixed(4)),
    w: Number(rw.toFixed(4)),
    h: Number(rh.toFixed(4)),
    isSplit: false,
    layout,
  };
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverMedia(ctx, media, dx, dy, dw, dh) {
  const mw = media?.videoWidth || media?.naturalWidth || 0;
  const mh = media?.videoHeight || media?.naturalHeight || 0;
  if (!mw || !mh) return false;

  const scale = Math.max(dw / mw, dh / mh);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (mw - sw) / 2;
  const sy = (mh - sh) / 2;
  ctx.drawImage(media, sx, sy, sw, sh, dx, dy, dw, dh);
  return true;
}

/**
 * Draws the imported source video (for a Video Comment) onto the canvas.
 */
export function drawSourceVideoComposition(
  ctx,
  sourceMedia,
  fallbackImg,
  width,
  height,
  config = DEFAULT_COMPOSITION_CONFIG,
  meta = {}
) {
  if (!ctx || !width || !height) return null;
  const aspectRatio = width > height ? '16:9' : width === height ? '1:1' : '9:16';
  const box = resolveCompositionBox(config, aspectRatio);

  const px = Math.round(box.rx * width);
  const py = Math.round(box.ry * height);
  const pw = Math.round(box.rw * width);
  const ph = Math.round(box.rh * height);
  const radius = box.isSplit && box.layout === 'split-top' ? 0 : Math.round(Math.min(pw, ph) * 0.08);

  ctx.save();

  // Fast GPU-friendly drop shadow (avoids per-frame CPU shadowBlur on mobile)
  if (!box.isSplit || box.layout === 'split-side') {
    ctx.save();
    roundedRectPath(ctx, px, py + 5, pw, ph + 2, radius + 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();
    roundedRectPath(ctx, px, py, pw, ph, radius);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.restore();
  }

  roundedRectPath(ctx, px, py, pw, ph, radius);
  ctx.clip();

  ctx.fillStyle = '#090d16';
  ctx.fillRect(px, py, pw, ph);

  const drewLive = drawCoverMedia(ctx, sourceMedia, px, py, pw, ph);
  if (!drewLive && fallbackImg) {
    drawCoverMedia(ctx, fallbackImg, px, py, pw, ph);
  }

  // Subtle bottom gradient inside PiP for attribution readability
  const gradH = Math.min(ph * 0.36, 56);
  const grad = ctx.createLinearGradient(0, py + ph - gradH, 0, py + ph);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py + ph - gradH, pw, gradH);

  const authorLabel = String(meta?.authorName || '').trim();
  if (authorLabel) {
    const fontPx = clamp(Math.round(pw * 0.072), 11, 18);
    ctx.font = `700 ${fontPx}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    const tagText = `@${authorLabel.slice(0, 18)} ↗`;
    ctx.fillText(tagText, px + 10, py + ph - 8, pw - 20);
  }

  ctx.restore();

  // Crisp glowing frame border
  ctx.save();
  if (box.isSplit && box.layout === 'split-top') {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, py + ph);
    ctx.lineTo(width, py + ph);
    ctx.stroke();
  } else {
    roundedRectPath(ctx, px, py, pw, ph, radius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(2, Math.round(width * 0.0035));
    ctx.stroke();
  }
  ctx.restore();

  return box;
}

function wrapStickerText(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

/**
 * Draws the Creator Reply-to-Comment Sticker onto the recording/baking canvas.
 * Returns normalized `{ x, y, w, h }` for hit-target alignment.
 */
export function drawReplyCommentStickerOnCanvas(ctx, sticker, avatarImg, width, height) {
  if (!ctx || !sticker || !sticker.commentText) return null;

  const isRtl = /[\u0600-\u06FF]/.test(String(sticker.commentText || sticker.authorName || ''));
  const cardW = Math.round(clamp(width * (sticker.scale || 0.72), width * 0.48, width * 0.86));
  const padX = Math.round(cardW * 0.055);
  const padY = Math.round(cardW * 0.045);
  const headerFont = clamp(Math.round(width * 0.025), 12, 18);
  const bodyFont = clamp(Math.round(width * 0.032), 14, 23);
  const lineH = Math.round(bodyFont * 1.36);

  ctx.save();
  ctx.font = `700 ${bodyFont}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
  const lines = wrapStickerText(ctx, sticker.commentText, cardW - padX * 2 - 8, 3);
  const avatarSize = Math.round(headerFont * 1.9);
  const cardH = padY * 2 + avatarSize + 10 + Math.max(1, lines.length) * lineH + 6;

  const cx = clamp(Number.isFinite(sticker.x) ? sticker.x : 0.5, cardW / (2 * width) + 0.03, 1 - cardW / (2 * width) - 0.03);
  const cy = clamp(Number.isFinite(sticker.y) ? sticker.y : 0.22, cardH / (2 * height) + 0.07, 0.75 - cardH / (2 * height));

  const left = Math.round(cx * width - cardW / 2);
  const top = Math.round(cy * height - cardH / 2);
  const radius = Math.round(Math.min(24, cardW * 0.055));

  // Fast GPU-friendly drop shadow + white/glass reply card
  ctx.save();
  roundedRectPath(ctx, left, top + 6, cardW, cardH + 2, radius + 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fill();
  roundedRectPath(ctx, left, top, cardW, cardH, radius);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.restore();

  // Accent top-left / top-right pill border
  roundedRectPath(ctx, left, top, cardW, cardH, radius);
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.38)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header row: Avatar + "Replying to @author"
  const headerY = top + padY + avatarSize / 2;
  const avatarCenterX = isRtl ? left + cardW - padX - avatarSize / 2 : left + padX + avatarSize / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCenterX, headerY, avatarSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg && (avatarImg.naturalWidth || avatarImg.width)) {
    drawCoverMedia(ctx, avatarImg, avatarCenterX - avatarSize / 2, headerY - avatarSize / 2, avatarSize, avatarSize);
  } else {
    ctx.fillStyle = '#6366f1';
    ctx.fillRect(avatarCenterX - avatarSize / 2, headerY - avatarSize / 2, avatarSize, avatarSize);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(avatarSize * 0.5)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(sticker.authorName || 'U').trim().charAt(0).toUpperCase(), avatarCenterX, headerY);
  }
  ctx.restore();

  ctx.font = `700 ${headerFont}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
  ctx.fillStyle = '#6366f1';
  ctx.textBaseline = 'middle';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  const headerTextX = isRtl
    ? avatarCenterX - avatarSize / 2 - 8
    : avatarCenterX + avatarSize / 2 + 8;
  const replyHeader = isRtl
    ? `الرد على تعليق ${sticker.authorName || 'مستخدم'} ↗`
    : `Reply to ${sticker.authorName || 'User'} ↗`;
  ctx.fillText(replyHeader, headerTextX, headerY, cardW - padX * 2 - avatarSize - 14);

  // Comment body
  ctx.font = `700 ${bodyFont}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
  ctx.fillStyle = '#0f172a';
  ctx.textBaseline = 'top';
  const bodyStartX = isRtl ? left + cardW - padX : left + padX;
  const bodyStartY = top + padY + avatarSize + 8;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, bodyStartX, bodyStartY + idx * lineH, cardW - padX * 2);
  });

  ctx.restore();

  return {
    x: Number(cx.toFixed(4)),
    y: Number(cy.toFixed(4)),
    w: Number((cardW / width).toFixed(4)),
    h: Number((cardH / height).toFixed(4)),
  };
}

/**
 * Builds the persisted interactive `source_post` overlay entry stored in `posts.text_overlays`.
 */
export function buildSourcePostOverlay(sourcePost, compositionConfig = DEFAULT_COMPOSITION_CONFIG, aspectRatio = '9:16') {
  if (!sourcePost?.id) return null;
  const box = resolveCompositionBox(compositionConfig, aspectRatio);
  const authorName =
    sourcePost.author?.name ||
    sourcePost.author_name ||
    sourcePost.user?.name ||
    'Famo';
  const authorAvatar =
    sourcePost.author?.avatar_url ||
    sourcePost.author_avatar ||
    sourcePost.user?.avatar_url ||
    '';

  return {
    id: `src-post-${sourcePost.id}`,
    kind: 'source_post',
    text: `@${String(authorName).slice(0, 40)}`,
    targetPostId: Number(sourcePost.id),
    authorName: String(authorName).slice(0, 60),
    authorAvatar: String(authorAvatar || '').slice(0, 400),
    thumbnailUrl: String(sourcePost.thumbnail_url || '').slice(0, 400),
    layout: box.layout,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    color: '#ffffff',
    size: 'md',
  };
}

/**
 * Builds the persisted interactive `comment_reply` overlay entry stored in `posts.text_overlays`.
 */
export function buildCommentReplyOverlay(replyComment, stickerPos = {}) {
  if (!replyComment?.postId || !replyComment?.commentId) return null;
  const cleanComment = String(replyComment.commentText || '').trim().slice(0, 180);
  const cleanAuthor = String(replyComment.authorName || 'User').trim().slice(0, 60);

  return {
    id: `reply-cmt-${replyComment.commentId}`,
    kind: 'comment_reply',
    text: cleanComment || `@${cleanAuthor}`,
    targetPostId: Number(replyComment.postId),
    targetCommentId: String(replyComment.commentId),
    authorName: cleanAuthor,
    authorAvatar: String(replyComment.authorAvatar || '').slice(0, 400),
    commentText: cleanComment,
    x: clamp(Number.isFinite(stickerPos.x) ? stickerPos.x : 0.5, 0.12, 0.88),
    y: clamp(Number.isFinite(stickerPos.y) ? stickerPos.y : 0.22, 0.1, 0.78),
    w: clamp(Number.isFinite(stickerPos.w) ? stickerPos.w : 0.72, 0.35, 0.9),
    h: clamp(Number.isFinite(stickerPos.h) ? stickerPos.h : 0.18, 0.1, 0.45),
    bakedInVideo: Boolean(stickerPos.bakedInVideo),
    color: '#ffffff',
    size: 'md',
  };
}

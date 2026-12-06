import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ImagePlus,
  Loader2,
  Move,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TEXT_OVERLAY_COLORS,
  TEXT_OVERLAY_FONTS,
  TEXT_OVERLAY_TEMPLATES,
  getTextOverlayFontFamily,
  uploadBroadcastOverlayMedia,
} from '@/lib/broadcastOverlays';

export default function LiveStudioOverlaysPanel({
  userId,
  overlays,
  saving,
  error,
  onSave,
  onClose,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [tab, setTab] = useState('media');
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState('');
  const fileRef = useRef(null);

  const media = overlays?.media_layer || null;
  const textLayer = overlays?.text_layer || null;

  const [templateId, setTemplateId] = useState(textLayer?.templateId || 'chat_bubble');
  const [fontId, setFontId] = useState(textLayer?.fontId || 'cairo');
  const [textColor, setTextColor] = useState(textLayer?.textColor || '#ffffff');
  const [title, setTitle] = useState(textLayer?.title || '');
  const [subtitle, setSubtitle] = useState(textLayer?.subtitle || '');
  const [scale, setScale] = useState(Number(textLayer?.scale || 1));
  const [padY, setPadY] = useState(Number(textLayer?.padY ?? 6));

  useEffect(() => {
    if (textLayer) {
      setTemplateId(textLayer.templateId || 'chat_bubble');
      setFontId(textLayer.fontId || 'cairo');
      setTextColor(textLayer.textColor || '#ffffff');
      setTitle(textLayer.title || '');
      setSubtitle(textLayer.subtitle || '');
      setScale(Number(textLayer.scale || 1));
      setPadY(Number(textLayer.padY ?? 6));
    }
  }, [
    textLayer?.templateId,
    textLayer?.fontId,
    textLayer?.textColor,
    textLayer?.title,
    textLayer?.subtitle,
    textLayer?.scale,
    textLayer?.padY,
  ]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    setLocalError('');
    try {
      const uploaded = await uploadBroadcastOverlayMedia(userId, file);
      await onSave({
        media_layer: {
          ...uploaded,
          x: media?.x ?? 0.5,
          y: media?.y ?? 0.34,
          widthPct: media?.widthPct ?? 38,
          opacity: media?.opacity ?? 1,
          muted: true,
          loop: true,
          paused: false,
        },
      });
    } catch (err) {
      setLocalError(String(err?.message || (isAr ? 'تعذر رفع الملف' : 'Failed to upload file')));
    } finally {
      setUploading(false);
    }
  };

  const applyTextOverlay = async (e) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setLocalError(isAr ? 'اكتب النص الرئيسي أولاً' : 'Enter a title first');
      return;
    }
    setLocalError('');
    await onSave({
      text_layer: {
        templateId,
        fontId,
        textColor,
        title: cleanTitle,
        subtitle: subtitle.trim(),
        x: textLayer?.x ?? 0.5,
        y: textLayer?.y ?? 0.22,
        scale: Number(scale || 1),
        padY: Number(padY ?? 6),
      },
    });
  };

  const activeTemplate = TEXT_OVERLAY_TEMPLATES.find((tpl) => tpl.id === templateId) || TEXT_OVERLAY_TEMPLATES[0];

  return (
    <div className="live-overlays-panel" data-testid="live-studio-overlays-panel">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white m-0">
            {isAr ? 'طبقات شاشة البث' : 'Broadcast Screen Overlays'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isAr
              ? 'اسحب أي طبقة أو بطاقة الاستطلاع على الشاشة، أو استخدم الإصبعين (فتح وضم) للتحكم في الحجم.'
              : 'Drag overlays or Poll on screen, or pinch with two fingers to resize on mobile.'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        )}
      </div>

      <div className="live-overlays-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'media'}
          data-tab="media"
          className="live-overlays-tab"
          onClick={() => {
            setLocalError('');
            setTab('media');
          }}
        >
          <ImagePlus size={15} />
          <span>{isAr ? 'صورة / فيديو على الشاشة' : 'Media Layer'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          data-tab="text"
          className="live-overlays-tab"
          onClick={() => {
            setLocalError('');
            setTab('text');
          }}
        >
          <Type size={15} />
          <span>{isAr ? 'نص ثابت وقوالب' : 'Fixed Text'}</span>
        </button>
      </div>

      {(localError || error) && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 my-2 font-semibold">
          {localError || error}
        </p>
      )}

      {tab === 'media' && (
        <div className="space-y-3 mt-3">
          <input
            ref={fileRef}
            type="file"
            data-testid="overlay-media-file-input"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            disabled={uploading || saving}
            onClick={() => fileRef.current?.click()}
            className="live-overlays-upload-btn"
          >
            {uploading ? <Loader2 size={16} className="live-spin" /> : <Upload size={16} />}
            <span>
              {uploading
                ? isAr
                  ? 'جارٍ رفع الملف...'
                  : 'Uploading...'
                : media
                  ? isAr
                    ? 'استبدال الصورة أو الفيديو'
                    : 'Replace Image or Video'
                  : isAr
                    ? 'رفع صورة أو فيديو على الشاشة'
                    : 'Upload Image or Video'}
            </span>
          </button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">
            {isAr
              ? 'يدعم الصور (PNG, JPG, WebP حتى 15MB) والفيديو (MP4, WebM حتى 100MB). اسحب زاوية الطبقة أو استخدم إصبعين (فتح وضم) على الموبايل لتغيير الحجم.'
              : 'Supports images (up to 15MB) and videos (up to 100MB). Pinch with two fingers on mobile or drag the corner handle to resize.'}
          </p>

          {media && (
            <div className="live-overlays-card space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold truncate">
                  {media.kind === 'video' ? (isAr ? '🎬 فيديو نشط' : '🎬 Active Video') : isAr ? '🖼️ صورة نشطة' : '🖼️ Active Image'}
                  {media.name ? ` · ${media.name}` : ''}
                </span>
                <span className="inline-flex items-center gap-1 text-sky-500 font-semibold">
                  <Move size={12} />
                  {isAr ? 'سحب + فتح وضم' : 'Drag & Pinch'}
                </span>
              </div>

              <label className="block text-xs font-semibold">
                <div className="flex justify-between mb-1">
                  <span>{isAr ? 'حجم العرض على الشاشة' : 'Width on screen'}</span>
                  <span>{Math.round(Number(media.widthPct || 38))}%</span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={75}
                  step={2}
                  value={Number(media.widthPct || 38)}
                  onChange={(e) =>
                    void onSave({
                      media_layer: { ...media, widthPct: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </label>

              <label className="block text-xs font-semibold">
                <div className="flex justify-between mb-1">
                  <span>{isAr ? 'الشفافية' : 'Opacity'}</span>
                  <span>{Math.round(Number(media.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1}
                  step={0.05}
                  value={Number(media.opacity ?? 1)}
                  onChange={(e) =>
                    void onSave({
                      media_layer: { ...media, opacity: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                {media.kind === 'video' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void onSave({
                        media_layer: { ...media, paused: !media.paused },
                      })
                    }
                    className="live-overlays-chip-btn"
                  >
                    {media.paused ? <Play size={14} /> : <Pause size={14} />}
                    <span>{media.paused ? (isAr ? 'تشغيل الفيديو' : 'Play Video') : isAr ? 'إيقاف مؤقت' : 'Pause Video'}</span>
                  </button>
                )}
                {media.kind === 'video' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void onSave({
                        media_layer: { ...media, muted: media.muted === false },
                      })
                    }
                    className="live-overlays-chip-btn"
                  >
                    {media.muted !== false ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    <span>{media.muted !== false ? (isAr ? 'تشغيل صوت الفيديو' : 'Unmute Video') : isAr ? 'كتم الصوت' : 'Mute Video'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void onSave({
                      media_layer: { ...media, x: 0.5, y: 0.34 },
                    })
                  }
                  className="live-overlays-chip-btn"
                >
                  <RotateCcw size={14} />
                  <span>{isAr ? 'توسيط' : 'Center'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  data-danger="true"
                  onClick={() => void onSave({ media_layer: null })}
                  className="live-overlays-chip-btn"
                >
                  <Trash2 size={14} />
                  <span>{isAr ? 'حذف الوسائط' : 'Remove'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'text' && (
        <form onSubmit={applyTextOverlay} className="space-y-3 mt-3">
          <div className="live-overlays-preview-box">
            <div
              className="live-studio-text-card live-overlays-preview-card"
              data-template={templateId}
              style={{
                fontFamily: getTextOverlayFontFamily(fontId),
                color: textColor,
                paddingTop: `${padY}px`,
                paddingBottom: `${padY}px`,
              }}
            >
              <div className="live-studio-text-content">
                <strong className="live-studio-text-title">
                  {title.trim() || (isAr ? activeTemplate.sampleAr : activeTemplate.sampleEn)}
                </strong>
                {subtitle.trim() && <span className="live-studio-text-sub">{subtitle.trim()}</span>}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold mb-1.5">
              {isAr ? 'اختر القالب / الستايل' : 'Choose Template'}
            </span>
            <div className="live-overlays-template-grid">
              {TEXT_OVERLAY_TEMPLATES.map((tpl) => {
                const selected = templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-template={tpl.id}
                    data-selected={selected ? 'true' : 'false'}
                    className="live-overlays-template-option"
                    onClick={() => {
                      setTemplateId(tpl.id);
                      if (!title.trim()) {
                        setTitle(isAr ? tpl.sampleAr : tpl.sampleEn);
                      }
                    }}
                  >
                    <span className="live-overlays-template-badge" data-template={tpl.id}>
                      {isAr ? tpl.labelAr : tpl.labelEn}
                    </span>
                    {selected && <Check size={13} className="text-sky-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold mb-1.5">
              {isAr ? 'اختر خط الكتابة' : 'Font Style'}
            </span>
            <div className="live-overlays-font-grid">
              {TEXT_OVERLAY_FONTS.map((f) => {
                const selected = fontId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-font={f.id}
                    data-selected={selected ? 'true' : 'false'}
                    className="live-overlays-font-option"
                    style={{ fontFamily: f.fontFamily }}
                    onClick={() => setFontId(f.id)}
                  >
                    <span>{isAr ? f.labelAr : f.labelEn}</span>
                    {selected && <Check size={12} className="text-sky-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold mb-1.5">
              {isAr ? 'لون النص' : 'Text Color'}
            </span>
            <div className="live-overlays-color-row">
              {TEXT_OVERLAY_COLORS.map((hex) => {
                const selected = textColor.toLowerCase() === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    data-color={hex}
                    data-selected={selected ? 'true' : 'false'}
                    aria-label={hex}
                    className="live-overlays-color-swatch"
                    style={{ backgroundColor: hex }}
                    onClick={() => setTextColor(hex)}
                  >
                    {selected && (
                      <Check
                        size={12}
                        strokeWidth={3}
                        className={hex === '#ffffff' || hex === '#fef08a' || hex === '#4ade80' ? 'text-slate-950' : 'text-white'}
                      />
                    )}
                  </button>
                );
              })}
              <label className="live-overlays-custom-color">
                <Palette size={13} />
                <span>{isAr ? 'مخصص' : 'Custom'}</span>
                <input
                  type="color"
                  data-testid="overlay-text-color-input"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <label className="block text-xs font-bold">
            <span className="block mb-1">{isAr ? 'النص الرئيسي على الشاشة' : 'Primary Text'}</span>
            <input
              type="text"
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isAr ? 'مثلاً: اسألني أي سؤال أو تحدي الآن!' : 'e.g. Ask me anything live!'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </label>

          <label className="block text-xs font-bold">
            <span className="block mb-1">{isAr ? 'وصف فرعي اختياري' : 'Optional Subtitle'}</span>
            <input
              type="text"
              maxLength={180}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder={isAr ? 'مثلاً: شروط المسابقة أو موعد البث القادم' : 'Optional subtitle or details'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </label>

          <label className="block text-xs font-semibold">
            <div className="flex justify-between mb-1">
              <span>{isAr ? 'حجم النص' : 'Text Size'}</span>
              <span>{Math.round(scale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.65}
              max={1.45}
              step={0.05}
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <label className="block text-xs font-semibold">
            <div className="flex justify-between mb-1">
              <span>{isAr ? 'سُمك الشريط (الارتفاع)' : 'Bar Thickness'}</span>
              <span>{Math.round(padY)}px</span>
            </div>
            <input
              type="range"
              data-testid="overlay-text-thickness-slider"
              min={1}
              max={18}
              step={1}
              value={padY}
              onChange={(e) => setPadY(Number(e.target.value))}
              className="w-full"
            />
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="live-overlays-primary-btn"
            >
              {saving ? (
                <Loader2 size={15} className="live-spin" />
              ) : (
                <Check size={15} />
              )}
              <span>
                {textLayer
                  ? isAr
                    ? 'تحديث النص على الشاشة'
                    : 'Update Text Overlay'
                  : isAr
                    ? 'إظهار النص على الشاشة'
                    : 'Show Text on Screen'}
              </span>
            </button>

            {textLayer && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void onSave({
                      text_layer: { ...textLayer, x: 0.5, y: 0.22 },
                    })
                  }
                  className="live-overlays-chip-btn"
                >
                  <RotateCcw size={14} />
                  <span>{isAr ? 'توسيط' : 'Center'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  data-danger="true"
                  onClick={() => {
                    setTitle('');
                    setSubtitle('');
                    void onSave({ text_layer: null });
                  }}
                  className="live-overlays-chip-btn"
                >
                  <Trash2 size={14} />
                  <span>{isAr ? 'مسح النص' : 'Clear'}</span>
                </button>
              </>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

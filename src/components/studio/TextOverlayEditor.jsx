import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OVERLAY_COLORS } from '@/lib/postFilters';
import { MAX_TEXT_OVERLAYS } from '@/lib/studioService';

const POSITIONS = [
  { id: 'top', y: 0.15, Icon: ArrowUpToLine, labelKey: 'studio.text.pos_top', fallback: 'Top' },
  { id: 'middle', y: 0.5, Icon: AlignVerticalJustifyCenter, labelKey: 'studio.text.pos_middle', fallback: 'Center' },
  { id: 'bottom', y: 0.82, Icon: ArrowDownToLine, labelKey: 'studio.text.pos_bottom', fallback: 'Bottom' },
];

const TextOverlayEditor = ({ overlays, selectedId, onSelect, onChange }) => {
  const { t } = useTranslation();
  const selected = overlays.find((o) => o.id === selectedId) || null;

  const update = (id, patch) => onChange(overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)));

  const add = () => {
    if (overlays.length >= MAX_TEXT_OVERLAYS) return;
    const id = `ov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const next = { id, text: '', x: 0.5, y: 0.5, size: 0.07, color: '#ffffff', bold: true, bg: false };
    onChange([...overlays, next]);
    onSelect(id);
  };

  const remove = (id) => {
    onChange(overlays.filter((o) => o.id !== id));
    onSelect(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={add} disabled={overlays.length >= MAX_TEXT_OVERLAYS}>
          <Plus className="me-1 h-4 w-4" aria-hidden="true" />
          {t('studio.text.add', 'Add text')}
        </Button>
        {overlays.map((overlay, index) => (
          <button
            key={overlay.id}
            type="button"
            onClick={() => onSelect(overlay.id)}
            aria-pressed={overlay.id === selectedId}
            className={`max-w-[9rem] truncate rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              overlay.id === selectedId
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : 'border-gray-200 bg-white text-gray-700'
            }`}
          >
            {overlay.text || `${t('studio.text.placeholder', 'Text')} ${index + 1}`}
          </button>
        ))}
      </div>

      {!selected && (
        <p className="text-xs text-gray-500">
          {t('studio.text.hint', 'Add up to 6 text overlays and drag them directly on the preview.')}
        </p>
      )}

      {selected && (
        <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/70 p-3">
          <div className="space-y-1">
            <label htmlFor="studio-overlay-text" className="text-xs font-semibold text-gray-700">
              {t('studio.text.label', 'Overlay text')}
            </label>
            <Input
              id="studio-overlay-text"
              value={selected.text}
              maxLength={120}
              placeholder={t('studio.text.placeholder', 'Type something…')}
              onChange={(event) => update(selected.id, { text: event.target.value })}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="studio-overlay-size" className="text-xs font-semibold text-gray-700">
              {t('studio.text.size', 'Size')}
            </label>
            <input
              id="studio-overlay-size"
              type="range"
              min={0.03}
              max={0.15}
              step={0.005}
              value={selected.size}
              onChange={(event) => update(selected.id, { size: Number(event.target.value) })}
              className="w-full accent-rose-500"
            />
          </div>

          <div className="space-y-1">
            <span className="text-xs font-semibold text-gray-700">{t('studio.text.color', 'Color')}</span>
            <div role="radiogroup" aria-label={t('studio.text.color', 'Color')} className="flex flex-wrap gap-2">
              {OVERLAY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={selected.color === color}
                  aria-label={color}
                  onClick={() => update(selected.id, { color })}
                  className={`h-7 w-7 rounded-full border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                    selected.color === color ? 'border-rose-500 ring-2 ring-rose-500/40' : 'border-gray-300'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {POSITIONS.map(({ id, y, Icon, labelKey, fallback }) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => update(selected.id, { x: 0.5, y })}
                aria-label={t(labelKey, fallback)}
                title={t(labelKey, fallback)}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant={selected.bold === false ? 'secondary' : 'default'}
              aria-pressed={selected.bold !== false}
              aria-label={t('studio.text.bold', 'Bold')}
              title={t('studio.text.bold', 'Bold')}
              onClick={() => update(selected.id, { bold: selected.bold === false })}
            >
              <Bold className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={selected.bg ? 'default' : 'secondary'}
              aria-pressed={Boolean(selected.bg)}
              aria-label={t('studio.text.background', 'Background highlight')}
              title={t('studio.text.background', 'Background highlight')}
              onClick={() => update(selected.id, { bg: !selected.bg })}
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="ms-auto"
              onClick={() => remove(selected.id)}
              aria-label={t('studio.text.delete', 'Delete text')}
              title={t('studio.text.delete', 'Delete text')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <p className="text-xs text-gray-500">
            {t('studio.text.drag_hint', 'Tip: drag text directly on the preview to position it anywhere.')}
          </p>
        </div>
      )}
    </div>
  );
};

export default TextOverlayEditor;

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import MediaViewer from '@/components/MediaViewer';

export default function ProfileMediaGrid({ items }) {
  const { t } = useTranslation();
  const [album, setAlbum] = useState('all');
  const [selected, setSelected] = useState(null);

  const albums = useMemo(
    () => [
      ...new Map(
        items
          .filter((item) => item.album_id)
          .map((item) => [item.album_id, item.album_name || t('s1.media_grid.album_default')])
      ).entries(),
    ],
    [items, t]
  );

  const activeAlbum = albums.some(([id]) => String(id) === album) ? album : 'all';
  const visible =
    activeAlbum === 'all'
      ? items
      : items.filter((item) => String(item.album_id) === activeAlbum);

  return (
    <>
      {albums.length > 0 && (
        <label className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm mb-4 font-medium">
          {t('s1.media_grid.album_label')}
          <select
            aria-label={t('s1.media_grid.album_label')}
            className="border border-slate-200 bg-white rounded-xl p-3 min-w-0 max-w-full sm:flex-1 focus-visible:outline-violet-500"
            value={activeAlbum}
            onChange={(event) => {
              setAlbum(event.target.value);
              setSelected(null);
            }}
          >
            <option value="all">{t('s1.media_grid.all_media')}</option>
            {albums.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
        {visible.map((item, index) => (
          <button
            key={item.id || `${item.url}-${index}`}
            className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-slate-100 focus-visible:ring-2 focus-visible:ring-violet-500"
            onClick={() => setSelected(index)}
            aria-label={
              item.type === 'video'
                ? t('s1.media_grid.open_video_aria', { index: index + 1 })
                : t('s1.media_grid.open_photo_aria', { index: index + 1 })
            }
          >
            {item.type === 'video' ? (
              <>
                <video
                  src={item.url}
                  poster={item.poster}
                  muted
                  preload="none"
                  playsInline
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center text-white bg-slate-900/30">
                  <Play size={30} />
                </span>
              </>
            ) : (
              <img
                src={item.url}
                alt={item.title || t('s1.media_grid.photo_alt', { index: index + 1 })}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            )}
          </button>
        ))}
      </div>
      <MediaViewer
        rememberLast
        items={visible}
        index={selected}
        onIndexChange={setSelected}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

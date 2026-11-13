import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { VisualAreaDraft } from '@/lib/visualAreaDraft';
import { visualAreaRequest, attachAreaUsage } from '@/lib/visualAreaApi';
import {
  visualAdmin,
  resolveVisualImages,
  uploadVisual,
  getVisualLocation,
} from '@/lib/visualContentApi';
import {
  newVisual,
  VISUAL_TYPES,
  getVisualTypeLabel,
  localDateInput,
} from '@/lib/visualContent';
import { VISUAL_SIZES, moveVisual, orderedDraft, layoutItems } from '@/lib/visualLayout';
import { visualArea } from '@/lib/visualManagementView';
import VisualLayoutCanvas from './VisualLayoutCanvas';
import './visual-manager.css';
import './visual-layout.css';

const Field = ({ label, children }) => (
  <label>
    <span>{label}</span>
    {children}
  </label>
);

const AREA_ERROR_KEYS = {
  visual_area_stale: 's1.visual_workspace.err_area_stale',
  visual_area_conflict: 's1.visual_workspace.err_area_conflict',
  visual_area_preview_required: 's1.visual_workspace.err_preview_required',
  visual_area_shared_confirmation: 's1.visual_workspace.err_shared_confirmation',
  visual_area_membership: 's1.visual_workspace.err_membership',
  visual_invalid_content: 's1.visual_workspace.err_invalid_content',
  visual_invalid_schedule: 's1.visual_workspace.err_invalid_schedule',
  visual_area_missing: 's1.visual_workspace.err_area_missing',
};

const SIZE_KEYS = {
  small: 's1.visual_workspace.size_small',
  medium: 's1.visual_workspace.size_medium',
  large: 's1.visual_workspace.size_large',
  wide: 's1.visual_workspace.size_wide',
  hero: 's1.visual_workspace.size_hero',
  portrait: 's1.visual_workspace.size_portrait',
};

const FIELD_LABEL_KEYS = {
  title: 's1.visual_workspace.field_title',
  title_ar: 's1.visual_workspace.field_title_ar',
  description: 's1.visual_workspace.field_description',
  description_ar: 's1.visual_workspace.field_description_ar',
  alt: 's1.visual_workspace.field_alt',
  destination: 's1.visual_workspace.field_destination',
  cta: 's1.visual_workspace.field_cta',
  cta_ar: 's1.visual_workspace.field_cta_ar',
};

const AREA_NAME_KEYS = {
  home: 's1.visual_workspace.area_home',
  creator: 's1.visual_workspace.area_creator',
  rooms: 's1.visual_workspace.area_rooms',
  events: 's1.visual_workspace.area_events',
  competitions: 's1.visual_workspace.area_competitions',
  championships: 's1.visual_workspace.area_competitions',
  families: 's1.visual_workspace.area_families',
  people: 's1.visual_workspace.area_people',
  live: 's1.visual_workspace.area_live',
  voice: 's1.visual_workspace.area_voice',
};

export default function VisualAreaWorkspace({ initialLocation, onClose, onDirty }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const { user } = useAuth();
  const area = visualArea(initialLocation);
  const areaLabel = AREA_NAME_KEYS[area.id] ? t(AREA_NAME_KEYS[area.id]) : area.label;

  const translateAreaError = (err) => {
    if (!err) return '';
    const code = err?.message;
    if (AREA_ERROR_KEYS[code]) return t(AREA_ERROR_KEYS[code]);
    if (err?.code === 'PGRST202') return t('s1.visual_workspace.err_env_not_activated');
    return t('s1.visual_workspace.err_generic_retained');
  };

  const [state, setState] = useState({ entries: [], status: 'loading' });
  const [location, setLocation] = useState(initialLocation);
  const [selected, setSelected] = useState(null);
  const [mobile, setMobile] = useState(false);
  const [images, setImages] = useState({});
  const [live, setLive] = useState([]);
  const [busy, setBusy] = useState(false);
  const [rawError, setRawError] = useState(null);
  const [review, setReview] = useState(false);
  const [shared, setShared] = useState(false);
  const [picker, setPicker] = useState(null);
  const [library, setLibrary] = useState([]);
  const [mediaPage, setMediaPage] = useState(0);
  const [mediaSearch, setMediaSearch] = useState('');
  const [history, setHistory] = useState(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [dragged, setDragged] = useState(null);

  const upload = useRef(null);
  const file = useRef(null);
  const busyRef = useRef(false);

  const controller = useMemo(() => {
    let storage;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    return new VisualAreaDraft({
      request: (action, payload) => visualAreaRequest(area.id, action, payload),
      storage,
      key: `famo:visual-area:${user.id}:${area.id}`,
      notify: setState,
    });
  }, [area.id, user.id]);

  useEffect(() => {
    controller.load();
    return () => controller.dispose();
  }, [controller]);

  useEffect(() => {
    onDirty(Boolean(state.unsaved));
    return () => onDirty(false);
  }, [state.unsaved, onDirty]);

  useEffect(() => {
    const reconnect = () => {
      if (controller.pending.size && controller.status !== 'conflict') {
        controller.flush().catch(() => {});
      }
    };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [controller]);

  useEffect(() => {
    let active = true;
    if (state.assets) {
      resolveVisualImages(state.assets.map((a) => ({ ...a, image: a })))
        .then((rows) => {
          if (active) {
            setImages((previous) => ({
              ...previous,
              ...Object.fromEntries(rows.map((a) => [a.id, a.image_url])),
            }));
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [state.assets]);

  useEffect(() => {
    let active = true;
    getVisualLocation(location)
      .then((data) => {
        if (active) setLive(layoutItems(data.items));
      })
      .catch(() => {
        if (active) setLive([]);
      });
    return () => {
      active = false;
    };
  }, [location, state.releases]);

  useEffect(() => {
    if (!picker) return;
    let active = true;
    const timer = setTimeout(
      () =>
        visualAdmin('assets', { page: mediaPage, search: mediaSearch })
          .then(attachAreaUsage)
          .then((rows) => resolveVisualImages(rows.map((a) => ({ ...a, image: a }))))
          .then((rows) => {
            if (active) setLibrary(rows);
          })
          .catch((e) => setRawError(e)),
      250
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [picker, mediaPage, mediaSearch]);

  const entries = state.entries || [];
  const entry = entries.find((e) => e.id === selected);
  const locationEntries = entries
    .filter((e) => e.body.placements.some((p) => p.location === location))
    .sort(
      (a, b) =>
        (a.body.placements.find((p) => p.location === location)?.order || 0) -
          (b.body.placements.find((p) => p.location === location)?.order || 0) ||
        a.id.localeCompare(b.id)
    );
  const availableLocations = state.available_locations || state.locations || [];
  const currentLocation = state.locations?.find((l) => l.key === location);
  const view = (e) => ({
    ...e.body,
    id: e.id,
    image_url: images[e.body.asset_id] || null,
    mobile_image_url: images[e.body.mobile_asset_id] || null,
  });
  const canvas = locationEntries.filter((e) => !e.archived && e.visible).map(view);
  const changed = entries.filter((e) => e.pending);
  const outside = [
    ...new Set([
      ...(state.shared_areas || []),
      ...changed
        .flatMap((e) => e.body.placements.map((p) => visualArea(p.location).id))
        .filter((id) => id !== area.id),
    ]),
  ];

  const edit = (id, body, extra = {}) => {
    const previous = controller.view().entries.find((e) => e.id === id);
    controller.edit({
      id,
      body,
      visible: previous?.visible ?? true,
      archived: previous?.archived ?? false,
      ...extra,
    });
    setReview(false);
  };

  const change = (key, value) => edit(entry.id, { ...entry.body, [key]: value });
  const move = (id, target) => {
    if (id === target) return;
    for (const [index, e] of moveVisual(locationEntries, id, target).entries()) {
      edit(e.id, orderedDraft(e.body, location, index));
    }
  };

  const run = async (fn) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setRawError(null);
    try {
      await fn();
    } catch (e) {
      setRawError(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const close = () =>
    run(async () => {
      await controller.flush();
      onClose();
    });

  const create = () => {
    const id = crypto.randomUUID();
    edit(id, newVisual(location));
    setSelected(id);
  };

  const restore = (version) => {
    edit(entry.id, version.body, { archived: false });
    setHistory(null);
  };

  const uploadImage = () =>
    run(async () => {
      const attempt = upload.current;
      if (!attempt) return;
      const asset = await uploadVisual(attempt.file, user.id, attempt);
      const [resolved] = await resolveVisualImages([{ image: asset }]);
      setImages((p) => ({ ...p, [asset.id]: resolved.image_url }));
      const target = controller.view().entries.find((e) => e.id === attempt.entryId);
      if (target) edit(target.id, { ...target.body, [attempt.field]: asset.id });
      upload.current = null;
      setPicker(null);
    });

  if (state.status === 'loading') {
    return <p role="status">{t('s1.visual_workspace.opening_draft', { area: areaLabel })}</p>;
  }

  if (!state.revision) {
    return (
      <section className="panel">
        <p role="alert">{translateAreaError(state.error)}</p>
        <button onClick={() => controller.load()}>{t('s1.common.retry')}</button>
        <button onClick={onClose}>{t('s1.visual_workspace.back_to_areas')}</button>
      </section>
    );
  }

  const activeErrorText = rawError
    ? translateAreaError(rawError)
    : state.error
      ? translateAreaError(state.error)
      : '';

  return (
    <section className="va-workspace">
      <header className="va-toolbar">
        <button disabled={busy} onClick={close}>
          {t('s1.visual_workspace.all_areas')}
        </button>
        <h2>{t('s1.visual_workspace.area_draft_heading', { area: areaLabel })}</h2>
        <span
          role="status"
          aria-live="polite"
          className={`va-status va-status--${state.status}`}
        >
          ●{' '}
          {state.status === 'conflict'
            ? t('s1.visual_workspace.status_conflict')
            : state.status === 'saving'
              ? t('s1.visual_workspace.status_saving')
              : state.unsaved
                ? t('s1.visual_workspace.status_unsaved')
                : t('s1.visual_workspace.status_saved')}
        </span>
        <button
          disabled={busy || !changed.length || state.status === 'conflict'}
          onClick={() =>
            run(async () => {
              await controller.preview();
              setShared(false);
              setReview(true);
            })
          }
        >
          {t('s1.visual_workspace.review_area_draft')}
        </button>
      </header>

      {activeErrorText && (
        <p className="error" role="alert">
          {activeErrorText}
        </p>
      )}

      {state.backupUnavailable && (
        <p role="status">{t('s1.visual_workspace.backup_unavailable')}</p>
      )}

      {state.status === 'error' && (
        <button onClick={() => run(() => controller.flush())}>
          {t('s1.visual_workspace.retry_autosave')}
        </button>
      )}

      {state.status === 'conflict' && (
        <div className="panel">
          <p>{t('s1.visual_workspace.conflict_retained_desc')}</p>
          <button onClick={() => run(() => controller.reconcile(false))}>
            {t('s1.visual_workspace.use_server_draft')}
          </button>
          <button onClick={() => run(() => controller.reconcile(true))}>
            {t('s1.visual_workspace.keep_my_edits')}
          </button>
        </div>
      )}

      <fieldset disabled={busy}>
        <nav className="toolbar" aria-label={t('s1.visual_workspace.spaces_nav_aria')}>
          {state.locations.map((l) => (
            <button
              key={l.key}
              aria-pressed={location === l.key}
              onClick={() => {
                setLocation(l.key);
                setSelected(null);
                setPicker(null);
                setHistory(null);
              }}
            >
              {l.label}
            </button>
          ))}
          <button onClick={() => setMobile(!mobile)}>
            {mobile
              ? t('s1.visual_workspace.desktop_preview')
              : t('s1.visual_workspace.mobile_preview')}
          </button>
          <button onClick={create}>{t('s1.visual.new_visual_title')}</button>
        </nav>

        {review && (
          <section className="panel va-review">
            <h2>{t('s1.visual_workspace.publish_heading', { area: areaLabel })}</h2>
            <p>{t('s1.visual_workspace.publish_summary', { num: changed.length })}</p>
            {changed.map((e) => (
              <p key={e.id}>
                {e.body.title || t('s1.visual_workspace.untitled')} ·{' '}
                {e.archived
                  ? t('s1.visual_workspace.state_archived')
                  : !e.visible
                    ? t('s1.visual_workspace.state_hidden')
                    : t('s1.visual_workspace.state_visible')}{' '}
                · {e.body.placements.map((p) => p.location).join(', ')}
              </p>
            ))}
            {outside.length > 0 && (
              <label>
                <input
                  type="checkbox"
                  checked={shared}
                  onChange={(e) => setShared(e.target.checked)}
                />
                {t('s1.visual_workspace.shared_areas_confirm', {
                  areas: outside.join(', '),
                })}
              </label>
            )}
            <button
              className="primary"
              disabled={
                state.unsaved ||
                state.preview_revision !== state.revision ||
                (outside.length > 0 && !shared)
              }
              onClick={() =>
                run(async () => {
                  await controller.publish(shared);
                  setReview(false);
                })
              }
            >
              {t('s1.visual_workspace.publish_entire_btn', { area: areaLabel })}
            </button>
          </section>
        )}

        <div className="vm-editor">
          <aside className="vm-editor-canvas">
            <section className="vm-current">
              <h3>
                {t('s1.visual_workspace.current_in_production', {
                  location: currentLocation?.label || '',
                })}
              </h3>
              <VisualLayoutCanvas location={currentLocation} items={live} mobile={mobile} />
            </section>
            <section className="vm-draft">
              <h3>{t('s1.visual_workspace.area_draft_live_preview')}</h3>
              <VisualLayoutCanvas
                location={currentLocation}
                items={canvas}
                mobile={mobile}
                selectedId={selected}
                onSelect={(id) => {
                  setSelected(id);
                  setPicker(null);
                  setHistory(null);
                }}
              />
            </section>
          </aside>

          <div className="vm-editor-inspector">
            <div className="vl-rows">
              {locationEntries.map((e, index) => {
                const entryTitle = e.body.title || t('s1.visual_workspace.untitled');
                return (
                  <article
                    className="vl-row"
                    data-layout-id={e.id}
                    key={e.id}
                    draggable
                    onDragStart={(event) => {
                      setDragged(e.id);
                      event.dataTransfer.setData('text/plain', e.id);
                    }}
                    onDragOver={(event) => {
                      if (dragged) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragged) move(dragged, e.id);
                      setDragged(null);
                    }}
                    onDragEnd={() => setDragged(null)}
                  >
                    {images[e.body.asset_id] ? (
                      <img src={images[e.body.asset_id]} alt="" />
                    ) : (
                      <span>{t('s1.visual_workspace.no_image')}</span>
                    )}
                    <button
                      aria-pressed={selected === e.id}
                      onClick={() => {
                        setSelected(e.id);
                        setPicker(null);
                        setHistory(null);
                      }}
                    >
                      {entryTitle}
                      {e.archived ? ` · ${t('s1.visual_workspace.state_archived')}` : ''}
                    </button>
                    <div className="vl-controls">
                      <button
                        className="vl-grip"
                        aria-label={t('s1.visual_workspace.drag_aria', { title: entryTitle })}
                        onPointerDown={(event) => {
                          event.preventDefault();
                          event.currentTarget.setPointerCapture(event.pointerId);
                          setDragged(e.id);
                        }}
                        onPointerUp={(event) => {
                          const target = document
                            .elementFromPoint(event.clientX, event.clientY)
                            ?.closest('[data-layout-id]')?.dataset.layoutId;
                          if (target) move(e.id, target);
                          setDragged(null);
                        }}
                      >
                        ⠿
                      </button>
                      <button
                        disabled={!index}
                        onClick={() => move(e.id, locationEntries[index - 1].id)}
                      >
                        ↑
                      </button>
                      <button
                        disabled={index === locationEntries.length - 1}
                        onClick={() => move(e.id, locationEntries[index + 1].id)}
                      >
                        ↓
                      </button>
                      <select
                        aria-label={t('s1.visual_workspace.size_of_aria', {
                          title: entryTitle,
                        })}
                        value={e.body.presentation?.size || ''}
                        onChange={(event) =>
                          edit(e.id, {
                            ...e.body,
                            presentation: {
                              ...e.body.presentation,
                              size: event.target.value,
                            },
                          })
                        }
                      >
                        <option value="">{t('s1.visual_workspace.original_size')}</option>
                        {Object.entries(VISUAL_SIZES).map(([key, rawLabel]) => (
                          <option value={key} key={key}>
                            {SIZE_KEYS[key] ? t(SIZE_KEYS[key]) : rawLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </article>
                );
              })}
            </div>

            {entry && (
              <section className="panel">
                <h2>
                  {t('s1.visual_workspace.entry_draft_heading', {
                    title: entry.body.title || t('s1.visual.new_visual_title'),
                  })}
                </h2>

                {state.conflicts?.includes(entry.id) && (
                  <div className="error">
                    <p>{t('s1.visual_workspace.item_conflict_desc')}</p>
                    <button onClick={() => run(() => controller.resolve(entry.id, 'latest'))}>
                      {t('s1.visual_workspace.use_latest_item')}
                    </button>
                    <button onClick={() => run(() => controller.resolve(entry.id, 'draft'))}>
                      {t('s1.visual_workspace.keep_area_version')}
                    </button>
                  </div>
                )}

                <div className="toolbar">
                  {['asset_id', 'mobile_asset_id'].map((key) => (
                    <React.Fragment key={key}>
                      <button
                        onClick={() => {
                          setPicker({ id: entry.id, field: key });
                          setMediaPage(0);
                          setMediaSearch('');
                        }}
                      >
                        {key === 'asset_id'
                          ? t('s1.visual_workspace.replace_image')
                          : t('s1.visual_workspace.mobile_image')}
                      </button>
                      {entry.body[key] && (
                        <button onClick={() => change(key, null)}>
                          {key === 'asset_id'
                            ? t('s1.visual_workspace.remove_image')
                            : t('s1.visual_workspace.remove_mobile_image')}
                        </button>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                {picker && (
                  <div className="panel">
                    <h3>{t('s1.visual_workspace.media_library')}</h3>
                    <input
                      aria-label={t('s1.visual_workspace.find_image_aria')}
                      value={mediaSearch}
                      onChange={(e) => {
                        setMediaSearch(e.target.value);
                        setMediaPage(0);
                      }}
                    />
                    <input
                      ref={file}
                      hidden
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        if (!e.target.files?.[0]) return;
                        upload.current = {
                          id: crypto.randomUUID(),
                          file: e.target.files[0],
                          field: picker.field,
                          entryId: picker.id,
                        };
                        uploadImage();
                      }}
                    />
                    <button onClick={() => file.current.click()}>
                      {t('s1.visual_workspace.upload_image')}
                    </button>
                    {upload.current && (
                      <button onClick={uploadImage}>
                        {t('s1.visual_workspace.retry_upload')}
                      </button>
                    )}
                    <div className="asset-grid">
                      {library.map((a) => (
                        <article key={a.id}>
                          <img src={a.image_url} alt={a.name} />
                          <strong>{a.name}</strong>
                          <small>
                            {t('s1.visual_workspace.asset_usage_summary', {
                              published: a.published_usage.length,
                              versions: a.version_usage,
                              drafts: a.area_usage?.length || 0,
                            })}
                          </small>
                          <button
                            onClick={() => {
                              setImages((p) => ({ ...p, [a.id]: a.image_url }));
                              const target = controller
                                .view()
                                .entries.find((e) => e.id === picker.id);
                              edit(target.id, { ...target.body, [picker.field]: a.id });
                              setPicker(null);
                            }}
                          >
                            {t('s1.visual_workspace.use_image')}
                          </button>
                        </article>
                      ))}
                    </div>
                    <button disabled={!mediaPage} onClick={() => setMediaPage((p) => p - 1)}>
                      {t('s1.visual_workspace.previous_images')}
                    </button>
                    <button
                      disabled={library.length < 30}
                      onClick={() => setMediaPage((p) => p + 1)}
                    >
                      {t('s1.visual_workspace.more_images')}
                    </button>
                    <button onClick={() => setPicker(null)}>
                      {t('s1.visual_workspace.close_library')}
                    </button>
                  </div>
                )}

                <div className="grid">
                  {[
                    'title',
                    'title_ar',
                    'description',
                    'description_ar',
                    'alt',
                    'destination',
                    'cta',
                    'cta_ar',
                  ].map((key) => (
                    <Field key={key} label={t(FIELD_LABEL_KEYS[key])}>
                      {key.startsWith('description') ? (
                        <textarea
                          value={entry.body[key] || ''}
                          maxLength={1000}
                          onChange={(e) => change(key, e.target.value)}
                        />
                      ) : (
                        <input
                          value={entry.body[key] || ''}
                          maxLength={
                            key === 'destination'
                              ? 2048
                              : key === 'alt'
                                ? 240
                                : key.startsWith('cta')
                                  ? 80
                                  : 160
                          }
                          onChange={(e) => change(key, e.target.value)}
                        />
                      )}
                    </Field>
                  ))}
                  <Field label={t('s1.visual_workspace.field_type')}>
                    <select
                      value={entry.body.type}
                      onChange={(e) => change('type', e.target.value)}
                    >
                      {VISUAL_TYPES.map((vt) => (
                        <option key={vt} value={vt}>
                          {getVisualTypeLabel(vt)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('s1.visual_workspace.field_accent')}>
                    <input
                      type="color"
                      value={entry.body.accent || '#6d5dfc'}
                      onChange={(e) => change('accent', e.target.value)}
                    />
                  </Field>
                  <Field label={t('s1.visual_workspace.field_identity_key')}>
                    <input
                      value={entry.body.key || ''}
                      maxLength={100}
                      onChange={(e) => change('key', e.target.value)}
                    />
                  </Field>
                </div>

                <label>
                  <input
                    type="checkbox"
                    checked={
                      entry.visible &&
                      !entry.archived &&
                      entry.body.presentation?.hidden !== true
                    }
                    onChange={(e) =>
                      edit(
                        entry.id,
                        {
                          ...entry.body,
                          presentation: { ...entry.body.presentation, hidden: false },
                        },
                        { visible: e.target.checked, archived: false }
                      )
                    }
                  />
                  {t('s1.visual_workspace.show_when_published')}
                </label>

                <button onClick={() => edit(entry.id, entry.body, { archived: !entry.archived })}>
                  {entry.archived
                    ? t('s1.visual_workspace.restore_to_draft')
                    : t('s1.visual_workspace.archive_in_draft')}
                </button>

                <h3>{t('s1.visual_workspace.placements_schedule_heading')}</h3>
                {entry.body.placements.map((p, index) => (
                  <div className="placement" key={p.location}>
                    <Field label={t('s1.visual_workspace.display_location_label')}>
                      <select
                        value={p.location}
                        onChange={(e) =>
                          change(
                            'placements',
                            entry.body.placements.map((x, i) =>
                              i === index ? { ...x, location: e.target.value } : x
                            )
                          )
                        }
                      >
                        {[
                          ...availableLocations,
                          ...entry.body.placements
                            .filter(
                              (x) => !availableLocations.some((l) => l.key === x.location)
                            )
                            .map((x) => ({ key: x.location, label: x.location })),
                        ].map((l) => (
                          <option
                            key={l.key}
                            value={l.key}
                            disabled={entry.body.placements.some(
                              (x, i) => i !== index && x.location === l.key
                            )}
                          >
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <button
                      disabled={
                        entry.body.placements.filter(
                          (x) => visualArea(x.location).id === area.id
                        ).length === 1 && visualArea(p.location).id === area.id
                      }
                      onClick={() =>
                        change(
                          'placements',
                          entry.body.placements.filter((_, i) => i !== index)
                        )
                      }
                    >
                      {t('s1.visual_workspace.remove_placement')}
                    </button>
                    {['start', 'end'].map((key) => (
                      <Field
                        key={key}
                        label={
                          key === 'start'
                            ? t('s1.visual_workspace.starts_at')
                            : t('s1.visual_workspace.ends_at')
                        }
                      >
                        <input
                          type="datetime-local"
                          value={localDateInput(p[key])}
                          onChange={(e) =>
                            change(
                              'placements',
                              entry.body.placements.map((x, i) =>
                                i === index
                                  ? {
                                      ...x,
                                      [key]: e.target.value
                                        ? new Date(e.target.value).toISOString()
                                        : null,
                                    }
                                  : x
                              )
                            )
                          }
                        />
                      </Field>
                    ))}
                  </div>
                ))}

                <button
                  disabled={
                    !availableLocations.some(
                      (l) => !entry.body.placements.some((p) => p.location === l.key)
                    )
                  }
                  onClick={() =>
                    change('placements', [
                      ...entry.body.placements,
                      {
                        location: availableLocations.find(
                          (l) => !entry.body.placements.some((p) => p.location === l.key)
                        ).key,
                        order: 0,
                        start: null,
                        end: null,
                      },
                    ])
                  }
                >
                  {t('s1.visual_workspace.add_placement')}
                </button>

                <button
                  disabled={!entry.base_revision}
                  onClick={() =>
                    run(async () => {
                      setHistoryPage(0);
                      setHistory(await visualAdmin('get', { id: entry.id }));
                    })
                  }
                >
                  {t('s1.visual_workspace.version_history')}
                </button>

                {history && (
                  <div>
                    {history.versions.map((v) => (
                      <p key={v.id}>
                        {t('s1.visual_workspace.version_line', {
                          number: v.number,
                          date: new Date(v.published_at).toLocaleString(lang),
                        })}{' '}
                        <button onClick={() => restore(v)}>
                          {t('s1.visual_workspace.restore_into_draft')}
                        </button>
                      </p>
                    ))}
                    <button
                      disabled={!historyPage}
                      onClick={() =>
                        run(async () => {
                          const page = historyPage - 1;
                          setHistory(await visualAdmin('get', { id: entry.id, page }));
                          setHistoryPage(page);
                        })
                      }
                    >
                      {t('s1.visual_workspace.previous_versions')}
                    </button>
                    <button
                      disabled={history.versions.length < 30}
                      onClick={() =>
                        run(async () => {
                          const page = historyPage + 1;
                          setHistory(await visualAdmin('get', { id: entry.id, page }));
                          setHistoryPage(page);
                        })
                      }
                    >
                      {t('s1.visual_workspace.older_versions')}
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </fieldset>

      <details>
        <summary>{t('s1.visual_workspace.release_history_summary')}</summary>
        {state.releases?.map((r) => (
          <p key={r.id}>
            {t('s1.visual_workspace.release_line', {
              id: r.id,
              date: new Date(r.published_at).toLocaleString(lang),
              revision: r.draft_revision,
            })}
          </p>
        ))}
      </details>

      <p className="muted">{t('s1.visual_workspace.autosave_footer_note')}</p>
    </section>
  );
}

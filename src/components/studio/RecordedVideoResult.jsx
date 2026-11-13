import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { recordedDraftStage } from '../../lib/audioStudio/recordedDraftStage.mjs';

export default function RecordedVideoResult({
  file,
  initialEditorState,
  commitEditorState,
  draftSaved,
  previewOnly = true,
  streamlined = false,
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const composing = initialEditorState?.draftStage === 'compose';

  async function move() {
    setError('');
    try {
      await commitEditorState(recordedDraftStage(initialEditorState, file, composing ? 'studio' : 'compose'));
    } catch {
      setError(t('studio_ai.recorded_result.err_draft_not_ready'));
    }
  }

  if (streamlined) {
    return (
      <details>
        <summary>⬇ {t('studio_ai.recorded_result.download_summary')}</summary>
        <div className="moment-extra">
          <a href={url} download={file.name || 'famo-recorded.webm'} className="studio-download">
            {t('studio_ai.recorded_result.download_btn')}
          </a>
          <p>{t('studio_ai.recorded_result.streamlined_note')}</p>
        </div>
      </details>
    );
  }

  return (
    <section aria-label={t('studio_ai.recorded_result.section_aria')}>
      <h3>
        {composing
          ? t('studio_ai.recorded_result.heading_review')
          : t('studio_ai.recorded_result.heading_recorded')}
      </h3>
      <p>
        {composing
          ? t('studio_ai.recorded_result.desc_review')
          : t('studio_ai.recorded_result.desc_recorded')}
      </p>
      <button type="button" disabled={!draftSaved || !commitEditorState} onClick={move}>
        <span aria-hidden="true">{composing ? '↩' : '✓'}</span>{' '}
        {composing
          ? t('studio_ai.recorded_result.back_to_studio')
          : t('studio_ai.recorded_result.use_in_draft')}
      </button>
      {error && <p role="alert">{error}</p>}
      <p>
        <a href={url} download={file.name || 'famo-recorded.webm'} className="studio-download">
          <span aria-hidden="true">⬇️</span> {t('studio_ai.recorded_result.download_btn')}
        </a>
      </p>
      <p>
        {previewOnly
          ? t('studio_ai.recorded_result.preview_only_note')
          : t('studio_ai.recorded_result.publish_reminder')}
      </p>
    </section>
  );
}

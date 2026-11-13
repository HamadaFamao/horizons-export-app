import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { getPrivacy, savePrivacy, privacyApiEnabled } from '@/lib/socialIdentity';
import {
  getPrivacySectionLabel,
  getAudiences,
  getDisclosures,
  COUNT_SECTIONS,
  defaultPrivacy,
  normalizePrivacy,
} from '@/lib/socialIdentityModel';
import './social-identity.css';
import './privacy-settings.css';
import { User, Users, Image, MessageCircle, ShieldCheck, ChevronDown } from 'lucide-react';
import { PRIVACY_GROUPS } from '@/lib/privacyPresentation';
import { PublicPhotoPreference } from './PublicProfilePhoto';

const icons = { User, Users, Image, MessageCircle };

const GROUP_TRANSLATIONS = {
  identity: {
    title: 's1.privacy.group_identity_title',
    desc: 's1.privacy.group_identity_desc',
  },
  connections: {
    title: 's1.privacy.group_connections_title',
    desc: 's1.privacy.group_connections_desc',
  },
  moments: {
    title: 's1.privacy.group_moments_title',
    desc: 's1.privacy.group_moments_desc',
  },
  activity: {
    title: 's1.privacy.group_activity_title',
    desc: 's1.privacy.group_activity_desc',
  },
};

export default function ProfilePrivacySettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [settings, setSettings] = useState(defaultPrivacy);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [noticeCode, setNoticeCode] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setNoticeCode('');
    setSettings(defaultPrivacy());
    (async () => {
      try {
        if (!user?.id) return;
        const stored = privacyApiEnabled
          ? await getPrivacy()
          : JSON.parse(localStorage.getItem(`famo:privacy-draft:${user.id}`) || 'null');
        if (!cancelled) setSettings(normalizePrivacy(stored));
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, retry]);

  const save = async () => {
    if (!user?.id || saving) return;
    setSaving(true);
    setError('');
    setNoticeCode('');
    try {
      if (privacyApiEnabled) {
        setSettings(normalizePrivacy(await savePrivacy(settings)));
        setNoticeCode('saved');
      } else {
        localStorage.setItem(`famo:privacy-draft:${user.id}`, JSON.stringify(settings));
        setNoticeCode('draft');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const audiences = getAudiences();
  const disclosures = getDisclosures();

  return (
    <section
      className="famo-privacy bg-white border border-slate-200 rounded-2xl p-4 sm:p-6"
      aria-labelledby="profile-privacy-title"
    >
      <div className="flex items-center gap-3">
        <span className="famo-privacy-icon">
          <ShieldCheck size={24} aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs uppercase tracking-wider text-violet-600">
            {t('s1.privacy.eyebrow')}
          </p>
          <h2 id="profile-privacy-title" className="font-bold text-xl">
            {t('s1.privacy.title')}
          </h2>
        </div>
      </div>

      <PublicPhotoPreference key={user?.id} userId={user?.id} actorId={user?.id} />

      <p className="text-sm text-slate-500 mt-2">{t('s1.privacy.intro_desc')}</p>

      {!privacyApiEnabled && (
        <p role="status" className="rounded-xl bg-amber-50 text-amber-900 p-3 my-4 text-sm">
          {t('s1.privacy.preview_awaiting_notice')}
        </p>
      )}

      {loading && (
        <p role="status" className="text-sm text-slate-500 my-4">
          {t('s1.privacy.loading')}
        </p>
      )}

      <fieldset
        aria-busy={loading || saving}
        disabled={loading || saving || !user?.id || (privacyApiEnabled && !!error)}
        className="space-y-5 disabled:opacity-60"
      >
        <legend className="sr-only">{t('s1.privacy.section_visibility_legend')}</legend>
        {PRIVACY_GROUPS.map((group) => {
          const Icon = icons[group.icon];
          const grpKeys = GROUP_TRANSLATIONS[group.id];
          const groupTitle = grpKeys ? t(grpKeys.title) : group.title;
          const groupDesc = grpKeys ? t(grpKeys.desc) : group.description;

          return (
            <details
              key={group.id}
              className="famo-privacy-group"
              name="profile-privacy-groups"
            >
              <summary>
                <Icon size={21} aria-hidden="true" />
                <div>
                  <h3 id={`privacy-${group.id}`}>{groupTitle}</h3>
                  <p>{groupDesc}</p>
                </div>
                <ChevronDown className="famo-privacy-chevron" size={18} aria-hidden="true" />
              </summary>
              {group.keys.map((key) => {
                const label = getPrivacySectionLabel(key);
                return (
                  <div key={key} className="famo-privacy-row">
                    <div className="famo-privacy-row-label">
                      <span className="font-medium text-sm">{label}</span>
                      {key === 'gifts' && (
                        <p className="text-xs text-slate-500 mt-1">
                          {t('s1.privacy.gifts_past_activity_help')}
                        </p>
                      )}
                    </div>
                    <label className="grid gap-1 min-w-0">
                      <span className="text-xs text-slate-500">
                        {t('s1.privacy.who_can_see')}
                      </span>
                      <select
                        aria-label={t('s1.privacy.audience_aria', { section: label })}
                        value={settings[key].audience}
                        className="border rounded-xl p-3 text-sm min-w-0"
                        onChange={(event) => {
                          setNoticeCode('');
                          setSettings((previous) => ({
                            ...previous,
                            [key]: { ...previous[key], audience: event.target.value },
                          }));
                        }}
                      >
                        {audiences.map(([value, text]) => (
                          <option key={value} value={value}>
                            {text}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 min-w-0">
                      <span className="text-xs text-slate-500">
                        {t('s1.privacy.what_is_shown')}
                      </span>
                      <select
                        aria-label={t('s1.privacy.display_aria', { section: label })}
                        value={settings[key].display}
                        className="border rounded-xl p-3 text-sm min-w-0"
                        onChange={(event) => {
                          setNoticeCode('');
                          setSettings((previous) => ({
                            ...previous,
                            [key]: { ...previous[key], display: event.target.value },
                          }));
                        }}
                      >
                        {disclosures
                          .filter(([value]) => value !== 'count' || COUNT_SECTIONS.has(key))
                          .map(([value, text]) => (
                            <option key={value} value={value}>
                              {text}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                );
              })}
            </details>
          );
        })}
      </fieldset>

      {error && (
        <p role="alert" className="text-red-700 text-sm my-3">
          {error}{' '}
          <button className="underline" onClick={() => setRetry((value) => value + 1)}>
            {t('s1.privacy.reload_settings')}
          </button>
        </p>
      )}

      {noticeCode && (
        <p role="status" className="text-sm my-3 text-slate-700">
          {noticeCode === 'saved'
            ? t('s1.privacy.notice_saved')
            : t('s1.privacy.notice_draft_saved')}
        </p>
      )}

      <button
        className="social-action mt-3"
        disabled={loading || saving || !user?.id || (privacyApiEnabled && !!error)}
        onClick={save}
      >
        {saving
          ? t('s1.privacy.saving')
          : privacyApiEnabled
            ? t('s1.privacy.save_btn')
            : t('s1.privacy.save_draft_btn')}
      </button>
    </section>
  );
}

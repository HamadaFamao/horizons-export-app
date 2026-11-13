import FamoEmptyState from '@/components/FamoEmptyState';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { getSocialConnections } from '@/lib/socialIdentity';
import { SOCIAL_KINDS } from '@/lib/socialIdentityModel';
import ConnectionUserCard from '@/components/ConnectionUserCard';
import LegacyConnectionRequests from '@/components/LegacyConnectionRequests';
import { useAuth } from '@/contexts/AuthContext';
import { watchConnections } from '@/lib/connections';

const KIND_LABEL_KEYS = {
  followers: 's1.connections_page.followers',
  following: 's1.connections_page.following',
  friends: 's1.connections_page.friends',
  mutual: 's1.connections_page.mutual',
};

const EMPTY_TITLE_KEYS = {
  followers: 's1.connections_page.empty_followers',
  following: 's1.connections_page.empty_following',
  friends: 's1.connections_page.empty_friends',
  mutual: 's1.connections_page.empty_mutual',
};

function resolveConnectionErrorKey(err) {
  const msg = err?.message || '';
  if (msg.includes('profile_quality_required')) return 's1.connections.err_profile_quality';
  if (msg.includes('auth_required')) return 's1.connections.err_auth_required';
  if (msg.includes('request_unavailable')) return 's1.connections.err_request_unavailable';
  if (msg.includes('unavailable')) return 's1.connections.err_unavailable';
  return 's1.connections.err_generic';
}

export default function SocialConnectionsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const { profileId, kind = 'friends' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const busy = useRef(false);

  const load = useCallback(
    async (offset, ticket) => {
      busy.current = true;
      setLoading(true);
      setErrorKey('');
      try {
        const data = await getSocialConnections(profileId, kind, offset);
        if (ticket !== version.current) return;
        setResult((previous) => ({
          connectionKey: `${profileId}:${kind}:${user?.id}`,
          ...data,
          items: offset
            ? [...(previous?.items || []), ...data.items].filter(
                (item, index, all) => all.findIndex((other) => other.id === item.id) === index
              )
            : data.items,
        }));
      } catch (err) {
        if (ticket === version.current) setErrorKey(resolveConnectionErrorKey(err));
      } finally {
        if (ticket === version.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [profileId, kind, user?.id]
  );

  useEffect(() => {
    const ticket = ++version.current;
    setResult((previous) =>
      previous?.connectionKey === `${profileId}:${kind}:${user?.id}` ? previous : null
    );
    load(0, ticket);
    return () => {
      version.current = ticket + 1;
      busy.current = false;
    };
  }, [profileId, kind, retry, user?.id, load]);

  useEffect(() => {
    if (!user?.id || !result?.owner_id) return;
    return watchConnections([user.id, result.owner_id], () => setRetry((x) => x + 1));
  }, [user?.id, result?.owner_id]);

  const kindLabel = KIND_LABEL_KEYS[kind]
    ? t(KIND_LABEL_KEYS[kind])
    : t('s1.connections_page.connections_fallback');

  return (
    <main className="social-page">
      <header className="social-page__header">
        <button
          className="social-action"
          onClick={() => navigate(`/user/${profileId}`)}
          aria-label={t('s1.connections_page.back_to_profile')}
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1>{kindLabel}</h1>
          <p className="text-sm text-slate-500">
            {kind === 'mutual'
              ? t('s1.connections_page.subtitle_mutual')
              : kind === 'friends'
                ? t('s1.connections_page.subtitle_friends')
                : t('s1.connections_page.subtitle_public')}
          </p>
        </div>
      </header>

      <nav className="social-tabs" aria-label={t('s1.connections_page.lists_aria')}>
        {SOCIAL_KINDS.map((key) => (
          <Link
            key={key}
            to={`/user/${profileId}/connections/${key}`}
            aria-current={key === kind ? 'page' : undefined}
          >
            {t(KIND_LABEL_KEYS[key])}
          </Link>
        ))}
      </nav>

      {result?.display === 'unavailable' && (
        <FamoEmptyState
          title={t('s1.connections_page.unavailable_title', { kind: kindLabel })}
          action={
            <Link className="social-action inline-flex" to={`/user/${profileId}`}>
              {t('s1.connections_page.back_to_profile')}
            </Link>
          }
        >
          {t('s1.connections_page.unavailable_desc')}
        </FamoEmptyState>
      )}

      {result?.display === 'hidden' && (
        <div className="social-state">{t('s1.connections_page.private_list')}</div>
      )}

      {result?.display === 'count' && (
        <div className="social-state">
          <strong className="text-3xl block">
            {Number(result.total || 0).toLocaleString(lang)}
          </strong>
          {kindLabel}
          <p className="text-xs mt-2">{t('s1.connections_page.only_total_shared')}</p>
        </div>
      )}

      {result?.display === 'full' && (
        <>
          <p className="text-sm text-slate-500 mb-3">
            {result.total == null
              ? ''
              : t('s1.connections_page.total_label', {
                  total: Number(result.total).toLocaleString(lang),
                  kind: kindLabel,
                })}
          </p>
          <div className="social-list">
            {result.items.map((profile) => (
              <ConnectionUserCard key={`${user?.id}:${profile.id}`} profile={profile} />
            ))}
          </div>
          {!result.items.length && (
            <FamoEmptyState
              title={
                EMPTY_TITLE_KEYS[kind]
                  ? t(EMPTY_TITLE_KEYS[kind])
                  : t('s1.connections_page.empty_friends')
              }
            >
              {t('s1.connections_page.empty_desc')}
            </FamoEmptyState>
          )}
        </>
      )}

      {kind === 'friends' && result?.owner_id === user?.id && <LegacyConnectionRequests />}

      {errorKey && (
        <div role="alert" className="social-state">
          <p>{t(errorKey)}</p>
          <button
            className="social-action mt-3"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('s1.common.try_again')}
          </button>
        </div>
      )}

      {loading && (
        <div role="status" className="py-8 text-center">
          <Loader2 className="mx-auto animate-spin" />
          <span className="sr-only">{t('s1.connections_page.loading_sr')}</span>
        </div>
      )}

      {!errorKey && result?.has_more && (
        <button
          className="social-action w-full mt-4"
          disabled={loading}
          onClick={() => {
            if (!busy.current) load(result.next_offset, version.current);
          }}
        >
          {t('s1.connections_page.load_more')}
        </button>
      )}
    </main>
  );
}

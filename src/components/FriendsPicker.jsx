import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { connectionCommand, connectionError, watchConnections } from '@/lib/connections';
import ConnectionUserCard from './ConnectionUserCard';
import { Search, ChevronRight } from 'lucide-react';

export default function FriendsPicker({
  onSelect,
  disabled = false,
  actionLabel,
  variant = 'list',
  searchRef,
  hint,
  selectedId,
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setOffset(0);
    setItems([]);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    return watchConnections([user.id], () => {
      setOffset(0);
      setRevision((n) => n + 1);
    });
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user?.id) return;
    setLoading(true);
    setError('');
    connectionCommand('list', { profileId: user.id, kind: 'friends', offset, limit: 24 })
      .then((data) => {
        if (active) {
          setItems((old) =>
            offset
              ? [...old, ...data.items].filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i)
              : data.items
          );
          setMore(data.has_more);
        }
      })
      .catch((e) => {
        if (active) setError(connectionError(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, offset, revision]);

  const shown = items.filter((p) =>
    `${p.name} ${p.profile_id}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  if (variant === 'share') {
    return (
      <section
        dir={i18n.dir()}
        className="famo-share-people w-full max-w-full min-w-0 overflow-hidden"
        aria-label={t('s2.inbox.chooseFriend')}
      >
        <label className="famo-share-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchRef}
            aria-label={t('s2.inbox.searchNameOrId')}
            placeholder={t('s2.inbox.findFriendPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={80}
          />
        </label>
        <p className="famo-share-hint">{hint || t('s2.inbox.shareHintDefault')}</p>
        <div
          className="famo-share-recipients"
          tabIndex={0}
          aria-label={t('s2.inbox.friendsScrollMore')}
        >
          {shown.map((person) => (
            <button
              type="button"
              className="famo-share-person"
              aria-pressed={selectedId === person.id}
              key={person.id}
              disabled={disabled || loading}
              aria-label={
                actionLabel
                  ? `${actionLabel} ${person.name} (#${person.profile_id})`
                  : t('s2.inbox.shareWithPersonAria', {
                      name: person.name,
                      id: person.profile_id,
                    })
              }
              title={person.name}
              onClick={() => onSelect(person)}
            >
              <img
                src={person.avatar_url || '/default-avatar.svg'}
                alt=""
                loading="lazy"
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                    e.currentTarget.src = '/default-avatar.svg';
                  }
                }}
              />
              <span>{person.name || t('s2.inbox.famoUserFallback')}</span>
            </button>
          ))}
          {more && (
            <button
              type="button"
              className="famo-share-person famo-share-more"
              disabled={loading}
              onClick={() => setOffset((n) => n + 24)}
            >
              <span className="famo-share-more-icon">
                <ChevronRight aria-hidden="true" />
              </span>
              <span>{t('s2.inbox.more')}</span>
            </button>
          )}
        </div>
        {!user && (
          <Link className="famo-share-hint underline" to="/auth">
            {t('s2.inbox.signInToShare')}
          </Link>
        )}
        {user && !loading && !error && !shown.length && (
          <p className="famo-share-hint">
            {query ? t('s2.inbox.noMatchesLoadMore') : t('s2.inbox.friendsMutualFollowHint')}
          </p>
        )}
        {error && (
          <p role="alert" className="famo-share-hint">
            {error}{' '}
            <button type="button" onClick={() => setRevision((n) => n + 1)}>
              {t('s2.inbox.retry')}
            </button>
          </p>
        )}
        {loading && (
          <p role="status" className="famo-share-hint">
            {t('s2.inbox.loadingFriends')}
          </p>
        )}
        {query && more && (
          <p className="famo-share-hint">{t('s2.inbox.searchingLoadedHint')}</p>
        )}
      </section>
    );
  }

  return (
    <section dir={i18n.dir()} className="space-y-3" aria-label={t('s2.inbox.chooseFriend')}>
      <label className="block text-sm">
        {t('s2.inbox.filterFriendsLabel')}
        <input
          className="mt-2 w-full rounded-xl border p-3"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={80}
        />
      </label>
      <div className="max-h-[45vh] overflow-y-auto space-y-2">
        {shown.map((person) => (
          <ConnectionUserCard key={person.id} profile={person} showFollow={false}>
            <button
              type="button"
              className="social-action"
              disabled={disabled || loading}
              onClick={() => onSelect(person)}
            >
              {actionLabel || t('s2.inbox.select')}
            </button>
          </ConnectionUserCard>
        ))}
      </div>
      {!user && (
        <p>
          <Link className="underline" to="/auth">
            {t('s2.inbox.signInToSharePeriod')}
          </Link>
        </p>
      )}
      {!loading && !error && user && !shown.length && (
        <p>{query ? t('s2.inbox.noMatchesInLoaded') : t('s2.inbox.friendsMutualFollowHint')}</p>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            type="button"
            className="social-action"
            onClick={() => setRevision((n) => n + 1)}
          >
            {t('s2.inbox.retry')}
          </button>
        </p>
      )}
      {loading && <p role="status">{t('s2.inbox.loadingFriends')}</p>}
      {more && (
        <button
          type="button"
          className="social-action"
          disabled={loading}
          onClick={() => setOffset((n) => n + 24)}
        >
          {t('s2.inbox.loadMoreFriends')}
        </button>
      )}
    </section>
  );
}

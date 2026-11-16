import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Coins, Loader2, Search, UserCheck, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminSearchUsersLookup } from '@/lib/economyService';

export default function AdminUserLookupField({
  valueUser = null,
  onSelect,
  label = null,
  placeholder = null,
  disabled = false,
  showWallet = false,
  className = '',
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const seqRef = useRef(0);

  const runLookup = async (rawQ) => {
    const cleaned = String(rawQ || '').trim();
    if (!cleaned) {
      setResults([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }
    const seq = ++seqRef.current;
    setSearching(true);
    try {
      const rows = await adminSearchUsersLookup(cleaned);
      if (seq !== seqRef.current) return;
      setResults(rows);
      setHasSearched(true);
    } catch {
      if (seq !== seqRef.current) return;
      setResults([]);
      setHasSearched(true);
    } finally {
      if (seq === seqRef.current) setSearching(false);
    }
  };

  useEffect(() => {
    if (valueUser || !query.trim()) {
      if (!query.trim()) {
        setResults([]);
        setHasSearched(false);
      }
      return undefined;
    }
    const timer = setTimeout(() => {
      runLookup(query);
    }, 260);
    return () => clearTimeout(timer);
  }, [query, valueUser]);

  return (
    <div dir={i18n.dir()} className={`space-y-1.5 ${className}`}>
      {label && <Label>{label}</Label>}

      {valueUser ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50/70 px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-8 w-8 border border-emerald-200 shrink-0">
              <AvatarImage src={valueUser.avatar_url || ''} alt={valueUser.name} />
              <AvatarFallback>{(valueUser.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-sm font-bold text-slate-900 truncate">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">{valueUser.name}</span>
                {valueUser.verified && <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-600" dir="ltr">
                <span className="font-mono font-semibold">#{valueUser.profile_id || '—'}</span>
                {showWallet && valueUser.coins != null && (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                    <Coins className="w-3 h-3" />
                    {Number(valueUser.coins).toLocaleString(locale)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onSelect?.(null);
              setQuery('');
              setResults([]);
              setHasSearched(false);
            }}
            className="h-7 px-2 text-xs text-slate-500 hover:text-rose-600 shrink-0"
          >
            <X className="w-3.5 h-3.5 me-1" />
            {t('phase7.user_lookup.change_btn')}
          </Button>
        </div>
      ) : (
        <div className="relative">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                disabled={disabled}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runLookup(query);
                  }
                }}
                placeholder={placeholder || t('phase7.user_lookup.placeholder')}
                className="ps-8 bg-white"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || searching || !query.trim()}
              onClick={() => runLookup(query)}
              className="shrink-0"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase7.user_lookup.search_btn')}
            </Button>
          </div>

          {results.length > 0 && (
            <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
              {results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    onSelect?.(u);
                    setResults([]);
                    setHasSearched(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-start hover:bg-indigo-50/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar className="h-8 w-8 border border-slate-200 shrink-0">
                      <AvatarImage src={u.avatar_url || ''} alt={u.name} />
                      <AvatarFallback>{(u.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-xs font-bold text-slate-900 truncate">
                        <span className="truncate">{u.name}</span>
                        {u.verified && <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                        #{u.profile_id || '—'}
                      </div>
                    </div>
                  </div>
                  {showWallet && (
                    <span className="text-[11px] font-bold text-amber-700 shrink-0" dir="ltr">
                      {Number(u.coins || 0).toLocaleString(locale)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {!searching && hasSearched && results.length === 0 && (
            <p className="mt-1 text-xs text-slate-500">{t('phase7.user_lookup.no_matches')}</p>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Gift, Loader2, Search, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { lookupRecipientByProfileId, searchGiftRecipients } from '@/lib/economyService';

export default function RecipientGiftPicker({
  isGiftMode,
  onToggleGiftMode,
  recipient,
  onSelectRecipient,
  giftMessage = '',
  onGiftMessageChange,
  compact = false,
}) {
  const { t, i18n } = useTranslation();
  const [searchQuery, setSearchQuery] = useState(
    recipient?.profile_id ? String(recipient.profile_id) : ''
  );
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const seqRef = useRef(0);

  const runSearch = async (rawInput, explicitSelectIfSingle = false) => {
    setErrorMsg('');
    const cleaned = String(rawInput || '').trim();
    if (!cleaned) {
      setSuggestions([]);
      if (explicitSelectIfSingle) {
        setErrorMsg(t('phase7.gift.enter_id'));
      }
      return;
    }

    const seq = ++seqRef.current;
    setSearching(true);
    try {
      const digitsOnly = cleaned.replace(/^#/, '');
      if (explicitSelectIfSingle && /^\d+$/.test(digitsOnly)) {
        const res = await lookupRecipientByProfileId(digitsOnly);
        if (seq !== seqRef.current) return;
        if (!res?.found) {
          onSelectRecipient?.(null);
          setSuggestions([]);
          setErrorMsg(t('phase7.gift.user_not_found'));
          return;
        }
        if (res.is_self) {
          onSelectRecipient?.(null);
          setSuggestions([]);
          setErrorMsg(t('phase7.gift.cannot_gift_self'));
          return;
        }
        onSelectRecipient?.(res);
        setSuggestions([]);
        return;
      }

      const rows = await searchGiftRecipients(cleaned);
      if (seq !== seqRef.current) return;
      const nonSelf = rows.filter((r) => !r.is_self);

      if (explicitSelectIfSingle && nonSelf.length === 1) {
        onSelectRecipient?.(nonSelf[0]);
        setSuggestions([]);
        return;
      }

      if (rows.length === 0) {
        setSuggestions([]);
        if (explicitSelectIfSingle) {
          onSelectRecipient?.(null);
          setErrorMsg(t('phase7.gift.user_not_found'));
        }
        return;
      }

      if (nonSelf.length === 0 && explicitSelectIfSingle) {
        onSelectRecipient?.(null);
        setErrorMsg(t('phase7.gift.cannot_gift_self'));
        setSuggestions([]);
        return;
      }

      setSuggestions(nonSelf);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setErrorMsg(err?.message || t('phase7.gift.user_not_found'));
    } finally {
      if (seq === seqRef.current) setSearching(false);
    }
  };

  useEffect(() => {
    if (!isGiftMode || recipient || !searchQuery.trim()) {
      if (!searchQuery.trim()) setSuggestions([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      runSearch(searchQuery, false);
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, isGiftMode, recipient]);

  const handleLookup = (e) => {
    e?.preventDefault?.();
    runSearch(searchQuery, true);
  };

  return (
    <div
      dir={i18n.dir()}
      className={`rounded-2xl border ${
        isGiftMode
          ? 'border-fuchsia-300 bg-gradient-to-br from-fuchsia-50 via-rose-50 to-amber-50'
          : 'border-slate-200 bg-white'
      } ${compact ? 'p-3' : 'p-4'} space-y-3 shadow-sm transition-colors`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Gift className="w-4 h-4 text-rose-500" />
          <span>{t('phase7.gift.delivery_mode')}</span>
        </div>

        <div className="inline-flex rounded-full bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              onToggleGiftMode(false);
              setErrorMsg('');
              setSuggestions([]);
            }}
            className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
              !isGiftMode ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            {t('phase7.gift.for_myself')}
          </button>
          <button
            type="button"
            onClick={() => onToggleGiftMode(true)}
            className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 ${
              isGiftMode
                ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            {t('phase7.gift.gift_friend')}
          </button>
        </div>
      </div>

      {isGiftMode && (
        <div className="space-y-2.5 pt-1">
          {!recipient && (
            <>
              <div className="flex gap-2">
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setErrorMsg('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleLookup(e);
                    }
                  }}
                  placeholder={t('phase7.user_lookup.placeholder')}
                  className="bg-white"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleLookup}
                  disabled={searching}
                  className="shrink-0"
                >
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4 me-1.5" />}
                  {t('phase7.gift.find_user')}
                </Button>
              </div>

              {suggestions.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-xl border border-rose-200 bg-white shadow-md divide-y divide-slate-100">
                  {suggestions.map((row) => (
                    <button
                      key={row.profile_id}
                      type="button"
                      onClick={() => {
                        onSelectRecipient?.(row);
                        setSuggestions([]);
                        setErrorMsg('');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-start hover:bg-rose-50/70 transition-colors"
                    >
                      <Avatar className="h-8 w-8 border border-slate-200 shrink-0">
                        <AvatarImage src={row.avatar_url || ''} alt={row.name} />
                        <AvatarFallback>{(row.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 font-bold text-xs text-slate-900 truncate">
                          <span className="truncate">{row.name}</span>
                          {row.verified && <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                          #{row.profile_id}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {errorMsg && <p className="text-xs font-medium text-rose-600">{errorMsg}</p>}

          {recipient && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-white/90 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar className="h-9 w-9 border border-slate-200">
                    <AvatarImage src={recipient.avatar_url || ''} alt={recipient.name} />
                    <AvatarFallback>{(recipient.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 font-bold text-sm text-slate-900 truncate">
                      <span className="truncate">{recipient.name}</span>
                      {recipient.verified && <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />}
                    </div>
                    <div className="text-xs text-slate-500" dir="ltr">
                      #{recipient.profile_id}
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-slate-400 hover:text-rose-600"
                  onClick={() => {
                    onSelectRecipient?.(null);
                    setSearchQuery('');
                    setSuggestions([]);
                  }}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              {onGiftMessageChange && (
                <Input
                  value={giftMessage}
                  onChange={(e) => onGiftMessageChange(e.target.value)}
                  maxLength={140}
                  placeholder={t('phase7.gift.optional_note_placeholder')}
                  className="bg-slate-50 text-xs h-8"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

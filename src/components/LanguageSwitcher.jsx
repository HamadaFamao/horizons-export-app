import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Globe, Check, ChevronDown, Search, X, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguage,
  applyDocumentDirection,
  persistLanguageLocally,
  ensureLocaleLoaded,
  isLocaleBundleLoaded,
  syncLanguagePreferenceToDb,
  getLoadingLanguage,
  subscribeLanguageLoading,
} from '@/i18n';
import { cn } from '@/lib/utils';

const filterLanguageOptions = (languages, rawQuery) => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return languages;

  return languages.filter((lang) => {
    const aliasMatch = Array.isArray(lang.aliases)
      ? lang.aliases.some((alias) => String(alias).toLowerCase().includes(query))
      : false;

    return (
      lang.label.toLowerCase().includes(query) ||
      lang.englishName.toLowerCase().includes(query) ||
      lang.code.toLowerCase().includes(query) ||
      lang.shortLabel.toLowerCase().includes(query) ||
      lang.dir.toLowerCase() === query ||
      aliasMatch
    );
  });
};

export function LanguageSwitcher({
  variant = 'compact',
  align = 'end',
  className = '',
}) {
  const { t, i18n } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [switchingCode, setSwitchingCode] = useState(null);
  const [globalLoadingCode, setGlobalLoadingCode] = useState(() => getLoadingLanguage());
  const searchInputRef = useRef(null);

  useEffect(() => {
    return subscribeLanguageLoading((nextCode) => {
      setGlobalLoadingCode(nextCode);
    });
  }, []);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (searchInputRef.current && window.innerWidth >= 640) {
        searchInputRef.current.focus({ preventScroll: true });
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  const currentCode = normalizeLanguage(i18n.language || i18n.resolvedLanguage || 'en');
  const currentOption =
    SUPPORTED_LANGUAGES.find((item) => item.code === currentCode) || SUPPORTED_LANGUAGES[1];

  const activeLoadingCode = switchingCode || globalLoadingCode;
  const isBusy = Boolean(activeLoadingCode);

  const filteredLanguages = useMemo(
    () => filterLanguageOptions(SUPPORTED_LANGUAGES, searchQuery),
    [searchQuery]
  );

  const handleSelectLanguage = async (nextCode) => {
    const normalized = normalizeLanguage(nextCode);
    if (normalized === currentCode && isLocaleBundleLoaded(normalized)) {
      setOpen(false);
      return;
    }

    setSwitchingCode(normalized);
    try {
      await ensureLocaleLoaded(normalized);
      applyDocumentDirection(normalized);
      persistLanguageLocally(normalized, true);
      await i18n.changeLanguage(normalized, { skipDbSync: true });
      setOpen(false);
      void syncLanguagePreferenceToDb(normalized);
    } finally {
      setSwitchingCode(null);
    }
  };

  const stopMenuKeyPropagation = (event) => {
    if (event.key !== 'Escape') {
      event.stopPropagation();
    }
  };

  if (variant === 'inline') {
    return (
      <div
        className={cn('space-y-2.5', className)}
        role="group"
        aria-label={t('common.select_language', 'Select Language')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={stopMenuKeyPropagation}
            placeholder={t('common.search_language', 'Search languages...')}
            aria-label={t('common.search_language', 'Search languages...')}
            className="w-full h-9 rounded-lg border border-border bg-background ps-8 pe-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-[color:var(--famo-cyan)] focus:outline-none focus:ring-2 focus:ring-[color:var(--famo-cyan)]/20 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('common.close', 'Clear')}
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {isBusy && (
          <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-[color:var(--famo-cyan-deep)]">
            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
            <span>{t('common.loading_language', 'Loading language...')}</span>
          </div>
        )}

        <div className="max-h-56 overflow-y-auto overscroll-contain space-y-1 pe-0.5">
          {filteredLanguages.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {t('common.no_languages_found', 'No matching languages')}
            </p>
          ) : (
            filteredLanguages.map((lang) => {
              const isActive = lang.code === currentCode;
              const isRowLoading = activeLoadingCode === lang.code;
              const isRtlLang = lang.dir === 'rtl';

              return (
                <button
                  key={lang.code}
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={cn(
                    'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors border text-start',
                    isActive
                      ? 'bg-accent/70 border-[color:var(--famo-cyan)] text-accent-foreground font-semibold'
                      : 'bg-card border-border text-foreground hover:bg-muted/60'
                  )}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="text-sm leading-none shrink-0" aria-hidden="true">
                      {lang.flag}
                    </span>
                    <span className="truncate font-medium">{lang.label}</span>
                    {lang.englishName !== lang.label && (
                      <span className="truncate text-[11px] text-muted-foreground font-normal">
                        ({lang.englishName})
                      </span>
                    )}
                  </span>

                  <span className="flex items-center gap-1 shrink-0">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {lang.shortLabel}
                    </span>
                    <span
                      className={cn(
                        'rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                        isRtlLang
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          : 'bg-muted/80 text-muted-foreground border border-border'
                      )}
                    >
                      {lang.dir.toUpperCase()}
                    </span>
                    {isRowLoading ? (
                      <Loader2 className="h-3.5 w-3.5 text-[color:var(--famo-cyan-deep)] animate-spin ms-0.5" />
                    ) : (
                      isActive && (
                        <Check className="h-3.5 w-3.5 text-[color:var(--famo-cyan-deep)] ms-0.5" />
                      )
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t('common.select_language', 'Select Language')}
          className={cn(
            'h-9 rounded-full border-border bg-card/90 hover:bg-accent/60 hover:border-[color:var(--famo-cyan)] text-foreground gap-1.5 px-2.5 shadow-sm transition-all',
            variant === 'full' && 'px-3.5',
            className
          )}
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 text-[color:var(--famo-cyan-deep)] shrink-0 animate-spin" />
          ) : (
            <Globe className="h-4 w-4 text-[color:var(--famo-cyan-deep)] shrink-0" />
          )}

          {variant === 'full' ? (
            <span className="flex items-center gap-1.5">
              <span className="text-xs font-semibold">{currentOption.label}</span>
              <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent-foreground">
                {currentOption.shortLabel}
              </span>
              {currentOption.dir === 'rtl' && (
                <span className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  RTL
                </span>
              )}
            </span>
          ) : (
            <span className="text-xs font-semibold tracking-wide">{currentOption.shortLabel}</span>
          )}

          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align={align}
        className="w-72 sm:w-80 rounded-2xl p-2 shadow-xl border-border bg-popover text-popover-foreground"
      >
        <DropdownMenuLabel className="px-2 py-1 text-xs font-semibold text-muted-foreground flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-[color:var(--famo-cyan-deep)]" />
            <span>{t('common.select_language', 'Select Language')}</span>
          </span>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">
            {SUPPORTED_LANGUAGES.length}
          </span>
        </DropdownMenuLabel>

        <div className="px-1 pt-1.5 pb-1">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={stopMenuKeyPropagation}
              placeholder={t('common.search_language', 'Search languages...')}
              aria-label={t('common.search_language', 'Search languages...')}
              className="w-full h-8 rounded-lg border border-border bg-background ps-8 pe-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-[color:var(--famo-cyan)] focus:outline-none focus:ring-2 focus:ring-[color:var(--famo-cyan)]/20 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('common.close', 'Clear')}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isBusy && (
          <div className="mx-1 mb-1 flex items-center gap-1.5 rounded-lg bg-accent/60 px-2.5 py-1 text-[11px] font-medium text-accent-foreground">
            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
            <span>{t('common.loading_language', 'Loading language...')}</span>
          </div>
        )}

        <DropdownMenuSeparator />

        <div
          role="listbox"
          aria-label={t('common.select_language', 'Select Language')}
          className="max-h-72 overflow-y-auto overscroll-contain space-y-0.5 pe-0.5"
        >
          {filteredLanguages.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              {t('common.no_languages_found', 'No matching languages')}
            </div>
          ) : (
            filteredLanguages.map((lang) => {
              const isActive = lang.code === currentCode;
              const isRowLoading = activeLoadingCode === lang.code;
              const isRtlLang = lang.dir === 'rtl';

              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={isBusy}
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={cn(
                    'w-full cursor-pointer rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-sm transition-colors text-start',
                    isActive
                      ? 'bg-accent text-accent-foreground font-semibold'
                      : 'text-popover-foreground hover:bg-muted/70 focus:bg-muted/70 focus:outline-none',
                    isBusy && !isRowLoading && 'opacity-60'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="text-base leading-none shrink-0" aria-hidden="true">
                      {lang.flag}
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="truncate text-xs sm:text-sm leading-tight">
                        {lang.label}
                      </span>
                      {lang.englishName !== lang.label && (
                        <span className="truncate text-[11px] text-muted-foreground font-normal leading-tight">
                          {lang.englishName}
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                        isActive
                          ? 'bg-[color:var(--famo-cyan)]/20 text-[color:var(--famo-cyan-deep)]'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {lang.shortLabel}
                    </span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                        isRtlLang
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          : 'bg-muted/60 text-muted-foreground border border-border'
                      )}
                    >
                      {lang.dir.toUpperCase()}
                    </span>
                    {isRowLoading ? (
                      <Loader2 className="h-4 w-4 text-[color:var(--famo-cyan-deep)] animate-spin shrink-0" />
                    ) : isActive ? (
                      <Check className="h-4 w-4 text-[color:var(--famo-cyan-deep)] shrink-0" />
                    ) : (
                      <span className="w-4 shrink-0" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default LanguageSwitcher;

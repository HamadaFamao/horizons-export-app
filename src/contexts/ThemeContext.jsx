import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);
const STORAGE_KEY = 'famo-theme';
const THEMES = new Set(['light', 'dark', 'system']);

function readPreference() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return THEMES.has(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function resolveTheme(preference) {
  if (preference !== 'system') return preference;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(preference) {
  const resolved = resolveTheme(preference);
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.themePreference = preference;
  root.style.colorScheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#191b1d' : '#faf9f6');
}

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(readPreference);

  useLayoutEffect(() => {
    applyTheme(preference);

    if (preference !== 'system' || !window.matchMedia) return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyTheme('system');
    media.addEventListener?.('change', handleChange);
    return () => media.removeEventListener?.('change', handleChange);
  }, [preference]);

  const setTheme = useCallback((nextPreference) => {
    if (!THEMES.has(nextPreference)) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, nextPreference);
    } catch {
      // The current session still follows the selection if storage is unavailable.
    }
    setPreference(nextPreference);
  }, []);

  const value = useMemo(() => ({ preference, setTheme }), [preference, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
}

import { useEffect, useState } from 'react';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * Returns the resolved boolean dark-mode state, reacting to both ThemeContext preference
 * and OS `prefers-color-scheme` changes when set to `system`.
 */
export default function useIsDarkMode() {
  const { preference = 'system' } = useTheme();

  const compute = () => {
    if (preference === 'dark') return true;
    if (preference === 'light') return false;
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return true;
    }
    return Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches
    );
  };

  const [isDark, setIsDark] = useState(compute);

  useEffect(() => {
    setIsDark(compute());
    if (preference !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setIsDark(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preference]);

  return isDark;
}

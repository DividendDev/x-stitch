import { useEffect, useState } from 'react';
import type { Theme } from '../canvas/renderer';
import { useSetting } from './settings';

export type ThemeSetting = 'system' | Theme;

const query = () =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

/** The light/dark theme in effect: the 'theme' setting, or the system's when 'system'. */
export function useTheme(): Theme {
  const [setting] = useSetting<ThemeSetting>('theme', 'system');
  const [systemDark, setSystemDark] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const fn = () => setSystemDark(q.matches);
    q.addEventListener('change', fn);
    return () => q.removeEventListener('change', fn);
  }, []);
  return setting === 'system' ? (systemDark ? 'dark' : 'light') : setting;
}

/** Apply the theme to the document (CSS variables and the browser chrome colour). */
export function useDocumentTheme() {
  const theme = useTheme();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#1d1b19' : '#f4efe6');
  }, [theme]);
}

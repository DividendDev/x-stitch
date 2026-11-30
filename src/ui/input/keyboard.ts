import { useEffect, useRef } from 'react';
import { isTyping } from './PointerInput';

/**
 * Keyboard shortcuts. Keys are matched against a normalised combo string such
 * as "mod+z", "mod+shift+z", "f", "+", "0". "mod" is Ctrl (Windows) or Cmd (iPad/macOS keyboards).
 */
export function useShortcuts(map: Record<string, () => void>) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const combo = [
        e.ctrlKey || e.metaKey ? 'mod' : '',
        e.shiftKey && key.length > 1 ? 'shift' : '',
        key,
      ]
        .filter(Boolean)
        .join('+');
      // Shifted printable keys ("+", "Z") arrive already shifted; also try the shift+letter form.
      const alt = e.shiftKey && /^[a-z]$/.test(key) ? combo.replace(key, `shift+${key}`) : null;
      const fn = (alt && ref.current[alt]) || ref.current[combo];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

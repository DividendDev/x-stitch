import type { PaletteEntry } from '../../core/pattern/model';
import { useThreadLibrary } from '../app/threads';

export function EquivalentNote({ entry, brand }: { entry: PaletteEntry; brand: string }) {
  const lib = useThreadLibrary();
  if (!brand || brand === entry.thread.brand || !lib.has(brand) || entry.blend) return null;
  const [e] = lib.equivalents({ ...entry.thread, rgb: entry.rgb }, brand);
  if (!e) return null;
  return (
    <span
      className="equiv"
      title={
        e.kind === 'official' ? 'Official equivalent' : `Nearest colour, ΔE ${e.dE.toFixed(1)}`
      }
    >
      {e.kind === 'official' ? '=' : '≈'} {brand} {e.thread.code}
    </span>
  );
}

import { useMemo, useState } from 'react';
import { rgbToLab } from '../../core/color/convert';
import { threadsByDistance } from '../../core/palette/snap';
import { DMC, type Thread } from '../../core/palette/threads';
import { Sheet } from '../components/Sheet';
import { Swatch } from '../components/controls';

export function ThreadPicker({
  near,
  exclude,
  onPick,
  onClose,
}: {
  near: readonly number[];
  exclude?: string;
  onPick(t: Thread): void;
  onClose(): void;
}) {
  const [q, setQ] = useState('');
  const sorted = useMemo(
    () => threadsByDistance(...rgbToLab(near[0], near[1], near[2]), DMC),
    [near],
  );
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const items = sorted.filter((t) => t.thread.code !== exclude);
    if (!s) return items.slice(0, 80);
    return items.filter(
      (t) => t.thread.code.toLowerCase().startsWith(s) || t.thread.name.toLowerCase().includes(s),
    );
  }, [q, sorted, exclude]);

  return (
    <Sheet title="Thread" onClose={onClose}>
      <input
        className="search"
        type="search"
        placeholder="DMC code or name"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <ul className="thread-list">
        {list.map(({ thread, distance }) => (
          <li key={thread.code}>
            <button type="button" onClick={() => onPick(thread)}>
              <Swatch rgb={thread.rgb} />
              <span className="code">{thread.code}</span>
              <span className="name">{thread.name}</span>
              <span className="muted">ΔE {distance.toFixed(1)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

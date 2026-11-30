import { useEffect, useMemo, useState } from 'react';
import type { Pattern } from '../../core/pattern/model';
import { getPattern } from '../../storage/repo';
import { navigate } from '../app/router';
import { PatternCanvas } from '../canvas/PatternCanvas';
import type { RenderOptions } from '../canvas/renderer';
import { IconButton } from '../components/controls';

export function TrackerScreen({ id }: { id: string }) {
  const [pattern, setPattern] = useState<Pattern | null>(null);
  useEffect(() => {
    void getPattern(id).then((p) => (p ? setPattern(p) : navigate({ name: 'library' }, true)));
  }, [id]);
  const options = useMemo<RenderOptions>(() => ({ mode: 'auto', focus: null }), []);
  return (
    <div className="screen tracker">
      <header className="topbar">
        <IconButton icon="back" label="Library" onClick={() => navigate({ name: 'library' })} />
        <h1>{pattern?.title}</h1>
      </header>
      {pattern && <PatternCanvas model={pattern} options={options} />}
    </div>
  );
}

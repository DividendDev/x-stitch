import { useEffect, useState } from 'react';
import type { Pattern, Progress } from '../../core/pattern/model';
import { listPatterns } from '../../storage/repo';
import { navigate } from '../app/router';
import { Icon } from '../components/Icon';

export function LibraryScreen() {
  const [items, setItems] = useState<{ pattern: Pattern; progress?: Progress }[] | null>(null);
  useEffect(() => {
    void listPatterns().then(setItems);
  }, []);
  return (
    <div className="screen library">
      <header className="topbar">
        <h1>X-Stitch</h1>
        <div className="spacer" />
        <button type="button" className="btn primary" onClick={() => navigate({ name: 'new' })}>
          <Icon name="plus" size={20} /> New
        </button>
      </header>
      <ul>
        {items?.map(({ pattern }) => (
          <li key={pattern.id}>
            <a href={`#/p/${pattern.id}`}>{pattern.title}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

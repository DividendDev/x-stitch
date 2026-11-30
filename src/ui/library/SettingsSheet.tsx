import { useRef, useState, type ReactNode } from 'react';
import { useSetting } from '../app/settings';
import { importThreadFile, removeThreadChart, useThreadLibrary } from '../app/threads';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';

/** App-wide settings. Later sections (sync, backup, theme…) plug in via `children`. */
export function SettingsSheet({
  onClose,
  onToast,
  children,
}: {
  onClose(): void;
  onToast(msg: string): void;
  children?: ReactNode;
}) {
  const lib = useThreadLibrary();
  const brands = lib.brands();
  const [eqBrand, setEqBrand] = useSetting<string>('equivalentBrand', '');
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const names = await importThreadFile(file);
      onToast(`Added ${names.join(', ')}`);
    } catch (e) {
      onToast((e as Error).message);
    }
  };

  return (
    <Sheet title="Settings" onClose={onClose}>
      <section className="settings-section">
        <h3>Thread charts</h3>
        <ul className="brand-list">
          {brands.map((b) => (
            <li key={b.id}>
              <span className="brand-name">{b.name}</span>
              <span className="muted">
                {b.count} {b.derivedFrom ? `→ ${b.derivedFrom}` : 'colours'}
              </span>
              <div className="spacer" />
              {!b.builtin &&
                (confirmRemove === b.id ? (
                  <>
                    <button type="button" className="chip" onClick={() => setConfirmRemove(null)}>
                      Keep
                    </button>
                    <button
                      type="button"
                      className="chip danger"
                      onClick={async () => {
                        setConfirmRemove(null);
                        await removeThreadChart(b.id);
                      }}
                    >
                      <Icon name="trash" size={18} /> Remove
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="chip"
                    aria-label={`Remove ${b.name}`}
                    onClick={() => setConfirmRemove(b.id)}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                ))}
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={20} /> Import chart
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.csv,application/json,text/csv"
          hidden
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </section>

      {brands.length > 1 && (
        <section className="settings-section">
          <h3>Show equivalents in</h3>
          <div className="chips" role="radiogroup" aria-label="Show equivalents in">
            {[{ id: '', name: 'Off' }, ...brands].map((b) => (
              <button
                key={b.id || 'off'}
                type="button"
                role="radio"
                aria-checked={eqBrand === b.id}
                className={`chip ${eqBrand === b.id ? 'on' : ''}`}
                onClick={() => setEqBrand(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {children}
    </Sheet>
  );
}

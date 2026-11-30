import { isIdentity, NO_ADJUST, type Adjust } from '../../core/image/adjust';
import { Field, Slider } from '../components/controls';
import { Icon } from '../components/Icon';

const ROWS: [keyof Adjust, string][] = [
  ['brightness', 'Brightness'],
  ['contrast', 'Contrast'],
  ['saturation', 'Saturation'],
  ['gamma', 'Midtones'],
];

export function AdjustPanel({ value, onChange }: { value: Adjust; onChange(a: Adjust): void }) {
  const changed = !isIdentity(value);
  return (
    <details className="adjust" open={changed || undefined}>
      <summary className="field-label">
        Adjust image {changed && <span className="dot" aria-label="adjusted" />}
      </summary>
      {ROWS.map(([k, label]) => (
        <Field key={k} label={label} value={Math.round(value[k] * 100)}>
          <Slider
            label={label}
            value={Math.round(value[k] * 100)}
            min={-100}
            max={100}
            onChange={(v) => onChange({ ...value, [k]: v / 100 })}
          />
        </Field>
      ))}
      {changed && (
        <button type="button" className="chip" onClick={() => onChange(NO_ADJUST)}>
          <Icon name="refresh" size={18} /> Reset
        </button>
      )}
    </details>
  );
}

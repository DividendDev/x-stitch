import { isIdentity, NO_ADJUST, type Adjust } from '../../core/image/adjust';
import { Field, Slider } from '../components/controls';
import { Icon } from '../components/Icon';
import { InfoTip } from '../components/InfoTip';

const ROWS: [keyof Adjust, string, string][] = [
  ['brightness', 'Brightness', 'Lightens or darkens the whole picture before choosing threads.'],
  [
    'contrast',
    'Contrast',
    'Pushes lights lighter and darks darker. A little extra helps pictures that look flat or misty once stitched.',
  ],
  [
    'saturation',
    'Saturation',
    'How strong the colours are. Lower it for softer, vintage tones; raise it for bolder colours.',
  ],
  [
    'gamma',
    'Midtones',
    'Lightens or darkens the middle tones while keeping the lightest and darkest parts. Useful for faces in shadow.',
  ],
];

export function AdjustPanel({ value, onChange }: { value: Adjust; onChange(a: Adjust): void }) {
  const changed = !isIdentity(value);
  return (
    <details className="adjust" open={changed || undefined}>
      <summary className="field-label">
        Adjust image
        <InfoTip label="Adjust image">
          Changes the picture before it becomes stitches. The photo itself is not changed.
        </InfoTip>{' '}
        {changed && <span className="dot" aria-label="adjusted" />}
      </summary>
      {ROWS.map(([k, label, info]) => (
        <Field key={k} label={label} value={Math.round(value[k] * 100)} info={info}>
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

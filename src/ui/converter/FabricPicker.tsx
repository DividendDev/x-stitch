import { FABRICS, type Fabric } from '../../core/pattern/model';

const hex = (rgb: readonly number[]) =>
  '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');

export function FabricPicker({ value, onChange }: { value: Fabric; onChange(f: Fabric): void }) {
  const preset = FABRICS.find((f) => f.name === value.name);
  return (
    <div className="chips fabric-chips" role="group" aria-label="Fabric colour">
      {FABRICS.map((f) => (
        <button
          key={f.name}
          type="button"
          className={`chip ${preset === f ? 'on' : ''}`}
          aria-pressed={preset === f}
          onClick={() => onChange(f)}
        >
          <span className="fabric-dot" style={{ background: hex(f.rgb) }} />
          {f.name}
        </button>
      ))}
      <label className={`chip ${preset ? '' : 'on'}`}>
        <input
          type="color"
          className="fabric-custom"
          value={hex(value.rgb)}
          aria-label="Custom fabric colour"
          onChange={(e) => {
            const v = parseInt(e.target.value.slice(1), 16);
            onChange({ name: 'Custom', rgb: [(v >> 16) & 255, (v >> 8) & 255, v & 255] });
          }}
        />
        Custom
      </label>
    </div>
  );
}

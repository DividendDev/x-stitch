import type { ReactNode } from 'react';
import { InfoTip } from './InfoTip';
import { Icon, type IconName } from './Icon';

export function IconButton({
  icon,
  label,
  onClick,
  active,
  disabled,
  className,
}: {
  icon: IconName;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${active ? 'active' : ''} ${className ?? ''}`}
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Field({
  label,
  value,
  info,
  children,
}: {
  label: string;
  value?: ReactNode;
  /** Explanation shown from an "i" button next to the label. */
  info?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <div className="field-head">
        <span className="field-label">
          {label}
          {info && <InfoTip label={label}>{info}</InfoTip>}
        </span>
        {value !== undefined && <span className="field-value">{value}</span>}
      </div>
      {children}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(v: number): void;
  label: string;
}) {
  return (
    <input
      type="range"
      className="slider"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ ['--pct' as string]: `${((value - min) / (max - min)) * 100}%` }}
    />
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange(v: T): void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange(v: boolean): void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function Swatch({
  rgb,
  symbol,
  size = 32,
}: {
  rgb: readonly number[];
  symbol?: string;
  size?: number;
}) {
  const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return (
    <span
      className="swatch"
      style={{
        width: size,
        height: size,
        background: `rgb(${rgb.join(',')})`,
        color: lum > 0.55 ? '#2f2a26' : '#fff',
        fontSize: size * 0.55,
      }}
    >
      {symbol}
    </span>
  );
}

import type { PaletteEntry } from '../../core/pattern/model';
import type { ProgressState } from '../../core/progress/tracker';
import { Icon } from '../components/Icon';
import { Swatch } from '../components/controls';

export function ThreadDrawer({
  palette,
  state,
  focus,
  onFocus,
}: {
  palette: PaletteEntry[];
  state: ProgressState;
  focus: number | null;
  onFocus(i: number | null): void;
}) {
  return (
    <ul className="drawer-list">
      {palette.map((p, i) => {
        const total = state.totalByColour[i];
        const done = state.doneByColour[i];
        const left = total - done;
        const pct = total ? (100 * done) / total : 100;
        return (
          <li key={i}>
            <button
              type="button"
              className={`drawer-row ${focus === i ? 'selected' : ''} ${left === 0 ? 'complete' : ''}`}
              onClick={() => onFocus(focus === i ? null : i)}
              aria-pressed={focus === i}
            >
              <Swatch rgb={p.rgb} symbol={p.symbol} size={36} />
              <span className="drawer-main">
                <span className="drawer-line">
                  <span className="code">{p.thread.code}</span>
                  <span className="name">{p.name}</span>
                </span>
                <span className="bar">
                  <span style={{ width: `${pct}%`, background: `rgb(${p.rgb.join(',')})` }} />
                </span>
              </span>
              <span className="drawer-left">
                {left === 0 ? <Icon name="check" size={20} /> : left.toLocaleString()}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

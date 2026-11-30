import type { PaletteEntry, ThreadRef } from '../../core/pattern/model';
import type { QualityIssue, QualityReport } from '../../core/pattern/quality';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';

const HEADING = {
  ok: 'Looks good to stitch',
  warn: 'Could stitch up better',
  bad: 'Likely to stitch up poorly',
} as const;

/** What the chart is picking out: an issue, or one look-alike pair (index into report.similar). */
export type QualityHighlight =
  { id: 'confetti' } | { id: 'rare' } | { id: 'similar'; pair?: number };

/** Pairs listed before "and N more". */
const PAIRS_SHOWN = 6;

const code = (t: ThreadRef) => (t.brand === 'DMC' ? t.code : `${t.brand} ${t.code}`);
const label = (p: PaletteEntry) =>
  p.blend ? `${code(p.thread)}+${p.blend.thread.code}` : code(p.thread);
const fmt = (n: number) => n.toLocaleString();

function Swatch({ p }: { p: PaletteEntry }) {
  return <span className="quality-swatch" style={{ background: `rgb(${p.rgb.join(',')})` }} />;
}

/**
 * Summary of the stitchability check, with what to try for each problem. With
 * `onHighlight`, each problem can be picked out on the chart, and look-alike
 * pairs merged in one tap, so you can judge whether a fix is worth it.
 */
export function QualityCard({
  report,
  palette,
  counts,
  active = null,
  onHighlight,
  onMerge,
}: {
  report: QualityReport;
  palette?: readonly PaletteEntry[];
  counts?: ArrayLike<number>;
  active?: QualityHighlight | null;
  onHighlight?(h: QualityHighlight | null): void;
  onMerge?(from: number, into: number): void;
}) {
  const lone = Math.round(report.lonePct * 100);
  const same = (h: QualityHighlight) =>
    active?.id === h.id && (h.id !== 'similar' || (active as { pair?: number }).pair === h.pair);
  const toggle = (h: QualityHighlight) => onHighlight?.(same(h) ? null : h);

  const ShowButton = ({ h, text = 'Show on chart' }: { h: QualityHighlight; text?: string }) => (
    <button
      type="button"
      className={`chip small ${same(h) ? 'on' : ''}`}
      aria-pressed={same(h)}
      onClick={() => toggle(h)}
    >
      <Icon name={same(h) ? 'close' : 'eye'} size={16} /> {same(h) ? 'Hide' : text}
    </button>
  );

  const pairs = (i: QualityIssue) => {
    if (i.id !== 'similar' || !palette) return null;
    return (
      <ul className="quality-pairs">
        {report.similar.slice(0, PAIRS_SHOWN).map((s, k) => {
          const [a, b] = [palette[s.a], palette[s.b]];
          if (!a || !b) return null;
          const na = counts?.[s.a] ?? 0;
          const nb = counts?.[s.b] ?? 0;
          // Merge the one with fewer stitches into the other.
          const [from, into] = na < nb ? [s.a, s.b] : [s.b, s.a];
          return (
            <li key={`${label(a)}~${label(b)}`}>
              <span className="quality-pair">
                <Swatch p={a} /> {label(a)} <span className="muted">({fmt(na)})</span>
                <span className="muted">≈</span>
                <Swatch p={b} /> {label(b)} <span className="muted">({fmt(nb)})</span>
              </span>
              <span className="quality-actions">
                <ShowButton h={{ id: 'similar', pair: k }} text="Show" />
                {onMerge && (
                  <button
                    type="button"
                    className="chip small"
                    title={`Stitch the ${fmt(Math.min(na, nb))} stitches of ${label(palette[from])} in ${label(palette[into])}`}
                    onClick={() => {
                      onHighlight?.(null);
                      onMerge(from, into);
                    }}
                  >
                    <Icon name="merge" size={16} /> Merge
                  </button>
                )}
              </span>
            </li>
          );
        })}
        {report.similar.length > PAIRS_SHOWN && (
          <li className="muted">and {report.similar.length - PAIRS_SHOWN} more</li>
        )}
      </ul>
    );
  };

  return (
    <details className={`quality ${report.level}`} open={report.level !== 'ok' || undefined}>
      <summary>
        <span className="quality-badge" aria-hidden="true">
          {report.level === 'ok' ? <Icon name="check" size={16} /> : '!'}
        </span>
        <span className="quality-title">{HEADING[report.level]}</span>
        <InfoTip label="Stitchability check">
          Some pictures, especially AI-generated ones with soft glows, fine texture and smooth
          gradients, look fine on screen but stitch up speckled and muddy. This checks for lone
          stitches, look-alike colours, colours with hardly any stitches, and pictures too small for
          the pattern. Use Show on chart to see where a problem is and judge whether it matters.
        </InfoTip>
        {report.level === 'ok' && (
          <span className="muted quality-sum">
            {lone}% lone stitches
            {report.similarPairs > 0 && ` · ${report.similarPairs} look-alike pairs`}
          </span>
        )}
      </summary>
      {report.issues.length > 0 && (
        <ul>
          {report.issues.map((i) => (
            <li key={i.id} className={i.level}>
              <strong>{i.title}</strong>
              <span>{i.detail}</span>
              <span className="quality-fix">Try: {i.fix}</span>
              {onHighlight && i.id !== 'upscaled' && (
                <span className="quality-actions">
                  <ShowButton
                    h={i.id === 'similar' ? { id: 'similar' } : { id: i.id }}
                    text={i.id === 'similar' ? 'Show all on chart' : 'Show on chart'}
                  />
                </span>
              )}
              {onHighlight && pairs(i)}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

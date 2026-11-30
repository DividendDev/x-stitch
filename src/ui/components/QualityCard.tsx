import type { QualityReport } from '../../core/pattern/quality';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';

const HEADING = {
  ok: 'Looks good to stitch',
  warn: 'Could stitch up better',
  bad: 'Likely to stitch up poorly',
} as const;

/** Summary of the stitchability check, with what to try for each problem. */
export function QualityCard({ report }: { report: QualityReport }) {
  const lone = Math.round(report.lonePct * 100);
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
          the pattern.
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
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

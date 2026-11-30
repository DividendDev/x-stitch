import type { Pattern } from '../../core/pattern/model';
import { deliverFile, safeFileName } from '../../export/deliver';

export async function exportPdf(pattern: Pattern): Promise<boolean> {
  const { exportPatternPdf } = await import('../../export/pdf');
  const blob = await exportPatternPdf(pattern);
  const file = new File([blob], `${safeFileName(pattern.title)}.pdf`, { type: 'application/pdf' });
  return deliverFile(file);
}

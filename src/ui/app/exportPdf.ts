import { DEFAULT_PDF_OPTIONS, type PdfOptions } from '../../core/chart/pdfLayout';
import type { Pattern } from '../../core/pattern/model';
import { deliverFile, safeFileName } from '../../export/deliver';
import { getThreadLibrary } from './threads';

export async function exportPdf(
  pattern: Pattern,
  options: PdfOptions = DEFAULT_PDF_OPTIONS,
): Promise<boolean> {
  const { exportPatternPdf } = await import('../../export/pdf');
  const lib = getThreadLibrary();
  const brand = options.equivalents;
  const blob = await exportPatternPdf(pattern, options, {
    equivalent: (entry) => {
      if (!brand || !lib.has(brand)) return undefined;
      const one = (t: { brand: string; code: string }, rgb: readonly number[]) => {
        if (t.brand === brand) return t.code;
        const [e] = lib.equivalents({ ...t, rgb }, brand);
        return e ? `${e.kind === 'official' ? '' : '≈ '}${e.thread.code}` : undefined;
      };
      const a = one(entry.thread, entry.rgb);
      if (!entry.blend) return a;
      const b = one(entry.blend.thread, entry.blend.rgb);
      return a && b ? `${a} + ${b}` : undefined;
    },
  });
  const file = new File([blob], `${safeFileName(pattern.title)}.pdf`, { type: 'application/pdf' });
  return deliverFile(file);
}

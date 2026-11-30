import { describe, expect, it } from 'vitest';
import { pdfText } from '../../src/export/pdf';

describe('pdfText', () => {
  it('keeps Latin-1 and WinAnsi punctuation', () => {
    expect(pdfText('Crème × 3 · “quoted” – €5 …')).toBe('Crème × 3 · “quoted” – €5 …');
  });

  it('replaces characters the standard fonts cannot draw', () => {
    expect(pdfText('≈ Orange (DMC 721)')).toBe('~ Orange (DMC 721)');
    expect(pdfText('A → B 🧵 中')).toBe('A -> B ?? ?');
  });
});

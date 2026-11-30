import { describe, expect, it } from 'vitest';
import dmc from '../../src/data/dmc.json';

describe('dmc.json', () => {
  it('has unique codes and valid RGB', () => {
    const codes = new Set(dmc.map((t) => t.code));
    expect(codes.size).toBe(dmc.length);
    expect(dmc.length).toBeGreaterThan(450);
    for (const t of dmc) {
      expect(t.rgb).toHaveLength(3);
      for (const v of t.rgb) expect(v >= 0 && v <= 255).toBe(true);
    }
  });
});

import { describe, expect, it } from 'vitest';
import dmc from '../../../src/data/dmc.json';
import { DMC, findDmc } from '../../../src/core/palette/threads';

describe('DMC palette', () => {
  it('has unique codes and valid RGB', () => {
    expect(new Set(dmc.map((t) => t.code)).size).toBe(dmc.length);
    expect(dmc.length).toBeGreaterThan(450);
    for (const t of dmc) {
      expect(t.rgb).toHaveLength(3);
      for (const v of t.rgb) expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
      expect(t.name.length).toBeGreaterThan(0);
    }
  });

  it('precomputes Lab and looks up by code', () => {
    expect(DMC).toHaveLength(dmc.length);
    expect(findDmc('310')?.name).toBe('Black');
    expect(findDmc('310')?.lab[0]).toBeCloseTo(0, 5);
    expect(findDmc('B5200')?.lab[0]).toBeCloseTo(100, 2);
    expect(findDmc('nope')).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { rgbToLab } from '../../../src/core/color/convert';
import { choiceKey, chooseThread, mixThreads } from '../../../src/core/palette/blend';
import { makeThreads } from '../../../src/core/palette/threads';

const [black, white, red] = makeThreads('T', [
  { code: 'k', name: 'black', rgb: [0, 0, 0] },
  { code: 'w', name: 'white', rgb: [255, 255, 255] },
  { code: 'r', name: 'red', rgb: [200, 0, 0] },
]);

describe('blends', () => {
  it('mixes in linear light (black + white is a light grey, not 128)', () => {
    const m = mixThreads(black, white);
    expect(m.rgb[0]).toBe(m.rgb[1]);
    expect(m.rgb[0]).toBeGreaterThan(180);
    expect(m.rgb[0]).toBeLessThan(195);
  });

  it('picks a blend only when it clearly beats every single thread', () => {
    const grey = rgbToLab(188, 188, 188);
    const off = chooseThread(grey, [black, white, red], { blends: false });
    expect(off.second).toBeUndefined();
    const on = chooseThread(grey, [black, white, red], { blends: true });
    expect(on.second).toBeDefined();
    expect(choiceKey(on)).toBe('T:k+T:w');
    // Pure white is matched exactly by a single thread.
    const w = chooseThread(rgbToLab(255, 255, 255), [black, white, red], { blends: true });
    expect(w.second).toBeUndefined();
  });

  it('keys a blend the same in either order', () => {
    const a = { thread: black, second: white, ...mixThreads(black, white) };
    const b = { thread: white, second: black, ...mixThreads(white, black) };
    expect(choiceKey(a)).toBe(choiceKey(b));
  });
});

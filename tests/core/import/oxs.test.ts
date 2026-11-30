import { describe, expect, it } from 'vitest';
import { parseOxs, type KnownThread } from '../../../src/core/import/oxs';
import { EMPTY, type ThreadRef } from '../../../src/core/pattern/model';

const KNOWN: KnownThread[] = [
  { brand: 'DMC', code: '310', name: 'Black', rgb: [0, 0, 0] },
  { brand: 'DMC', code: '666', name: 'Bright Red', rgb: [227, 29, 66] },
  { brand: 'DMC', code: '158', name: 'Cornflower Blue MD VY DK', rgb: [76, 82, 110] },
  { brand: 'DMC', code: '208', name: 'Lavender VY DK', rgb: [131, 91, 139] },
  { brand: 'Anchor', code: '403', name: 'Black', rgb: [0, 0, 0] },
];
const findThread = (ref: ThreadRef) =>
  KNOWN.find((t) => t.brand.toLowerCase() === ref.brand.toLowerCase() && t.code === ref.code);

/** A small chart written by hand to cover each stitch type and file quirk. */
const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<chart>
  <format comments01="Open Cross Stitch" />
  <properties oxsversion="1.0" software="Hand" chartheight="4" chartwidth="5"
    charttitle="Little Fox" stitchesperinch="16" palettecount="9" />
  <palette>
    <palette_item index="0" number="cloth" name="cloth" color="F1E7CD" />
    <palette_item index="1" number="DMC    310" name="Black" color="2C3225" strands="2" symbol="100" />
    <palette_item index="2" number="DMC 666" name="Red" color="E31D42" />
    <palette_item index="3" number="DMC 158 [+]" name="DMC 158 [+] DMC 208" color="66607F" />
    <palette_item index="4" number="Madeira 2400" name="Snow" color="FAFAFA" />
    <palette_item index="5" number="anchor 403" name="Black" color="000000" strands="3" />
    <palette_item index="6" number="DMC 3865" name="Unused" color="FFFFFF" />
  </palette>
  <fullstitches>
    <stitch x="0" y="0" palindex="1" />
    <stitch x="1" y="0" palindex="1" />
    <stitch x="2" y="0" palindex="0" />
    <stitch x="3" y="0" palindex="99" />
    <stitch x="4" y="3" palindex="5" marked="true" />
  </fullstitches>
  <partstitches>
    <partstitch x="0" y="1" palindex1="2" palindex2="0" direction="3" />
    <partstitch x="1" y="1" palindex1="2" palindex2="0" direction="4" />
    <partstitch x="2" y="1" palindex1="2" palindex2="1" direction="1" />
    <partstitch x="3" y="1" palindex1="0" palindex2="3" direction="2" />
    <partstitch x="4" y="1" palindex1="2" palindex2="0" direction="9" />
  </partstitches>
  <backstitches>
    <backstitch x1="0" x2="2" y1="2" y2="2,5" palindex="1" objecttype="backstitch" sequence="0" />
    <backstitch x1="1" x2="1" y1="1" y2="1" palindex="1" objecttype="backstitch" sequence="1" />
    <backstitch x1="61.6" x2="62" y1="56.8" y2="57" palindex="1" objecttype="daisy" sequence="2" />
  </backstitches>
  <ornaments_inc_knots_and_beads>
    <object x1="1" y1="3" palindex="4" objecttype="knot" />
    <object x1="0.5" y1="2.5" palindex="2" objecttype="quarter" />
    <object x1="1.25" y1="2.25" palindex="2" objecttype="quarter" petit="FALSE" />
    <object x1="2" y1="3" palindex="1" objecttype="tent" direction="1" />
    <object x1="3" y1="3" palindex="1" objecttype="tent" direction="2" />
    <object x1="2.1875" y1="2.5" palindex="2" objecttype="bead2mm" />
    <object x1="3" y1="2" palindex="2" objecttype="3x3" />
  </ornaments_inc_knots_and_beads>
  <commentboxes />
</chart>`;

describe('oxs import', () => {
  const r = parseOxs(SAMPLE, { findThread, fallbackTitle: 'fox.oxs' });
  const p = r.pattern;

  it('reads the chart properties and cloth', () => {
    expect(p.title).toBe('Little Fox');
    expect([p.width, p.height]).toEqual([5, 4]);
    expect(p.fabricCount).toBe(16);
    expect(p.fabric?.name).toBe('Cream');
    expect(p.source.kind).toBe('oxs');
  });

  it('keeps used colours only, matched to known threads, in file order', () => {
    expect(p.palette.map((e) => `${e.thread.brand} ${e.thread.code}`)).toEqual([
      'DMC 310',
      'DMC 666',
      'DMC 158',
      'Madeira 2400',
      'Anchor 403',
    ]);
    const [black, red, blend, madeira, anchor] = p.palette;
    expect(black.name).toBe('Black');
    expect(black.rgb).toEqual([0, 0, 0]); // the thread chart's colour, not the file's
    expect(red.name).toBe('Bright Red');
    expect(blend.blend?.thread).toEqual({ brand: 'DMC', code: '208' });
    expect(blend.rgb).not.toEqual(blend.blend!.rgb);
    expect(madeira).toMatchObject({ name: 'Snow', rgb: [250, 250, 250] });
    expect(anchor.strands).toBe(3);
    expect(new Set(p.palette.map((e) => e.symbol)).size).toBe(5);
  });

  it('places full stitches and drops cloth and unknown colours', () => {
    const at = (x: number, y: number) => p.cells[y * p.width + x];
    expect([at(0, 0), at(1, 0), at(2, 0), at(3, 0)]).toEqual([0, 0, EMPTY, EMPTY]);
    expect(at(4, 3)).toBe(4);
    expect(r.counts.full).toBe(3);
  });

  it('maps part stitches: halves, split cells and ornaments', () => {
    const parts = p.partials!.map(({ x, y, palette, kind, dir, corner }) =>
      [x, y, palette, kind, dir ?? corner].join(' '),
    );
    expect(parts).toEqual([
      '0 1 1 half /',
      '1 1 1 half \\',
      '2 1 1 threeQuarter bl',
      '2 1 0 threeQuarter tr',
      '3 1 2 threeQuarter br',
      '0 2 1 petite br',
      '1 2 1 quarter tl',
      '2 3 0 half \\',
      '3 3 0 half /',
    ]);
  });

  it('reads backstitch with fractional and comma coordinates, and knots', () => {
    expect(p.backstitches).toEqual([{ x1: 0, y1: 2, x2: 2, y2: 2.5, palette: 0 }]);
    expect(p.knots).toEqual([{ x: 1, y: 3, palette: 3 }]);
  });

  it('reports what it skipped', () => {
    expect(r.warnings).toEqual([
      "1 thread not in your thread charts; the file's colours are used.",
      '1 bead skipped (not supported).',
      '1 special stitch skipped (not supported).',
      '1 part stitch of an unknown kind skipped.',
      '1 stitch outside the chart dropped.',
      '1 stitch with a missing colour dropped.',
    ]);
  });
});

describe('oxs quirks', () => {
  const wrap = (body: string, props = 'chartwidth="3" chartheight="2"') =>
    `<chart><properties ${props}/><palette><palette_item index="0" number="cloth" color="FFFFFF"/>` +
    `<palette_item index="1" number="310" name="Black" color="000000"/></palette>${body}</chart>`;

  it('takes a bare code as DMC and falls back to the file name for the title', () => {
    const r = parseOxs(wrap('<fullstitches><stitch x="0" y="0" palindex="1"/></fullstitches>'), {
      findThread,
      fallbackTitle: 'owl',
    });
    expect(r.pattern.title).toBe('owl');
    expect(r.pattern.palette[0].thread).toEqual({ brand: 'DMC', code: '310' });
    expect(r.pattern.fabric?.name).toBe('White');
    expect(r.warnings).toEqual([]);
  });

  it('grows the chart to fit stitches and infers a missing size', () => {
    const body = '<fullstitches><stitch x="6" y="1" palindex="1"/></fullstitches>';
    const grown = parseOxs(wrap(body));
    expect([grown.pattern.width, grown.pattern.height]).toEqual([7, 2]);
    expect(grown.warnings.some((w) => /enlarged/.test(w))).toBe(true);
    const inferred = parseOxs(wrap(body, ''));
    expect([inferred.pattern.width, inferred.pattern.height]).toEqual([7, 2]);
  });

  it('reads Embroiderly blend children', () => {
    const src = `<chart><properties chartwidth="1" chartheight="1"/><palette>
      <palette_item index="0" number="cloth" color="FFFFFF"/>
      <palette_item index="1" number="Blend" name="Blend" color="777777" strands="2">
        <blend number="DMC 310" name="Black" color="000000" strands="1"/>
        <blend number="DMC 666" name="Red" color="E31D42" strands="1"/>
      </palette_item></palette>
      <fullstitches><stitch x="0" y="0" palindex="1"/></fullstitches></chart>`;
    const [e] = parseOxs(src, { findThread }).pattern.palette;
    expect(e.thread).toEqual({ brand: 'DMC', code: '310' });
    expect(e.blend?.thread).toEqual({ brand: 'DMC', code: '666' });
    expect(e.strands).toBe(2);
  });

  it('uses the first palette item as cloth when indices are missing', () => {
    const src = `<chart><properties chartwidth="1" chartheight="1"/><palette>
      <palette_item number="cloth" color="22201F"/><palette_item number="DMC 310" color="000000"/>
      </palette><fullstitches><stitch x="0" y="0" palindex="1"/></fullstitches></chart>`;
    const r = parseOxs(src, { findThread });
    expect(r.pattern.fabric?.name).toBe('Black');
    expect(r.pattern.palette[0].name).toBe('Black');
  });

  it('rejects files that are not charts or have no stitches', () => {
    expect(() => parseOxs('{"json": true}')).toThrow(/not a pattern file/);
    expect(() => parseOxs('<html><body/></html>')).toThrow(/not an Open Cross Stitch/);
    expect(() => parseOxs(wrap('<fullstitches/>'))).toThrow(/no stitches/);
    expect(() => parseOxs(wrap('', 'chartwidth="5000" chartheight="2"'))).toThrow(/too large/);
  });
});

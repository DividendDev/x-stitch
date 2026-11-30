import { describe, expect, it } from 'vitest';
import { child, childrenNamed, decodeEntities, parseXml } from '../../../src/core/import/xml';

describe('xml reader', () => {
  it('reads elements, attributes and text, skipping declarations and comments', () => {
    const root = parseXml(
      '\uFEFF' +
        `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE chart>
      <!-- a comment with <tags> -->
      <Chart Version='2'>
        <item a="1" b='two' c=bare d="x &gt; y"/>
        <item a="2"></item>
        <note>Hello &amp; <![CDATA[<raw>]]> &#65;&#x42;</note>
      </Chart>`,
    );
    expect(root.name).toBe('chart');
    expect(root.attrs).toEqual({ version: '2' });
    const items = childrenNamed(root, 'item');
    expect(items.map((i) => i.attrs.a)).toEqual(['1', '2']);
    expect(items[0].attrs).toEqual({ a: '1', b: 'two', c: 'bare', d: 'x > y' });
    expect(child(root, 'note')!.text).toBe('Hello & <raw> AB');
  });

  it('keeps ">" inside quoted attribute values', () => {
    const root = parseXml('<a title="1 > 0" next="ok"><b/></a>');
    expect(root.attrs).toEqual({ title: '1 > 0', next: 'ok' });
    expect(root.children).toHaveLength(1);
  });

  it('tolerates stray and missing end tags', () => {
    const root = parseXml('<a><b><c x="1"></b></stray><d/></a>');
    expect(root.children.map((c) => c.name)).toEqual(['b', 'd']);
    expect(root.children[0].children[0].attrs.x).toBe('1');
  });

  it('rejects input with no element', () => {
    expect(() => parseXml('just text')).toThrow();
    expect(() => parseXml('')).toThrow();
  });

  it('decodes entities and leaves unknown ones alone', () => {
    expect(decodeEntities('&lt;&quot;&apos;&#169;&unknown;&#0;')).toBe('<"\'©&unknown;&#0;');
  });
});

import { describe, expect, it } from 'vitest';
import de from './locales/de.json';
import en from './locales/en.json';

/** Every text path with its placeholders, e.g. "detail.legTitle" → ["n"]. */
function entries(o: unknown, path = ''): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (typeof o === 'string') {
    out.set(path, [...o.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort());
  } else if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      for (const [p, ph] of entries(v, path ? `${path}.${k}` : k)) out.set(p, ph);
    }
  }
  return out;
}

describe('translations', () => {
  const g = entries(de);
  const e = entries(en);

  it('German and English have exactly the same texts', () => {
    expect([...e.keys()].sort()).toEqual([...g.keys()].sort());
  });

  it('and the same placeholders in each text', () => {
    const different = [...g].filter(([k, ph]) => JSON.stringify(e.get(k)) !== JSON.stringify(ph));
    expect(different).toEqual([]);
  });

  it('no empty texts', () => {
    const empty = [...g.keys(), ...e.keys()].filter((k) => {
      const v = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)?.[p], de);
      const w = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)?.[p], en);
      return v === '' || w === '';
    });
    expect(empty).toEqual([]);
  });
});

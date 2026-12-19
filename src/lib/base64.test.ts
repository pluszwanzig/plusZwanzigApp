import { expect, it } from 'vitest';
import { fromBase64, toBase64 } from './base64';

it('decodes Base64 like Node', () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 37) % 256);
  for (const n of [0, 1, 2, 3, 295, 300]) {
    const b64 = Buffer.from(bytes.subarray(0, n)).toString('base64');
    expect(fromBase64(b64)).toEqual(bytes.subarray(0, n));
  }
  expect(() => fromBase64('ab$d')).toThrow();
});

it('encodes Base64 like Node, and round-trips', () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 53) % 256);
  for (const n of [0, 1, 2, 3, 4, 299, 300]) {
    const part = bytes.subarray(0, n);
    expect(toBase64(part)).toBe(Buffer.from(part).toString('base64'));
    expect(fromBase64(toBase64(part))).toEqual(part);
  }
});

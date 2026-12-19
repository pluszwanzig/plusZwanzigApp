import { BitReader } from './bits.ts';
import type { AsnModule, AsnType } from './schema.ts';

/** Decoded ASN.1: objects, lists, numbers, strings, bytes. */
export type AsnValue =
  number | bigint | boolean | string | Uint8Array | AsnValue[] | { [k: string]: AsnValue };

const bitsFor = (range: number): number => (range <= 1 ? 0 : Math.ceil(Math.log2(range)));

/**
 * Decodes ASN.1 UPER (ITU-T X.691, unaligned) using a schema.
 * Covers exactly the subset that FCB 1.3 uses.
 */
export function decodeUper(mod: AsnModule, typeName: string, data: Uint8Array): AsnValue {
  const r = new BitReader(data);
  const t = mod.types[typeName];
  if (!t) throw new Error(`Type ${typeName} missing in schema`);
  const v = decode(mod, t, r);
  if (!r.onlyPaddingLeft()) throw new Error(`${r.bitsLeft} bits not consumed`);
  return v;
}

function resolve(mod: AsnModule, t: AsnType): AsnType {
  while (t.k === 'ref') {
    const target = mod.types[t.name];
    if (!target) throw new Error(`Type ${t.name} missing in schema`);
    t = target;
  }
  return t;
}

/** Unconstrained length determinant (X.691 11.9, unaligned). */
function length(r: BitReader): number {
  if (!r.bit()) return r.uint(7);
  if (!r.bit()) return r.uint(14);
  throw new Error('Fragmented length not supported');
}

/** "Normally small non-negative whole number" (X.691 11.6). */
function smallNumber(r: BitReader): number {
  if (!r.bit()) return r.uint(6);
  return r.uint(length(r) * 8);
}

function signedBytes(b: Uint8Array): number | bigint {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  if (b.length > 0 && b[0]! & 0x80) v -= 1n << BigInt(b.length * 8);
  return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v;
}

/** UTF-8 without TextDecoder, which not every JS engine provides. */
function utf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++]!;
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >> 5 === 0x6) cp = ((c & 0x1f) << 6) | (b[i++]! & 0x3f);
    else if (c >> 4 === 0xe) cp = ((c & 0x0f) << 12) | ((b[i++]! & 0x3f) << 6) | (b[i++]! & 0x3f);
    else cp = ((c & 0x07) << 18) | ((b[i++]! & 0x3f) << 12) | ((b[i++]! & 0x3f) << 6) | (b[i++]! & 0x3f);
    s += String.fromCodePoint(cp);
  }
  return s;
}

function decode(mod: AsnModule, type: AsnType, r: BitReader): AsnValue {
  const t = resolve(mod, type);
  switch (t.k) {
    case 'bool':
      return r.bit();

    case 'int':
      if (t.lb !== undefined && t.ub !== undefined) return t.lb + r.uint(bitsFor(t.ub - t.lb + 1));
      return signedBytes(r.bytesOf(length(r)));

    case 'ia5': {
      let n: number;
      if (t.min !== undefined && t.max !== undefined) n = t.min + r.uint(bitsFor(t.max - t.min + 1));
      else n = length(r);
      let s = '';
      for (let i = 0; i < n; i++) s += String.fromCharCode(r.uint(7));
      return s;
    }

    case 'utf8':
      return utf8(r.bytesOf(length(r)));

    case 'octets': {
      const n =
        t.min !== undefined && t.max !== undefined ? t.min + r.uint(bitsFor(t.max - t.min + 1)) : length(r);
      return r.bytesOf(n);
    }

    case 'enum': {
      if (t.ext && r.bit()) return `ext:${smallNumber(r)}`;
      const idx = r.uint(bitsFor(t.items.length));
      const name = t.items[idx];
      if (name === undefined) throw new Error(`Invalid enumerated value ${idx}`);
      return name;
    }

    case 'seqof': {
      const n = length(r);
      const out: AsnValue[] = [];
      for (let i = 0; i < n; i++) out.push(decode(mod, t.of, r));
      return out;
    }

    case 'choice': {
      if (t.ext && r.bit()) {
        const idx = smallNumber(r);
        r.bytesOf(length(r)); // skip unknown extension as an open type
        return { [`ext:${idx}`]: true };
      }
      const idx = r.uint(bitsFor(t.alts.length));
      const alt = t.alts[idx];
      if (!alt) throw new Error(`Invalid choice ${idx}`);
      return { [alt.name]: decode(mod, alt.type, r) };
    }

    case 'seq': {
      const hasExt = t.ext ? r.bit() : false;
      const present = t.fields.map((f) => (f.optional || f.default !== undefined ? r.bit() : true));
      const out: { [k: string]: AsnValue } = {};
      t.fields.forEach((f, i) => {
        if (present[i]) out[f.name] = decode(mod, f.type, r);
        else if (f.default !== undefined) out[f.name] = f.default;
      });
      if (hasExt) {
        // The schema does not know extensions beyond version 1.3: read the bitmap, skip the contents
        const n = smallNumber(r) + 1;
        const bits: boolean[] = [];
        for (let i = 0; i < n; i++) bits.push(r.bit());
        bits.forEach((b, i) => {
          if (b) {
            r.bytesOf(length(r));
            out[`ext:${i}`] = true;
          }
        });
      }
      return out;
    }

    case 'ref':
      throw new Error('unreachable');
  }
}

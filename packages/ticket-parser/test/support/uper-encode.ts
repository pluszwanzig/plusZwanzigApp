/**
 * Test support only (never shipped in the app): the counterpart to decodeUper. Encodes a value as
 * ASN.1 UPER (ITU-T X.691, unaligned) for the subset of types that FCB 1.3 uses, and wraps it in a
 * UIC 918.3 frame. Used to build an invented test ticket with a barcode (scripts/make-test-ticket.mts).
 * Extension markers are always written as "not extended"; the frame signature is zeros (the app does not
 * verify signatures).
 */
import { zlibSync } from 'fflate';
import type { AsnModule, AsnType } from '../../src/barcode/schema.ts';
import type { AsnValue } from '../../src/barcode/uper.ts';

class BitWriter {
  private readonly bits: number[] = [];

  bit(b: boolean): void {
    this.bits.push(b ? 1 : 0);
  }

  uint(v: number, n: number): void {
    if (v < 0 || v >= 2 ** n) throw new Error(`${v} does not fit into ${n} bits`);
    for (let i = n - 1; i >= 0; i--) this.bit(Math.floor(v / 2 ** i) % 2 === 1);
  }

  bytes(b: Uint8Array): void {
    for (const x of b) this.uint(x, 8);
  }

  toBytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8));
    this.bits.forEach((b, i) => {
      if (b) out[i >> 3]! |= 0x80 >> (i & 7);
    });
    return out;
  }
}

const bitsFor = (range: number): number => (range <= 1 ? 0 : Math.ceil(Math.log2(range)));

function length(w: BitWriter, n: number): void {
  if (n < 128) {
    w.bit(false);
    w.uint(n, 7);
  } else if (n < 16384) {
    w.bit(true);
    w.bit(false);
    w.uint(n, 14);
  } else throw new Error('fragmented length not supported');
}

function signedBytes(v: number): Uint8Array {
  let big = BigInt(v);
  const out: number[] = [];
  do {
    out.unshift(Number(big & 0xffn));
    big >>= 8n;
  } while (!((big === 0n && (out[0]! & 0x80) === 0) || (big === -1n && (out[0]! & 0x80) !== 0)));
  return Uint8Array.from(out);
}

function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return Uint8Array.from(out);
}

function resolve(mod: AsnModule, t: AsnType): AsnType {
  while (t.k === 'ref') {
    const target = mod.types[t.name];
    if (!target) throw new Error(`type ${t.name} missing in schema`);
    t = target;
  }
  return t;
}

/** Neutral value for a required field the test data leaves out (false, lowest number, first item …). */
function neutral(mod: AsnModule, type: AsnType): AsnValue {
  const t = resolve(mod, type);
  switch (t.k) {
    case 'bool':
      return false;
    case 'int':
      return t.lb ?? 0;
    case 'ia5':
      return ' '.repeat(t.min ?? 0);
    case 'utf8':
      return '';
    case 'octets':
      return new Uint8Array(t.min ?? 0);
    case 'enum':
      return t.items[0]!;
    case 'seqof':
      return [];
    case 'choice':
      return { [t.alts[0]!.name]: neutral(mod, t.alts[0]!.type) };
    case 'seq':
      return {};
    case 'ref':
      throw new Error('unreachable');
  }
}

function encode(mod: AsnModule, type: AsnType, v: AsnValue, w: BitWriter, at: string): void {
  const t = resolve(mod, type);
  switch (t.k) {
    case 'bool':
      return w.bit(v === true);
    case 'int': {
      if (typeof v !== 'number') throw new Error(`${at}: number expected`);
      if (t.lb !== undefined && t.ub !== undefined) return w.uint(v - t.lb, bitsFor(t.ub - t.lb + 1));
      const b = signedBytes(v);
      length(w, b.length);
      return w.bytes(b);
    }
    case 'ia5': {
      if (typeof v !== 'string') throw new Error(`${at}: text expected`);
      if (t.min !== undefined && t.max !== undefined) w.uint(v.length - t.min, bitsFor(t.max - t.min + 1));
      else length(w, v.length);
      for (const c of v) w.uint(c.charCodeAt(0), 7);
      return;
    }
    case 'utf8': {
      if (typeof v !== 'string') throw new Error(`${at}: text expected`);
      const b = utf8(v);
      length(w, b.length);
      return w.bytes(b);
    }
    case 'octets': {
      if (!(v instanceof Uint8Array)) throw new Error(`${at}: bytes expected`);
      if (t.min !== undefined && t.max !== undefined) w.uint(v.length - t.min, bitsFor(t.max - t.min + 1));
      else length(w, v.length);
      return w.bytes(v);
    }
    case 'enum': {
      const idx = t.items.indexOf(String(v));
      if (idx < 0) throw new Error(`${at}: unknown value ${String(v)}`);
      if (t.ext) w.bit(false);
      return w.uint(idx, bitsFor(t.items.length));
    }
    case 'seqof': {
      if (!Array.isArray(v)) throw new Error(`${at}: list expected`);
      length(w, v.length);
      v.forEach((x, i) => encode(mod, t.of, x, w, `${at}[${i}]`));
      return;
    }
    case 'choice': {
      const [name, inner] = Object.entries(v as Record<string, AsnValue>)[0] ?? [];
      const idx = t.alts.findIndex((a) => a.name === name);
      if (idx < 0 || inner === undefined) throw new Error(`${at}: unknown choice ${String(name)}`);
      if (t.ext) w.bit(false);
      w.uint(idx, bitsFor(t.alts.length));
      return encode(mod, t.alts[idx]!.type, inner, w, `${at}.${name}`);
    }
    case 'seq': {
      const o = v as Record<string, AsnValue>;
      const present = t.fields.map(
        (f) => o[f.name] !== undefined && !(f.default !== undefined && o[f.name] === f.default),
      );
      if (t.ext) w.bit(false);
      t.fields.forEach((f, i) => {
        if (f.optional || f.default !== undefined) w.bit(present[i]!);
      });
      t.fields.forEach((f, i) => {
        const required = !f.optional && f.default === undefined;
        if (present[i]) encode(mod, f.type, o[f.name]!, w, `${at}.${f.name}`);
        else if (required) encode(mod, f.type, neutral(mod, f.type), w, `${at}.${f.name}`);
      });
      return;
    }
    case 'ref':
      throw new Error('unreachable');
  }
}

export function encodeUper(mod: AsnModule, typeName: string, value: AsnValue): Uint8Array {
  const t = mod.types[typeName];
  if (!t) throw new Error(`type ${typeName} missing in schema`);
  const w = new BitWriter();
  encode(mod, t, value, w, typeName);
  return w.toBytes();
}

const ascii = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** UIC 918.3 frame, version 02, with one U_FLEX record (FCB 1.3) and a zero signature. */
export function uicFrame(flex: Uint8Array, rics = '1080', keyId = '00000'): Uint8Array {
  const record = new Uint8Array(12 + flex.length);
  record.set(ascii('U_FLEX'), 0);
  record.set(ascii('13'), 6);
  record.set(ascii(pad(record.length, 4)), 8);
  record.set(flex, 12);
  const data = zlibSync(record);
  const head = ascii(`#UT02${rics}${keyId}`);
  const out = new Uint8Array(head.length + 64 + 4 + data.length);
  out.set(head, 0);
  out.set(ascii(pad(data.length, 4)), head.length + 64);
  out.set(data, head.length + 64 + 4);
  return out;
}

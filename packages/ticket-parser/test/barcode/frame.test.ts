import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseFrame, parseRecords } from '../../src/barcode/frame.ts';
import { ascii, concat } from './helpers.ts';

const record = (tag: string, version: string, body: string): Uint8Array =>
  ascii(tag + version + String(12 + body.length).padStart(4, '0') + body);

function frame(payload: Uint8Array, opts: { version?: string; lenDelta?: number } = {}): Uint8Array {
  const version = opts.version ?? '02';
  const sig = new Uint8Array(version === '01' ? 50 : 64).fill(0xab);
  const z = zlibSync(payload);
  const len = String(z.length + (opts.lenDelta ?? 0)).padStart(4, '0');
  return concat(ascii(`#UT${version}9999` + '00007'), sig, ascii(len), z);
}

describe('parseFrame', () => {
  it('reads header, signature and records (version 02)', () => {
    const f = parseFrame(frame(concat(record('U_TEST', '01', 'abc'), record('U_MORE', '02', ''))));
    expect(f.version).toBe('02');
    expect(f.rics).toBe('9999');
    expect(f.keyId).toBe('00007');
    expect(f.signature).toHaveLength(64);
    expect(f.records.map((r) => [r.tag, r.version, r.data.length])).toEqual([
      ['U_TEST', '01', 3],
      ['U_MORE', '02', 0],
    ]);
  });

  it('knows the 50-byte signature of version 01', () => {
    const f = parseFrame(frame(record('U_TEST', '01', 'x'), { version: '01' }));
    expect(f.signature).toHaveLength(50);
    expect(f.records[0]?.tag).toBe('U_TEST');
  });

  it('rejects foreign data', () => {
    expect(() => parseFrame(ascii('hello world'))).toThrow(/#UT/);
    expect(() => parseFrame(frame(record('U_TEST', '01', 'x'), { version: '03' }))).toThrow(/frame version/);
  });

  it('rejects truncated data', () => {
    expect(() => parseFrame(frame(record('U_TEST', '01', 'x'), { lenDelta: 5 }))).toThrow(/too short/);
  });
});

describe('parseRecords', () => {
  it('rejects a length beyond the end', () => {
    expect(() => parseRecords(ascii('U_TEST010099abc'))).toThrow(/Invalid length/);
  });

  it('rejects a remainder without a complete record header', () => {
    expect(() => parseRecords(concat(record('U_TEST', '01', ''), ascii('U_X')))).toThrow(/not a record/);
  });
});

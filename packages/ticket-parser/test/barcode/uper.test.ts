import { describe, expect, it } from 'vitest';
import { parseAsn } from '../../scripts/parse-asn.ts';
import type { AsnModule } from '../../src/barcode/schema.ts';
import { decodeUper } from '../../src/barcode/uper.ts';
import { BitWriter } from './helpers.ts';

const ASN = `
Test DEFINITIONS AUTOMATIC TAGS ::= BEGIN
  Root ::= SEQUENCE {
    num       INTEGER (-60..60),          -- 7 bits
    flag      BOOLEAN OPTIONAL,
    cls       ClassType DEFAULT second,
    code      IA5String (SIZE(3)),
    name      UTF8String OPTIONAL,
    big       INTEGER OPTIONAL,
    items     SEQUENCE OF Item OPTIONAL,
    ...
  }
  Item ::= CHOICE { a INTEGER (1..4), b IA5String, ... }
  ClassType ::= ENUMERATED { second (2), first (1), ... }
END`;

const mod: AsnModule = { source: 'test', license: 'test', types: parseAsn(ASN) };

describe('parseAsn', () => {
  it('reads types, options, defaults and sorts enumerations by numeric value', () => {
    const root = mod.types.Root;
    expect(root?.k).toBe('seq');
    if (root?.k !== 'seq') return;
    expect(root.ext).toBe(true);
    expect(root.fields.map((f) => f.name)).toEqual(['num', 'flag', 'cls', 'code', 'name', 'big', 'items']);
    expect(root.fields[2]?.default).toBe('second');
    expect(mod.types.ClassType).toEqual({ k: 'enum', items: ['first', 'second'], ext: true });
  });
});

describe('decodeUper', () => {
  it('decodes all building blocks', () => {
    const w = new BitWriter()
      .bool(false) // no extension
      .bool(true)
      .bool(true)
      .bool(true)
      .bool(true)
      .bool(true) // flag, cls, name, big, items present
      .uint(7, -5 + 60) // num
      .bool(true) // flag
      .bool(false)
      .uint(1, 0) // cls: root, index 0 = first
      .ia5('ABC') // code, fixed length
      .len(2)
      .uint(8, 0xc3)
      .uint(8, 0xa4) // name = "ä"
      .len(2)
      .uint(8, 0xff)
      .uint(8, 0x38) // big = -200
      .len(2) // items
      .bool(false)
      .uint(1, 0)
      .uint(2, 2) // Item a = 3
      .bool(false)
      .uint(1, 1)
      .len(2)
      .ia5('hi'); // Item b = "hi"
    expect(decodeUper(mod, 'Root', w.bytes())).toEqual({
      num: -5,
      flag: true,
      cls: 'first',
      code: 'ABC',
      name: 'ä',
      big: -200,
      items: [{ a: 3 }, { b: 'hi' }],
    });
  });

  it('sets defaults for missing fields', () => {
    const w = new BitWriter().bool(false).uint(5, 0).uint(7, 60).ia5('XYZ');
    expect(decodeUper(mod, 'Root', w.bytes())).toEqual({ num: 0, cls: 'second', code: 'XYZ' });
  });

  it('skips unknown extensions of a SEQUENCE', () => {
    const w = new BitWriter()
      .bool(true) // extension present
      .uint(5, 0)
      .uint(7, 60)
      .ia5('XYZ')
      .bool(false)
      .uint(6, 1) // 2 extension bits
      .bool(false)
      .bool(true) // only the second one present
      .len(1)
      .uint(8, 0x42); // open type, 1 byte
    expect(decodeUper(mod, 'Root', w.bytes())).toMatchObject({ code: 'XYZ', 'ext:1': true });
  });

  it('reports unconsumed data', () => {
    const w = new BitWriter().bool(false).uint(5, 0).uint(7, 60).ia5('XYZ').uint(16, 0xffff);
    expect(() => decodeUper(mod, 'Root', w.bytes())).toThrow(/not consumed/);
  });

  it('reports truncated data', () => {
    const w = new BitWriter().bool(false).uint(5, 0).uint(7, 60).ia5('X');
    expect(() => decodeUper(mod, 'Root', w.bytes())).toThrow(/End of data/);
  });
});

import type { AsnField, AsnType } from '../src/barcode/schema.ts';

/**
 * Reads the ASN.1 subset of the FCB definition into a schema.
 * Runs at development time only; the app gets the finished JSON.
 */
export function parseAsn(text: string): Record<string, AsnType> {
  const toks = tokenize(text);
  let i = toks.indexOf('BEGIN');
  if (i < 0) throw new Error('BEGIN missing');
  i++;

  const peek = (o = 0): string => toks[i + o] ?? '';
  const next = (): string => {
    const t = toks[i++];
    if (t === undefined) throw new Error('Unexpected end');
    return t;
  };
  const expect = (t: string): void => {
    const got = next();
    if (got !== t) throw new Error(`Expected ${t}, found ${got} (token ${i - 1})`);
  };
  const num = (): number => {
    const t = next();
    if (!/^-?\d+$/.test(t)) throw new Error(`Number expected, found ${t}`);
    return Number(t);
  };

  /** ( lb .. ub ) or ( n ) */
  const range = (): { lb: number; ub: number } => {
    const lb = num();
    if (peek() === '..') {
      next();
      return { lb, ub: num() };
    }
    return { lb, ub: lb };
  };

  /** ( SIZE ( lb .. ub ) ) */
  const sizeConstraint = (): { min: number; max: number } | undefined => {
    if (peek() !== '(') return undefined;
    next();
    expect('SIZE');
    expect('(');
    const { lb, ub } = range();
    expect(')');
    expect(')');
    return { min: lb, max: ub };
  };

  const type = (): AsnType => {
    const t = next();
    switch (t) {
      case 'INTEGER': {
        if (peek() !== '(') return { k: 'int' };
        next();
        const r = range();
        expect(')');
        return { k: 'int', lb: r.lb, ub: r.ub };
      }
      case 'BOOLEAN':
        return { k: 'bool' };
      case 'IA5String': {
        const s = sizeConstraint();
        return s ? { k: 'ia5', min: s.min, max: s.max } : { k: 'ia5' };
      }
      case 'UTF8String':
        return { k: 'utf8' };
      case 'OCTET': {
        expect('STRING');
        const s = sizeConstraint();
        return s ? { k: 'octets', min: s.min, max: s.max } : { k: 'octets' };
      }
      case 'ENUMERATED': {
        expect('{');
        const items: { name: string; n: number }[] = [];
        let ext = false;
        while (peek() !== '}') {
          if (peek() === '...') {
            next();
            ext = true;
          } else {
            const name = next();
            let n = items.length;
            if (peek() === '(') {
              next();
              n = num();
              expect(')');
            }
            items.push({ name, n });
          }
          if (peek() === ',') next();
        }
        expect('}');
        // PER numbers the root values by their numeric value
        items.sort((a, b) => a.n - b.n);
        return { k: 'enum', items: items.map((x) => x.name), ext };
      }
      case 'SEQUENCE': {
        if (peek() === 'OF') {
          next();
          return { k: 'seqof', of: type() };
        }
        if (peek() === 'SIZE' || peek() === '(') throw new Error('SEQUENCE SIZE not supported');
        const { fields, ext } = components();
        return { k: 'seq', fields, ext };
      }
      case 'CHOICE': {
        expect('{');
        const alts: { name: string; type: AsnType }[] = [];
        let ext = false;
        while (peek() !== '}') {
          if (peek() === '...') {
            next();
            ext = true;
          } else {
            const name = next();
            alts.push({ name, type: type() });
          }
          if (peek() === ',') next();
        }
        expect('}');
        return { k: 'choice', alts, ext };
      }
      default:
        if (/^[A-Z][A-Za-z0-9-]*$/.test(t)) return { k: 'ref', name: t };
        throw new Error(`Unknown type ${t}`);
    }
  };

  const value = (): string | number | boolean => {
    const t = next();
    if (/^-?\d+$/.test(t)) return Number(t);
    if (t === 'TRUE') return true;
    if (t === 'FALSE') return false;
    if (t.startsWith('"')) return t.slice(1, -1);
    return t;
  };

  function components(): { fields: AsnField[]; ext: boolean } {
    expect('{');
    const fields: AsnField[] = [];
    let ext = false;
    while (peek() !== '}') {
      if (peek() === '...') {
        next();
        ext = true;
      } else {
        if (ext) throw new Error('Extension fields after ... not supported');
        const name = next();
        const f: AsnField = { name, type: type() };
        if (peek() === 'OPTIONAL') {
          next();
          f.optional = true;
        } else if (peek() === 'DEFAULT') {
          next();
          f.default = value();
        }
        fields.push(f);
      }
      if (peek() === ',') next();
    }
    expect('}');
    return { fields, ext };
  }

  const types: Record<string, AsnType> = {};
  while (peek() !== 'END') {
    const name = next();
    expect('::=');
    types[name] = type();
  }
  return types;
}

function tokenize(text: string): string[] {
  const noComments = text.replace(/--.*$/gm, '');
  const re = /\s*("[^"]*"|::=|\.\.\.|\.\.|[{}(),]|-?\d+|[A-Za-z][A-Za-z0-9-]*)/y;
  const out: string[] = [];
  let pos = 0;
  while (pos < noComments.length) {
    re.lastIndex = pos;
    const m = re.exec(noComments);
    if (!m) {
      if (/^\s*$/.test(noComments.slice(pos))) break;
      throw new Error(`Unreadable from: ${noComments.slice(pos, pos + 30)}`);
    }
    out.push(m[1]!);
    pos = re.lastIndex;
  }
  return out;
}

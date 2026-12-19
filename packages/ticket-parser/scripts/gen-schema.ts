// Usage: npm run gen-schema -- <path/to/uicRailTicketData_v1.3.x.asn>
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { AsnModule } from '../src/barcode/schema.ts';
import { parseAsn } from './parse-asn.ts';

const path = process.argv[2];
if (!path) throw new Error('Path to the .asn file missing');

const mod: AsnModule = {
  source: `UIC-barcode, asn-specs/${basename(path)} (github.com/UnionInternationalCheminsdeFer/UIC-barcode)`,
  license: 'Apache-2.0 OR EUPL-1.2, Copyright Union Internationale des Chemins de fer',
  types: parseAsn(readFileSync(path, 'utf8')),
};
writeFileSync(new URL('../src/barcode/fcb13.schema.json', import.meta.url), JSON.stringify(mod) + '\n');
console.log(`${Object.keys(mod.types).length} types written`);

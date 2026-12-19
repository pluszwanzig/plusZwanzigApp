import { describe, expect, it } from 'vitest';
import fcb13 from '../src/barcode/fcb13.schema.json';
import { parseBarcode } from '../src/barcode/flex.ts';
import type { AsnModule } from '../src/barcode/schema.ts';
import { decodeUper } from '../src/barcode/uper.ts';
import { FLEX } from './support/test-ticket.ts';
import { encodeUper, uicFrame } from './support/uper-encode.ts';

const mod = fcb13 as AsnModule;

describe('UPER encoder (test support)', () => {
  it('round trip: decode(encode(x)) gives x back', () => {
    const bytes = encodeUper(mod, 'UicRailTicketData', FLEX);
    const back = decodeUper(mod, 'UicRailTicketData', bytes) as Record<string, unknown>;
    // The decoder fills in default values; everything set in FLEX must come back unchanged.
    expect(back).toMatchObject(FLEX);
  });

  it('a full barcode frame reads like a real ticket', () => {
    const raw = uicFrame(encodeUper(mod, 'UicRailTicketData', FLEX));
    const r = parseBarcode(raw);
    expect(r.frame).toMatchObject({ version: '02', rics: '1080', records: ['U_FLEX/13'] });
    expect(r.draft.from?.value).toBe('Köln Hbf');
    expect(r.draft.travelDate?.value).toBe('2027-03-03');
    expect(r.draft.legs[0]?.departure?.time.value).toBe('2027-03-03T08:05');
    expect(r.draft.warnings).toEqual([]);
  });
});

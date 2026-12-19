// Builds fixtures/test-ticket.pdf: an invented Deutsche Bahn online ticket (Erika Mustermann,
// Köln Hbf → Münster(Westf)Hbf, IC 2012 on 03.03.2027) with a text layer and an Aztec barcode
// (UIC 918.3 frame, U_FLEX/FCB 1.3, zero signature). It lets anyone run the UI tests (npm run e2e)
// without a real ticket. Run: npm run test-ticket
import { readFileSync, writeFileSync } from 'node:fs';
import bwipjs from 'bwip-js/node';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AsnModule } from '../packages/ticket-parser/src/barcode/schema.ts';
import { FLEX } from '../packages/ticket-parser/test/support/test-ticket.ts';
import { encodeUper, uicFrame } from '../packages/ticket-parser/test/support/uper-encode.ts';

const root = new URL('../', import.meta.url);
const schema = JSON.parse(
  readFileSync(new URL('packages/ticket-parser/src/barcode/fcb13.schema.json', root), 'utf8'),
) as AsnModule;
const lines = readFileSync(
  new URL('packages/ticket-parser/test/fixtures/online-ticket.raw.txt', root),
  'utf8',
)
  .trimEnd()
  .split('\n');

// Barcode: raw bytes as ^NNN escapes, which bwip-js turns back into exactly these bytes.
const raw = uicFrame(encodeUper(schema, 'UicRailTicketData', FLEX));
const png = await bwipjs.toBuffer({
  bcid: 'azteccode',
  text: [...raw].map((b) => `^${String(b).padStart(3, '0')}`).join(''),
  parse: true,
  scale: 4,
});

const pdf = await PDFDocument.create();
// Fixed metadata, so the file only changes when its content does.
const fixed = new Date('2027-02-20T17:47:00Z');
pdf.setTitle('Online-Ticket (Testticket, erfunden)');
pdf.setProducer('plusZwanzig test ticket');
pdf.setCreator('scripts/make-test-ticket.mts');
pdf.setCreationDate(fixed);
pdf.setModificationDate(fixed);

const page = pdf.addPage([595.28, 841.89]); // A4
const font = await pdf.embedFont(StandardFonts.Helvetica);
const image = await pdf.embedPng(png);
const size = 160;
page.drawImage(image, { x: 595.28 - 40 - size, y: 841.89 - 40 - size, width: size, height: size });
page.drawText('TESTTICKET – ERFUNDEN, NICHT GÜLTIG', {
  x: 40,
  y: 20,
  size: 8,
  font,
  color: rgb(0.6, 0, 0),
});

let y = 841.89 - 50;
for (const line of lines) {
  page.drawText(line, { x: 40, y, size: 8.5, font, color: rgb(0, 0, 0) });
  y -= 12.5;
}

const out = new URL('fixtures/test-ticket.pdf', root);
writeFileSync(out, await pdf.save({ useObjectStreams: false }));
console.log(`${out.pathname}: ${raw.length} barcode bytes, ${lines.length} text lines`);

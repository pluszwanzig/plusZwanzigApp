import { unzlibSync } from 'fflate';

/** A record in the decompressed part, e.g. U_HEAD, U_TLAY or U_FLEX. */
export interface UicRecord {
  tag: string;
  version: string;
  /** Content without the 12-byte record header. */
  data: Uint8Array;
}

/** UIC 918.3 frame ("#UT"), version 01 or 02. */
export interface UicFrame {
  version: '01' | '02';
  rics: string;
  keyId: string;
  /** v01: DER-encoded, padded with zero bytes; v02: r || s, 32 bytes each. */
  signature: Uint8Array;
  /** The bytes that were signed (zlib-compressed). */
  signedData: Uint8Array;
  records: UicRecord[];
}

const ascii = (b: Uint8Array): string => String.fromCharCode(...b);

function asciiInt(b: Uint8Array, what: string): number {
  const s = ascii(b);
  if (!/^\d+$/.test(s)) throw new Error(`${what} is not a number: ${JSON.stringify(s)}`);
  return Number(s);
}

export function parseFrame(raw: Uint8Array): UicFrame {
  if (ascii(raw.subarray(0, 3)) !== '#UT') throw new Error('Not a UIC 918.3 frame (#UT missing)');
  const version = ascii(raw.subarray(3, 5));
  if (version !== '01' && version !== '02') throw new Error(`Unknown frame version ${version}`);
  const sigLen = version === '01' ? 50 : 64;
  const rics = ascii(raw.subarray(5, 9));
  const keyId = ascii(raw.subarray(9, 14));
  const sigEnd = 14 + sigLen;
  const signature = raw.slice(14, sigEnd);
  const len = asciiInt(raw.subarray(sigEnd, sigEnd + 4), 'Length field');
  const signedData = raw.slice(sigEnd + 4, sigEnd + 4 + len);
  if (signedData.length !== len) throw new Error(`Data too short: ${signedData.length} instead of ${len}`);
  const records = parseRecords(unzlibSync(signedData));
  return { version, rics, keyId, signature, signedData, records };
}

export function parseRecords(data: Uint8Array): UicRecord[] {
  const out: UicRecord[] = [];
  let i = 0;
  while (i < data.length) {
    if (data.length - i < 12) throw new Error(`Remaining ${data.length - i} bytes are not a record`);
    const tag = ascii(data.subarray(i, i + 6));
    const version = ascii(data.subarray(i + 6, i + 8));
    const len = asciiInt(data.subarray(i + 8, i + 12), `Length of ${tag}`);
    if (len < 12 || i + len > data.length) throw new Error(`Invalid length ${len} for ${tag}`);
    out.push({ tag, version, data: data.slice(i + 12, i + len) });
    i += len;
  }
  return out;
}

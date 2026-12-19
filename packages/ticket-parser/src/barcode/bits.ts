/** Reads a bit stream MSB-first, as written by ASN.1 UPER. */
export class BitReader {
  private pos = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get bitPos(): number {
    return this.pos;
  }

  get bitsLeft(): number {
    return this.bytes.length * 8 - this.pos;
  }

  bit(): boolean {
    if (this.pos >= this.bytes.length * 8) throw new Error(`End of data at bit ${this.pos}`);
    const b = this.bytes[this.pos >> 3]!;
    const v = (b >> (7 - (this.pos & 7))) & 1;
    this.pos++;
    return v === 1;
  }

  /** Up to 53 bits as an unsigned number. */
  uint(n: number): number {
    if (n > 53) throw new Error(`${n} bits do not fit into a number`);
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 2 + (this.bit() ? 1 : 0);
    return v;
  }

  bytesOf(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.uint(8);
    return out;
  }

  /** The remaining bits are at most padding (< 8, all 0). */
  onlyPaddingLeft(): boolean {
    if (this.bitsLeft >= 8) return false;
    const save = this.pos;
    let zero = true;
    while (this.bitsLeft > 0) if (this.bit()) zero = false;
    this.pos = save;
    return zero;
  }
}

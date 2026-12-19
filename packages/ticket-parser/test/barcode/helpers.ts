/** Writes bits MSB-first; counterpart to BitReader for test data. */
export class BitWriter {
  private bits: number[] = [];

  uint(n: number, v: number): this {
    for (let i = n - 1; i >= 0; i--) this.bits.push(Math.floor(v / 2 ** i) % 2);
    return this;
  }

  bool(b: boolean): this {
    return this.uint(1, b ? 1 : 0);
  }

  /** Unconstrained length determinant (< 128). */
  len(n: number): this {
    return this.uint(1, 0).uint(7, n);
  }

  ia5(s: string): this {
    for (const c of s) this.uint(7, c.charCodeAt(0));
    return this;
  }

  bytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8));
    this.bits.forEach((b, i) => {
      if (b) out[i >> 3]! |= 0x80 >> (i & 7);
    });
    return out;
  }
}

export const ascii = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

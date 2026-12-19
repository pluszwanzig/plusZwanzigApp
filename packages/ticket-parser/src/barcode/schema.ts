/** The subset of ASN.1 used by the FCB definition (U_FLEX). */
export type AsnType =
  | { k: 'int'; lb?: number; ub?: number }
  | { k: 'bool' }
  | { k: 'ia5'; min?: number; max?: number }
  | { k: 'utf8' }
  | { k: 'octets'; min?: number; max?: number }
  | { k: 'enum'; items: string[]; ext: boolean }
  | { k: 'seq'; fields: AsnField[]; ext: boolean }
  | { k: 'seqof'; of: AsnType }
  | { k: 'choice'; alts: { name: string; type: AsnType }[]; ext: boolean }
  | { k: 'ref'; name: string };

export interface AsnField {
  name: string;
  type: AsnType;
  optional?: true;
  default?: string | number | boolean;
}

export interface AsnModule {
  source: string;
  license: string;
  types: Record<string, AsnType>;
}

import { beforeEach, describe, expect, it } from 'vitest';
import { addEvidence, EmptyEvidenceError, type EvidenceDeps, type EvidenceRow } from './add-evidence';

let files: Set<string>;
let rows: EvidenceRow[];
let fail = false;
const deps: EvidenceDeps = {
  files: {
    copyToEvidence: async (src, ext) => {
      if (!files.has(src)) throw new Error('missing');
      const uri = `docs://evidence/1.${ext}`;
      files.add(uri);
      return uri;
    },
    delete: (uri) => {
      files.delete(uri);
    },
  },
  repo: {
    insertEvidence: async (row) => {
      if (fail) throw new Error('DB');
      rows.push(row);
    },
  },
  clock: { nowBerlin: () => '2026-12-19T06:05' },
};

beforeEach(() => {
  files = new Set(['cache://ImagePicker/abc.jpeg']);
  rows = [];
  fail = false;
});

describe('addEvidence', () => {
  it('photo: copy into the evidence folder, set timestamp, clear cache', async () => {
    await addEvidence(deps, 7, {
      image: { uri: 'cache://ImagePicker/abc.jpeg', source: 'photo' },
      delayMinutes: 25,
    });
    expect(rows[0]).toEqual({
      journeyId: 7,
      kind: 'photo',
      filePath: 'docs://evidence/1.jpeg',
      text: null,
      recordedAt: '2026-12-19T06:05:00+01:00',
      delayMinutes: 25,
      cancelled: false,
    });
    expect([...files]).toEqual(['docs://evidence/1.jpeg']);
  });

  it('note and cancellation without image', async () => {
    await addEvidence(deps, 7, { note: '  Durchsage: fällt aus ', cancelled: true });
    expect(rows[0]).toMatchObject({
      kind: 'note',
      filePath: null,
      text: 'Durchsage: fällt aus',
      cancelled: true,
    });
  });

  it('rejects empty evidence', async () => {
    await expect(addEvidence(deps, 7, { note: '  ' })).rejects.toBeInstanceOf(EmptyEvidenceError);
    expect(rows).toEqual([]);
  });

  it('rejects nonsensical minutes', async () => {
    await expect(addEvidence(deps, 7, { delayMinutes: -3 })).rejects.toThrow('Invalid delay');
  });

  it('removes the copy when saving fails', async () => {
    fail = true;
    await expect(
      addEvidence(deps, 7, { image: { uri: 'cache://ImagePicker/abc.jpeg', source: 'screenshot' } }),
    ).rejects.toThrow('DB');
    expect([...files]).toEqual(['cache://ImagePicker/abc.jpeg']);
  });
});

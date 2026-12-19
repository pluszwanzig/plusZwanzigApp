import { searchRoutes, type StationRef } from '@pluszwanzig/domain';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { clock } from '../../infra/clock';
import { db } from '../../infra/db/client';
import { fileUri } from '../../infra/files';
import { evidence, journey, ticketDocument } from '../../infra/db/schema';
import { listItem, listSections, type JourneyListItem, type JourneySections } from './view';

const listWith = {
  legs: {
    columns: { position: true, category: true, number: true, departurePlanned: true, arrivalPlanned: true },
  },
  evidence: { columns: { delayMinutes: true, cancelled: true, recordedAt: true } },
  booking: { columns: { id: true }, with: { documents: { columns: { kind: true } } } },
} as const;

/**
 * Live queries with relations only observe the main table. This counter changes with every
 * added or deleted evidence item and thus triggers a reload.
 */
function useEvidenceVersion(): number {
  const ev = useLiveQuery(db.select({ n: count() }).from(evidence)).data?.[0]?.n ?? 0;
  // New documents (PDF attached) should also refresh the detail and "show ticket" screens.
  const docs = useLiveQuery(db.select({ n: count() }).from(ticketDocument)).data?.[0]?.n ?? 0;
  return ev * 100_000 + docs;
}

/** All journeys, grouped into open, planned, redeemed, expired; updates live. */
export function useJourneySections(): JourneySections | null {
  const version = useEvidenceVersion();
  const { data, error } = useLiveQuery(db.query.journey.findMany({ with: listWith }), [version]);
  if (error) throw error;
  if (!data) return null;
  return listSections(data, clock.nowBerlin());
}

export interface EvidenceItem {
  id: number;
  kind: 'note' | 'photo' | 'screenshot';
  filePath: string | null;
  text: string | null;
  recordedAt: string;
  delayMinutes: number | null;
  cancelled: boolean;
}

export interface JourneyDetail extends JourneyListItem {
  storedStatus: 'planned' | 'released' | 'redeemed';
  offer: string | null;
  travelClass: number | null;
  discount: string | null;
  via: string | null;
  orderNumber: string | null;
  delayRuleQuote: string | null;
  evidence: EvidenceItem[];
  pdfUri: string | null;
  legs: {
    category: string;
    number: string;
    departureName: string | null;
    departure: string | null;
    arrivalName: string | null;
    arrival: string | null;
    trainBound: boolean;
    coach: string | null;
    seat: string | null;
  }[];
}

export function useJourneyDetail(id: number): JourneyDetail | null | undefined {
  const version = useEvidenceVersion();
  const { data, error } = useLiveQuery(
    db.query.journey.findFirst({
      where: eq(journey.id, id),
      with: {
        legs: true,
        evidence: true,
        booking: { with: { documents: { columns: { kind: true, filePath: true } } } },
      },
    }),
    [id, version],
  );
  if (error) throw error;
  if (data === undefined) return undefined;
  if (!data) return null;
  const item = listItem(data, clock.nowBerlin());
  return {
    ...item,
    storedStatus: data.status,
    offer: data.offer,
    travelClass: data.travelClass,
    discount: data.discount,
    via: data.via,
    orderNumber: data.booking.orderNumber,
    delayRuleQuote: data.delayRuleQuote,
    evidence: [...data.evidence]
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .map((e) => ({ ...e, filePath: e.filePath ? fileUri(e.filePath) : null })),
    pdfUri: pdfUri(data.booking.documents),
    legs: [...data.legs]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        category: l.category,
        number: l.number,
        departureName: l.departureName,
        departure: l.departurePlanned,
        arrivalName: l.arrivalName,
        arrival: l.arrivalPlanned,
        trainBound: l.trainBound,
        coach: l.coach,
        seat: l.seat,
      })),
  };
}

/** Route search (screen 10) across all journeys. */
export function useRouteSearch(
  from: StationRef | null,
  to: StationRef | null,
): { hits: JourneyListItem[]; reverse: JourneyListItem[] } | null {
  const version = useEvidenceVersion();
  const { data, error } = useLiveQuery(db.query.journey.findMany({ with: listWith }), [version]);
  if (error) throw error;
  if (!data || !from || !to) return null;
  const items = data.map((r) => listItem(r, clock.nowBerlin()));
  const refs = items.map((i) => ({
    ...i,
    from: { eva: i.fromEva, name: i.from },
    to: { eva: i.toEva, name: i.to },
  }));
  const r = searchRoutes(from, to, refs);
  const back = (x: (typeof refs)[number]): JourneyListItem => ({ ...x, from: x.from.name, to: x.to.name });
  return { hits: r.hits.map(back), reverse: r.reverse.map(back) };
}

/**
 * Quick action target: the most recently opened, still usable journey (planned or released) with a PDF.
 * Resolved when tapped, not when the shortcut is created.
 */
export async function quickActionTarget(): Promise<number | null> {
  const withPdf = db
    .select({ bookingId: ticketDocument.bookingId })
    .from(ticketDocument)
    .where(eq(ticketDocument.kind, 'original-pdf'))
    .all()
    .map((r) => r.bookingId);
  if (withPdf.length === 0) return null;
  const candidates = await db.query.journey.findMany({
    where: and(inArray(journey.bookingId, withPdf), inArray(journey.status, ['planned', 'released'])),
    with: listWith,
    orderBy: [desc(journey.lastOpenedAt), desc(journey.id)],
  });
  const now = clock.nowBerlin();
  const usable = candidates.find((r) => {
    const st = listItem(r, now).status;
    return st === 'planned' || st === 'released';
  });
  return usable?.id ?? null;
}

function pdfUri(documents: { kind: string; filePath: string }[]): string | null {
  const stored = documents.find((d) => d.kind === 'original-pdf')?.filePath;
  return stored ? fileUri(stored) : null;
}

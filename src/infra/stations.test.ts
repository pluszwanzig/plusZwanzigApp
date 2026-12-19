import { matchStation, searchName } from '@pluszwanzig/domain';
import { describe, expect, it } from 'vitest';
import data from '../../assets/stations/stations.json';
import { stations } from './stations';

// Checks the generated list itself (scripts/fetch-stations.mts), not the matching logic.
describe('bundled station list', () => {
  it('matches every name unambiguously', () => {
    const keys = new Set(data.stations.map(([, name]) => searchName(name as string)));
    expect(keys.size).toBe(data.stations.length);
    expect(data.count).toBe(data.stations.length);
  });

  it.each([
    ['Koblenz Hbf', 8000206],
    ['Lingen(Ems)', 8003701], // spelling on tickets
    ['Berlin Hbf', 8011160], // OpenStation: "Berlin Hauptbahnhof"
    ['Hanau Hbf', 8000150], // only in OpenStation
    ['Jülich', 8000188], // only in the 2020 list (not a DB InfraGO station)
  ])('finds %s', (name, eva) => {
    const m = matchStation(name, stations.index());
    expect(m.kind === 'exact' || m.kind === 'normalized' ? m.candidates[0].eva : null).toBe(eva);
  });
});

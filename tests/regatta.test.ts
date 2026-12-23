import { describe, expect, it } from 'vitest';
import { blankTournament, type Domain } from '../src/engine/model';
import { regattaRules } from '../src/engine/sailing-modes';
import { qualifiedFor, regattaResults, seriesDone, syncRaces } from '../src/engine/regatta';
import { buildSnapshot } from '../src/engine/publish';
import type { CompetitionFormat, Race, RuleSet } from '../src/engine/types';
import { parseBoats } from '../src/ui/sailing/SailingBoats';
import { parseTable } from '../src/ui/sailing/RegattaRules';

function regatta(format: CompetitionFormat, n: number, patch: Partial<RuleSet> = {}): Domain {
  return syncRaces({
    tournament: { ...blankTournament(), format, rules: { ...regattaRules(format), ...patch } },
    participants: [], groups: [], matches: [], audit: [], races: [],
    boatClasses: [{ id: 'k', name: 'ILCA' }],
    boats: Array.from({ length: n }, (_, i) => ({ id: `b${String(i + 1).padStart(2, '0')}`, name: '', sailNumber: String(i + 1), classId: 'k', crewIds: [], active: true })),
  });
}
/** Sails one race; by default the lower sail number is always faster. */
function sail(d: Domain, r: Race, order = r.results.map(x => x.boatId).sort()): Domain {
  return syncRaces({ ...d, races: d.races!.map(x => (x.id === r.id ? {
    ...x, status: 'finished' as const,
    results: x.results.map(y => (order.includes(y.boatId) ? { ...y, status: 'FINISHED' as const, position: order.indexOf(y.boatId) + 1 } : y)),
  } : x)) });
}
const next = (d: Domain) => d.races!.find(r => r.status === 'scheduled');
function sailAll(d: Domain): Domain { for (let r = next(d); r; r = next(d)) d = sail(d, r); return d; }

describe('planning the races', () => {
  it('plans every race for the whole class and follows entries and rules', () => {
    let d = regatta('fleet-racing', 5);
    expect(d.races!.map(r => [r.number, r.results.length])).toEqual([1, 2, 3, 4, 5, 6].map(n => [n, 5]));
    d = sail(d, next(d)!);
    const first = d.races![0];
    d = syncRaces({ ...d, boats: [...d.boats!, { ...d.boats![0], id: 'late', sailNumber: '99' }], tournament: { ...d.tournament, rules: { ...d.tournament.rules, scheduledRaces: 3 } } });
    expect(d.races!.map(r => r.results.length)).toEqual([5, 6, 6]);
    expect(d.races![0]).toEqual(first);
    // The latecomer scores the race it missed as DNC: six entries plus one.
    const late = regattaResults(d)[0].tables[0].rows.find(r => r.boatId === 'late')!;
    expect([late.raceResults[0].status, late.netPoints]).toEqual(['DNC', 7]);
  });
  it('scores a withdrawn boat DNC from then on, but keeps it in the table', () => {
    let d = regatta('fleet-racing', 4, { discardProfile: undefined });
    d = sail(d, next(d)!);
    d = syncRaces({ ...d, boats: d.boats!.map(b => (b.id === 'b01' ? { ...b, active: false } : b)) });
    d = sail(d, next(d)!);
    const row = regattaResults(d)[0].tables[0].rows.find(r => r.boatId === 'b01')!;
    expect(row.raceResults.map(c => c.points)).toEqual([1, 5]);
  });
});

describe('split fleet', () => {
  it('mixes the groups evenly so that boats meet as many rivals as they can', () => {
    for (const [n, g] of [[12, 2], [24, 3], [13, 2], [22, 4]]) {
      const d = regatta('flighted-racing', n, { groupCount: g, scheduledRaces: 6 });
      const met = new Map<string, number>();
      for (const r of d.races!) {
        expect(r.results.length === Math.floor(n / g) || r.results.length === Math.ceil(n / g)).toBe(true);
        for (const a of r.results) for (const b of r.results) if (a.boatId < b.boatId) met.set(a.boatId + b.boatId, (met.get(a.boatId + b.boatId) ?? 0) + 1);
      }
      for (let k = 1; k <= 6; k++) {
        const ids = d.races!.filter(r => r.number === k).flatMap(r => r.results.map(x => x.boatId));
        expect(ids).toHaveLength(n); expect(new Set(ids).size).toBe(n);
      }
      // Six races cannot always cover every pair, but hardly any may be left out.
      expect(met.size / (n * (n - 1) / 2), `${n} boats in ${g} groups`).toBeGreaterThan(0.85);
      expect(Math.max(...met.values())).toBeLessThanOrEqual(4);
    }
  });
  it('counts a race only when every group has sailed it, and scores DNC by the largest group', () => {
    let d = regatta('flighted-racing', 8);
    const [a, b] = d.races!.filter(r => r.number === 1);
    d = sail(d, a);
    expect(regattaResults(d)[0].places).toBeNull();
    d = sail(d, b, b.results.map(x => x.boatId).sort().slice(0, 3));
    const rows = regattaResults(d)[0].tables[0].rows;
    expect(rows.map(r => r.netPoints)).toEqual([1, 1, 2, 2, 3, 3, 4, 5]);
  });
});

describe('finals', () => {
  it('opens the medal race for the best boats, with double points and no discard', () => {
    let d = regatta('medal-race', 6, { scheduledRaces: 4, medalRace: { enabled: true, qualifiedCount: 3, doublePoints: true, countsInSeries: true } });
    while (!d.races!.some(r => r.medalRace)) d = sail(d, next(d)!);
    const medal = d.races!.find(r => r.medalRace)!;
    expect(medal.results.map(r => r.boatId)).toEqual(['b01', 'b02', 'b03']);
    d = sail(d, medal, ['b03', 'b02', 'b01']);
    // Series 3, 6, 9 after one discard; the medal race adds 6, 4, 2.
    const { places, tables, finished } = regattaResults(d)[0];
    expect(tables[0].rows.slice(0, 3).map(r => [r.boatId, r.netPoints])).toEqual([['b01', 9], ['b02', 10], ['b03', 11]]);
    expect(places!.map(p => p.place)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(finished).toBe(true);
  });
  it('keeps a finalist ahead of the others whatever the points say', () => {
    let d = regatta('medal-race', 4, { scheduledRaces: 1, medalRace: { enabled: true, qualifiedCount: 2, doublePoints: true, countsInSeries: true } });
    d = sailAll(sail(d, next(d)!));
    expect(regattaResults(d)[0].tables[0].rows.map(r => [r.boatId, r.netPoints])).toEqual([['b01', 3], ['b02', 6], ['b03', 3], ['b04', 4]]);
  });
  it('sends the best of each fixed group to a final sailed from zero', () => {
    let d = regatta('group-stage-finals', 8, { advancePerGroup: 2 });
    const groupOf = (r: Race) => r.results.map(x => x.boatId).sort().join();
    expect(new Set(d.races!.filter(r => r.flightId === 'A').map(groupOf)).size).toBe(1);
    while (!d.races!.some(r => r.medalRace)) d = sail(d, next(d)!);
    // There and back again: A gets 1, 4, 5, 8 and B gets 2, 3, 6, 7.
    const final = d.races!.find(r => r.medalRace)!;
    expect(final.results.map(r => r.boatId)).toEqual(['b01', 'b04', 'b02', 'b03']);
    expect(regattaResults(d)[0].places).toBeNull();
    d = sail(d, final, ['b03', 'b01', 'b04', 'b02']);
    expect(regattaResults(d)[0].places!.map(p => [p.boatId, p.place])).toEqual([
      ['b03', 1], ['b01', 2], ['b04', 3], ['b02', 4], ['b05', 5], ['b06', 5], ['b08', 7], ['b07', 7]]);
  });
  it('follows a corrected series until the final is sailed, and never after', () => {
    let d = regatta('medal-race', 4, { scheduledRaces: 1, medalRace: { enabled: true, qualifiedCount: 2, doublePoints: true, countsInSeries: true } });
    d = sail(d, next(d)!);
    d = sail(d, d.races![0], ['b04', 'b03', 'b02', 'b01']);
    expect(d.races!.find(r => r.medalRace)!.results.map(r => r.boatId)).toEqual(['b04', 'b03']);
    d = sail(d, d.races!.find(r => r.medalRace)!);
    const sailed = d.races!.find(r => r.medalRace);
    d = sail(d, d.races![0], ['b01', 'b02', 'b03', 'b04']);
    expect(d.races!.find(r => r.medalRace)).toEqual(sailed);
  });
  it('lets the series end early when the remaining races are called off', () => {
    let d = regatta('medal-race', 4, { scheduledRaces: 3 });
    d = sail(d, next(d)!);
    d = syncRaces({ ...d, races: d.races!.map(r => (r.status === 'scheduled' ? { ...r, status: 'cancelled' as const } : r)) });
    expect(seriesDone(d.races!)).toBe(true);
    expect(d.races!.filter(r => r.medalRace)).toHaveLength(1);
    expect(qualifiedFor(d, 'k')).toHaveLength(4);
  });
});

describe('reading what the organizer typed', () => {
  it('reads pasted entries', () => {
    expect(parseBoats('POL 123; Anna Nowak, Ewa Maj; YKP\n\nJan Lis\n45')).toEqual([
      { sailNumber: 'POL 123', names: ['Anna Nowak', 'Ewa Maj'], club: 'YKP' },
      { sailNumber: '', names: ['Jan Lis'], club: '' },
      { sailNumber: '45', names: [], club: '' }]);
  });
  it('reads a points table with either kind of comma', () => {
    expect(parseTable('25,18,15')).toEqual({ 1: 25, 2: 18, 3: 15 });
    expect(parseTable('0; 3; 5,7')).toEqual({ 1: 0, 2: 3, 3: 5.7 });
    expect(parseTable('25, 18')).toEqual({ 1: 25, 2: 18 });
  });
});

describe('publishing', () => {
  it('sends finished tables, the race count and the next race', () => {
    let d = regatta('fleet-racing', 4, { scheduledRaces: 3 });
    d = sail(d, next(d)!);
    d = { ...d, races: d.races!.map((r, i) => (i === 2 ? { ...r, status: 'cancelled' as const } : r)) };
    const s = buildSnapshot({ ...d, regatta: d, slug: 'x', visibility: 'public', revision: 1 });
    expect(s.counts).toEqual({ participants: 4, matches: 2, played: 1, open: 1 });
    expect(s.regatta!.next).toBeTruthy();
    expect(s.regatta!.results).toHaveLength(1);
    const [table] = s.regatta!.standings;
    expect(table.rows.map(r => r[1])).toEqual(['1', '2', '3', '4'].map(n => expect.stringContaining(n)));
    expect(table.rows.map(r => r.length)).toEqual(table.rows.map(() => table.columns.length));
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

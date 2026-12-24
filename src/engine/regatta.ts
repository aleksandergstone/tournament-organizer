// Running a fleet regatta: who starts in which race, when the final opens, and
// the tables that follow. Pure; `syncRaces` is called after every change, so the
// plan always matches the entries and the rules, and sailed races never move.
import type { Domain } from './model';
import { Boat, BoatClass, Id, Race, RaceResult, RuleSet, TimeSystem, uid } from './types';
import { computeSailingStandings, countedRaces, scoreRaceResults, SeriesCell, SeriesColumn, SeriesRow } from './sailing-scoring';
import { num, t } from '../i18n';

/**
 * 'none'     everyone starts together
 * 'rotating' too many boats for one start: new groups for every race, one table
 * 'fixed'    the same group for the whole series, its own table, the best go to the final
 */
export type GroupMode = 'none' | 'rotating' | 'fixed';
export function groupMode(rules: RuleSet): GroupMode {
  if (!rules.useFlights || (rules.groupCount ?? 0) < 2) return 'none';
  return rules.fixedGroups ? 'fixed' : 'rotating';
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const closed = (r: Race) => r.status === 'cancelled' || r.status === 'abandoned';
const numbers = (races: Race[]) => [...new Set(races.map(r => r.number))].sort((a, b) => a - b);

/** Boats that belong to a class table: everyone still in, and everyone who has sailed. */
export function entriesOf(d: Domain, classId: Id): Boat[] {
  const sailed = new Set((d.races ?? []).filter(r => r.status === 'finished')
    .flatMap(r => r.results.filter(x => x.status !== 'DNC').map(x => x.boatId)));
  return (d.boats ?? []).filter(b => b.classId === classId && (b.active || sailed.has(b.id)));
}

function emptyResult(raceId: Id, boatId: Id): RaceResult {
  return { id: uid('rr'), raceId, boatId, position: null, points: 0, status: 'DNC' };
}

/** Codes with which a boat still has a place in the race. */
const PLACED: ReadonlySet<string> = new Set(['FINISHED', 'SCP', 'ZFP', 'DPI', 'RDG']);

/** Corrected time to the whole second, or null when something it needs is missing. */
export function correctedTime(system: TimeSystem, elapsed: number | null | undefined, rating: number | null | undefined, miles?: number | null): number | null {
  if (!elapsed || elapsed <= 0 || rating == null || !Number.isFinite(rating)) return null;
  if (system === 'tod') return miles && miles > 0 ? Math.round(elapsed - rating * miles) : null;
  if (rating <= 0) return null;
  return Math.round(system === 'tot' ? elapsed * rating : elapsed * 1000 / rating);
}

/**
 * Places on corrected time. Until every boat that finished has a time and a rating the
 * places stay as they came across the line, because half a list would be a wrong list.
 */
export function rankByTime(d: Domain, r: Race, results: RaceResult[]): RaceResult[] {
  const system = d.boatClasses?.find(c => c.id === r.classId)?.handicap;
  if (!system) return results;
  const rating = new Map((d.boats ?? []).map(b => [b.id, b.rating]));
  const timed = results.map(x => ({ ...x, correctedSeconds: PLACED.has(x.status) ? correctedTime(system, x.elapsedSeconds, rating.get(x.boatId), r.distanceNm) : null }));
  const placed = timed.filter(x => PLACED.has(x.status) && (x.position ?? 0) > 0);
  if (!placed.length || placed.some(x => x.correctedSeconds == null)) return timed;
  return timed.map(x => (placed.includes(x) ? { ...x, position: 1 + placed.filter(y => y.correctedSeconds! < x.correctedSeconds!).length } : x));
}
/** Boats that finished a corrected-time race but cannot be ranked yet. */
export function untimed(d: Domain, r: Race): Id[] {
  if (r.status !== 'finished' || !d.boatClasses?.find(c => c.id === r.classId)?.handicap) return [];
  return r.results.filter(x => PLACED.has(x.status) && (x.position ?? 0) > 0 && x.correctedSeconds == null).map(x => x.boatId);
}

/** The people aboard in a given race: a crew changed during the regatta keeps the races it sailed. */
export function crewAt(b: Boat, r: Pick<Race, 'number' | 'medalRace'>): Pick<Boat, 'name' | 'crew'> {
  if (r.medalRace) return b;
  return [...b.pastCrews ?? []].sort((x, y) => x.until - y.until).find(c => r.number <= c.until) ?? b;
}

function race(classId: Id, number: number, boatIds: Id[], old: Race | undefined, extra: Partial<Race> = {}): Race {
  const id = old?.id ?? uid('race');
  return {
    id, number, classId, status: 'scheduled', publicationStatus: 'draft', corrections: [], ...old, ...extra,
    results: boatIds.map(b => old?.results.find(r => r.boatId === b) ?? emptyResult(id, b)),
  };
}

/** Groups that keep their members: whoever has sailed stays, newcomers join the smallest one. */
function fixedGroups(boats: Boat[], sailed: Race[], count: number): Id[][] {
  const groups: Id[][] = Array.from({ length: count }, () => []);
  const placed = new Set<Id>();
  for (const r of sailed) {
    const g = LETTERS.indexOf(r.flightId ?? '');
    for (const { boatId } of r.results) {
      if (g < 0 || g >= count || placed.has(boatId) || !boats.some(b => b.id === boatId)) continue;
      groups[g].push(boatId); placed.add(boatId);
    }
  }
  boats.filter(b => !placed.has(b.id)).forEach((b, i) => {
    // There and back again, so the first entries do not all meet in group A.
    const order = Math.floor(i / count) % 2 ? [...groups].reverse() : groups;
    order.reduce((best, g) => (g.length < best.length ? g : best)).push(b.id);
  });
  return groups;
}

/** New groups for one race, bringing together boats that have met least so far. */
function mixedGroups(boats: Boat[], met: Map<string, number>, count: number, roundNo: number): Id[][] {
  const n = boats.length;
  const seen = boats.map(a => boats.map(b => (met.get(pair(a.id, b.id)) ?? 0) ** 2));
  // Dealt out like cards first, starting one group further every race…
  const group = boats.map((_, i) => (i + Math.floor(i / count) * roundNo + roundNo) % count);
  const size = (g: number) => group.filter(x => x === g).length;
  for (let guard = 0; guard < n; guard++) {
    const sizes = Array.from({ length: count }, (_, g) => size(g));
    const big = sizes.indexOf(Math.max(...sizes)), small = sizes.indexOf(Math.min(...sizes));
    if (sizes[big] - sizes[small] <= 1) break;
    group[group.lastIndexOf(big)] = small;
  }
  // …then any two boats change places as long as that means fewer repeated meetings.
  const cost = (i: number, g: number, without: number) => {
    let sum = 0;
    for (let k = 0; k < n; k++) if (k !== i && k !== without && group[k] === g) sum += seen[i][k];
    return sum;
  };
  for (let pass = 0, better = true; better && pass < 20; pass++) {
    better = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = group[i], b = group[j];
      if (a === b || cost(i, b, j) + cost(j, a, i) >= cost(i, a, j) + cost(j, b, i)) continue;
      group[i] = b; group[j] = a; better = true;
    }
  }
  return Array.from({ length: count }, (_, g) => boats.filter((_b, i) => group[i] === g).map(b => b.id));
}
const pair = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Every planned race of the qualifying series is sailed or called off. */
export function seriesDone(races: Race[]): boolean {
  const series = races.filter(r => !r.medalRace);
  return series.some(r => r.status === 'finished') && series.every(r => r.status === 'finished' || closed(r));
}

/** Who sails the final: the best of the table, or the best of every group. */
export function qualifiedFor(d: Domain, classId: Id): Id[] {
  const rules = d.tournament.rules;
  const qualifying = (d.races ?? []).filter(r => r.classId === classId && !r.medalRace);
  const boats = entriesOf(d, classId);
  const active = new Set(boats.filter(b => b.active).map(b => b.id));
  if (groupMode(rules) === 'fixed') {
    return groupsOf(qualifying).flatMap(g => computeSailingStandings(
      boats.filter(b => g.boatIds.has(b.id)), qualifying.filter(r => r.flightId === g.name), rules)
      .filter(r => active.has(r.boatId)).slice(0, rules.advancePerGroup ?? 1).map(r => r.boatId));
  }
  return computeSailingStandings(boats, qualifying, rules)
    .filter(r => active.has(r.boatId)).slice(0, rules.medalRace?.qualifiedCount ?? 10).map(r => r.boatId);
}

function groupsOf(races: Race[]): { name: string; boatIds: Set<Id> }[] {
  const names = [...new Set(races.map(r => r.flightId).filter((x): x is string => !!x))].sort();
  return names.map(name => ({
    name, boatIds: new Set(races.filter(r => r.flightId === name).flatMap(r => r.results.map(x => x.boatId))),
  }));
}

/** Brings the race plan in line with the entries and the rules. Sailed races are kept as they are. */
export function syncRaces(d: Domain): Domain {
  const rules = d.tournament.rules;
  const mode = groupMode(rules);
  const planned = Math.max(0, Math.floor(rules.scheduledRaces ?? 0));
  const out: Race[] = [];

  for (const cls of d.boatClasses ?? []) {
    const old = (d.races ?? []).filter(r => r.classId === cls.id)
      .map(r => (r.status === 'finished' ? { ...r, results: rankByTime(d, r, r.results) } : r));
    const series = old.filter(r => !r.medalRace);
    const boats = (d.boats ?? []).filter(b => b.classId === cls.id && b.active);
    const sailed = series.filter(r => r.status === 'finished');
    const count = mode === 'none' ? 1 : Math.min(rules.groupCount!, Math.max(1, Math.floor(boats.length / 2)), LETTERS.length);
    const fixed = mode === 'fixed' ? fixedGroups(boats, sailed, count) : null;
    const met = new Map<string, number>();
    const plan: Race[] = [];

    for (let n = 1; n <= Math.max(planned, ...numbers(sailed)); n++) {
      const existing = series.filter(r => r.number === n);
      let now: Race[];
      if (existing.some(r => r.status === 'finished')) now = existing;
      else if (n > planned || boats.length < 2) continue;
      else {
        const status = existing.length > 0 && existing.every(closed) ? { status: 'cancelled' as const } : { status: 'scheduled' as const };
        const groups = mode === 'none' ? [boats.map(b => b.id)] : fixed ?? mixedGroups(boats, met, count, n - 1);
        now = groups.map((ids, g) => {
          const letter = mode === 'none' ? null : LETTERS[g];
          return race(cls.id, n, ids, existing.find(r => (r.flightId ?? null) === letter), { flightId: letter, ...status });
        });
      }
      for (const r of now) for (const a of r.results) for (const b of r.results) {
        if (a.boatId < b.boatId) met.set(pair(a.boatId, b.boatId), (met.get(pair(a.boatId, b.boatId)) ?? 0) + 1);
      }
      plan.push(...now);
    }

    // The final opens by itself once the series is over, and a final that has been
    // sailed is a result: correcting an earlier race no longer changes who was in it.
    const finals = old.filter(r => r.medalRace);
    if (finals.some(r => r.status === 'finished')) plan.push(...finals);
    else if (rules.medalRace?.enabled && seriesDone(plan)) {
      const ids = qualifiedFor({ ...d, races: plan }, cls.id);
      if (ids.length >= 2) plan.push(race(cls.id, 1, ids, finals[0], { medalRace: true, flightId: null }));
    }
    out.push(...plan);
  }
  return { ...d, races: out };
}

// ---- tables -----------------------------------------------------------------

export interface RegattaTable {
  key: string;
  /** Class, group or final; empty when there is only one table. */
  title: string;
  columns: { key: string; label: string; final: boolean }[];
  rows: SeriesRow[];
}

export interface ClassResult {
  cls: BoatClass;
  tables: RegattaTable[];
  /** The order of the whole class. Null while separate groups cannot be compared yet. */
  places: { boatId: Id; place: number }[] | null;
  /** The planned races are over and so is the final, if there is one. */
  finished: boolean;
}

const label = (c: SeriesColumn) => (c.final ? t('sail.finalShort') : t('sail.raceShort', { n: c.number }));

export function regattaResults(d: Domain): ClassResult[] {
  const rules = d.tournament.rules;
  return (d.boatClasses ?? []).map(cls => {
    const races = (d.races ?? []).filter(r => r.classId === cls.id);
    const boats = entriesOf(d, cls.id);
    const finals = races.filter(r => r.medalRace);
    const finalSailed = finals.some(r => r.status === 'finished');
    const finished = seriesDone(races) && (!rules.medalRace?.enabled || finalSailed);
    const table = (key: string, title: string, rs: Race[], bs: Boat[]): RegattaTable => ({
      key, title, columns: countedRaces(rs).map(c => ({ key: c.key, label: label(c), final: c.final })),
      rows: computeSailingStandings(bs, rs, rules),
    });

    if (groupMode(rules) !== 'fixed') {
      const main = table(cls.id, '', races, boats);
      return { cls, tables: [main], finished, places: main.columns.length ? main.rows.map(r => ({ boatId: r.boatId, place: r.rank })) : null };
    }
    const groups = groupsOf(races.filter(r => !r.medalRace)).map(g => table(
      `${cls.id}-${g.name}`, t('sail.group', { name: g.name }), races.filter(r => r.flightId === g.name),
      boats.filter(b => g.boatIds.has(b.id))));
    if (!finalSailed) return { cls, tables: groups, finished, places: null };
    const inFinal = new Set(finals.flatMap(r => r.results.map(x => x.boatId)));
    const final = table(`${cls.id}-final`, t('sail.final'), finals, boats.filter(b => inFinal.has(b.id)));
    // Behind the finalists come the groups' next places side by side: all thirds share a place.
    const rest = groups.flatMap(g => g.rows.filter(r => !inFinal.has(r.boatId)).map(r => ({ boatId: r.boatId, rank: r.rank })));
    return {
      cls, tables: [final, ...groups], finished,
      places: [
        ...final.rows.map(r => ({ boatId: r.boatId, place: r.rank })),
        ...rest.sort((a, b) => a.rank - b.rank)
          .map(r => ({ boatId: r.boatId, place: inFinal.size + 1 + rest.filter(x => x.rank < r.rank).length })),
      ],
    };
  });
}

/** "Race 3, group A": the name of a race everywhere it appears. */
export function raceName(d: Domain, r: Race): string {
  const cls = (d.boatClasses ?? []).length > 1 ? d.boatClasses!.find(c => c.id === r.classId)?.name : null;
  return [
    r.medalRace ? t(groupMode(d.tournament.rules) === 'fixed' ? 'sail.final' : 'sail.medalRace') : t('sail.race', { n: r.number }),
    r.flightId ? t('sail.groupLower', { name: r.flightId }) : null, cls,
  ].filter(Boolean).join(', ');
}

/** Everyone aboard, the helm first. */
export function crewNames(b: Pick<Boat, 'name' | 'crew'>): string {
  return [b.name, ...(b.crew ?? []).map(c => c.name)].filter(Boolean).join(', ');
}

/** Places in a race as scored: when a boat is disqualified, those behind it move up. */
export function racePlaces(results: RaceResult[]): Map<string, number> {
  const placed = results.filter(r => (r.position ?? 0) > 0);
  return new Map(placed.map(r => [r.boatId, 1 + placed.filter(x => x.position! < r.position!).length]));
}

/** What stands in the place column: the place, with its penalty if any, or the code of a boat without one. */
export function placeText(r: RaceResult, places: Map<string, number>): string {
  const place = places.get(r.boatId);
  return [place, r.status === 'FINISHED' ? null : r.status].filter(x => x != null).join(' ') || '–';
}

/** Points of every boat in a race, the same as in the series table. */
export function racePoints(d: Domain, r: Race): Map<Id, number> {
  const { scoringSystem, customPoints, nonFinisherPoints, medalRace } = d.tournament.rules;
  const out = new Map(scoreRaceResults(r.results, scoringSystem, {
    customPoints, nonFinisherPoints, doublePoints: !!r.medalRace && !!medalRace?.doublePoints,
    entries: r.flightId || r.medalRace ? undefined : entriesOf(d, r.classId).length,
  }).map(x => [x.boatId, x.points]));
  for (const table of regattaResults(d).find(c => c.cls.id === r.classId)?.tables ?? []) {
    const i = table.columns.findIndex(c => c.key === (r.flightId && !r.medalRace ? `n${r.number}` : r.id));
    if (i >= 0) for (const row of table.rows) if (out.has(row.boatId)) out.set(row.boatId, row.raceResults[i].points);
  }
  return out;
}

export function boatLabel(b: Boat | undefined): string {
  if (!b) return t('common.unknown');
  const names = crewNames(b);
  return b.sailNumber && names && names !== b.sailNumber ? `${b.sailNumber} ${names}` : b.sailNumber || names;
}

/** "3", "9 DNF", and dropped scores in brackets, the way regatta tables are printed. */
export function cellText(c: SeriesCell): string {
  const text = c.status === 'FINISHED' ? num(c.points) : `${num(c.points)} ${c.status}`;
  return c.discarded ? `(${text})` : text;
}

/** A table as plain cells, for documents and the public page. */
export function tableCells(d: Domain, x: RegattaTable): { columns: string[]; rows: string[][]; firstScore: number } {
  const boats = new Map((d.boats ?? []).map(b => [b.id, b]));
  const clubs = x.rows.some(r => boats.get(r.boatId)?.club);
  return {
    firstScore: clubs ? 4 : 3,
    columns: [t('sail.place'), t('sail.sailNumber'), t('sail.crew'), ...(clubs ? [t('sail.club')] : []), ...x.columns.map(c => c.label), t('sail.total'), t('sail.net')],
    rows: x.rows.map(r => [
      String(r.rank), boats.get(r.boatId)?.sailNumber || '–', crewNames(boats.get(r.boatId) ?? { name: '' }), ...(clubs ? [boats.get(r.boatId)?.club ?? ''] : []),
      // A boat outside the final has no score there, rather than a zero.
      ...r.raceResults.map((c, i) => (r.finalist || !x.columns[i].final ? cellText(c) : '–')),
      num(r.totalPoints), num(r.netPoints),
    ]),
  };
}

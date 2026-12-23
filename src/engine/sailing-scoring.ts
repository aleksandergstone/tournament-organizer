// Scoring a regatta by Appendix A of the Racing Rules of Sailing.
//
// Finishing places are the only source of truth: points are always worked out
// again from them, so a corrected place or a changed rule updates every table.
import type { Boat, Id, Race, RaceResult, RaceResultStatus, RuleSet, ScoringSystem } from './types';

/** Codes of boats that crossed the line and keep their place. RDG may have one too (A6.2). */
const KEEPS_PLACE: ReadonlySet<RaceResultStatus> = new Set(['FINISHED', 'SCP', 'ZFP', 'DPI', 'RDG']);
/** Disqualifications that can never be dropped from the series (rule 90.3b). */
const NOT_EXCLUDABLE: ReadonlySet<RaceResultStatus> = new Set(['DNE', 'DGM']);

export interface ScoreOptions {
  /** Points per finishing place (1-based) when the system is 'custom'. */
  customPoints?: Record<number, number>;
  /** Points for a boat with no finishing place. Default: one place behind the last entry. */
  nonFinisherPoints?: number;
  /** Double every point (the medal-race convention). */
  doublePoints?: boolean;
  /** Boats entered (A5.2), when more than those listed in the race. */
  entries?: number;
}

const round = (n: number, digits = 2) => Math.round((n + Number.EPSILON) * 10 ** digits) / 10 ** digits;

/** Whether more points are better. An own table says so itself: 25 for the win beats 18. */
export function higherIsBetter(rules: Pick<RuleSet, 'scoringSystem' | 'customPoints'>): boolean {
  if (rules.scoringSystem === 'custom') return (rules.customPoints?.[1] ?? 0) > (rules.customPoints?.[2] ?? Infinity);
  return rules.scoringSystem === 'high-point';
}

function pointsForPlace(place: number, system: ScoringSystem, entries: number, table: Record<number, number>, high: boolean): number {
  if (system === 'high-point') return Math.max(0, entries - place + 1);
  if (system === 'bonus-point') return [0, 3, 5.7, 8, 10, 11.7][place - 1] ?? place + 6;
  if (system === 'custom' && Object.keys(table).length > 0) {
    if (table[place] !== undefined) return table[place];
    const last = Math.max(...Object.keys(table).map(Number));
    return high ? 0 : table[last] + place - last;
  }
  return place;
}

export function scoreRaceResults(
  results: readonly RaceResult[],
  system: ScoringSystem = 'low-point',
  options: ScoreOptions = {},
): RaceResult[] {
  const table = options.customPoints ?? {};
  const high = higherIsBetter({ scoringSystem: system, customPoints: table });
  const entries = options.entries ?? results.length;
  const at = (place: number) => pointsForPlace(place, system, entries, table, high);

  // Places close up behind a boat that was disqualified (A6.1), and boats sharing
  // a place share the points of all the places they take (A7).
  const finishers = results
    .filter(r => KEEPS_PLACE.has(r.status) && (r.position ?? 0) > 0)
    .sort((a, b) => a.position! - b.position!);
  const byBoat = new Map<Id, number>();
  for (let i = 0; i < finishers.length;) {
    let j = i;
    while (j < finishers.length && finishers[j].position === finishers[i].position) j++;
    const shared = finishers.slice(i, j);
    const points = shared.reduce((sum, _, k) => sum + at(i + k + 1), 0) / shared.length;
    for (const r of shared) byBoat.set(r.boatId, round(points));
    i = j;
  }

  const nonFinisher = options.nonFinisherPoints ?? (high ? 0 : at(entries + 1));
  // Rule 44.3(c): one fifth of the score for not finishing, to the nearest tenth.
  const twenty = round((high ? entries : nonFinisher) * 0.2, 1);
  return results.map(result => {
    const place = byBoat.get(result.boatId);
    let points = place ?? nonFinisher;
    if (result.status === 'RDG' && result.adjustment != null) points = result.adjustment;
    else if (place !== undefined && result.status !== 'FINISHED' && result.status !== 'RDG') {
      const penalty = result.adjustment ?? (result.status === 'DPI' ? 0 : twenty);
      points = high ? Math.max(nonFinisher, points - penalty) : Math.min(nonFinisher, points + penalty);
    } else if (place !== undefined && result.status === 'FINISHED') points += result.adjustment ?? 0;
    return { ...result, points: round(options.doublePoints ? points * 2 : points) };
  });
}

// ---- the series -------------------------------------------------------------

export interface SeriesCell {
  points: number;
  status: RaceResultStatus;
  /** The place as entered; null when the boat has none. */
  position: number | null;
  discarded: boolean;
}

export interface SeriesRow {
  boatId: Id;
  /** One cell per counted race, in the order of `countedRaces`. */
  raceResults: SeriesCell[];
  totalPoints: number;
  discardedPoints: number;
  netPoints: number;
  rank: number;
  /** Sailed in the medal race, so placed above everyone who did not. */
  finalist: boolean;
}

/** One column of the table: a race, or the same race sailed by several groups. */
export interface SeriesColumn { key: string; number: number; final: boolean; races: Race[] }

/** The races that already count: a race split into groups counts once every group has sailed it. */
export function countedRaces(races: readonly Race[]): SeriesColumn[] {
  const columns = new Map<string, SeriesColumn>();
  for (const race of races) {
    if (race.status === 'cancelled' || race.status === 'abandoned') continue;
    const final = !!race.medalRace;
    const key = race.flightId && !final ? `n${race.number}` : race.id;
    const column = columns.get(key) ?? { key, number: race.number, final, races: [] };
    column.races.push(race);
    columns.set(key, column);
  }
  return [...columns.values()]
    .filter(c => c.races.every(r => r.status === 'finished'))
    .sort((a, b) => Number(a.final) - Number(b.final) || a.number - b.number);
}

export function discardsFor(rules: RuleSet, sailed: number): number {
  let count = 0;
  for (const [after, n] of rules.discardProfile?.schedule ?? []) if (sailed >= after) count = Math.max(count, n);
  return Math.min(count, Math.max(0, sailed - 1));
}

/** Series table of one class (or one group). Boats must be exactly those entered in it. */
export function computeSailingStandings(boats: readonly Boat[], races: readonly Race[], rules: RuleSet): SeriesRow[] {
  const system = rules.scoringSystem ?? 'low-point';
  const high = higherIsBetter(rules);
  const columns = countedRaces(races);
  const medal = rules.medalRace;

  const scored = columns.map(column => {
    // A split fleet scores a missing boat by its largest group (A5.2 as prescribed for groups).
    const entries = column.final || column.races[0].flightId
      ? Math.max(...column.races.map(r => r.results.length)) : boats.length;
    const options: ScoreOptions = {
      customPoints: rules.customPoints, nonFinisherPoints: rules.nonFinisherPoints, entries,
      doublePoints: column.final && !!medal?.doublePoints,
    };
    const byBoat = new Map(column.races
      .flatMap(r => scoreRaceResults(r.results, system, options)).map(r => [r.boatId, r]));
    const absent = scoreRaceResults([{ status: 'DNC', boatId: '', id: '', raceId: '', points: 0 }], system, options)[0].points;
    return { column, byBoat, absent };
  });

  const finalists = new Set(columns.filter(c => c.final).flatMap(c => c.races.flatMap(r => r.results.map(x => x.boatId))));

  const rows = boats.map(boat => {
    const cells: (SeriesCell & { final: boolean })[] = scored.map(({ column, byBoat, absent }) => {
      const r = byBoat.get(boat.id);
      return {
        points: r?.points ?? (column.final ? 0 : absent), status: r?.status ?? 'DNC',
        position: r?.position ?? null, discarded: false, final: column.final,
      };
    });
    // Redress without points given by the jury is the average of the other races (A9a).
    scored.forEach(({ byBoat }, i) => {
      const r = byBoat.get(boat.id);
      if (r?.status !== 'RDG' || r.adjustment != null || r.position) return;
      const others = cells.filter((c, k) => k !== i && !c.final && c.status !== 'RDG');
      if (others.length) cells[i].points = round(others.reduce((s, c) => s + c.points, 0) / others.length, 1);
    });

    const series = cells.filter(c => !c.final);
    // The worst score goes first; of equal ones, the race sailed earliest (A2.1).
    [...series].filter(c => !NOT_EXCLUDABLE.has(c.status))
      .sort((a, b) => (high ? a.points - b.points : b.points - a.points))
      .slice(0, discardsFor(rules, series.length))
      .forEach(c => { c.discarded = true; });

    const finalist = finalists.has(boat.id);
    const counts = finalist && medal?.countsInSeries === false ? cells.filter(c => c.final) : cells;
    const totalPoints = round(counts.reduce((s, c) => s + c.points, 0));
    const discardedPoints = round(counts.reduce((s, c) => s + (c.discarded ? c.points : 0), 0));
    return { boatId: boat.id, cells, finalist, totalPoints, discardedPoints, netPoints: round(totalPoints - discardedPoints) };
  });

  const better = (a: number, b: number) => (high ? b - a : a - b);
  const compare = (a: typeof rows[number], b: typeof rows[number]): number => {
    if (a.finalist !== b.finalist) return a.finalist ? -1 : 1;
    if (a.netPoints !== b.netPoints) return better(a.netPoints, b.netPoints);
    // A tie between finalists goes to the one ahead in the final.
    if (a.finalist) {
      for (let i = a.cells.length - 1; i >= 0 && a.cells[i].final; i--) {
        if (a.cells[i].points !== b.cells[i].points) return better(a.cells[i].points, b.cells[i].points);
      }
    }
    // A8.1: counting scores from best to worst; the first difference decides.
    const best = (r: typeof a) => r.cells.filter(c => !c.discarded).map(c => c.points).sort(better);
    const x = best(a), y = best(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return better(x[i], y[i]);
    // A8.2: then the last race, the one before it, and so on, dropped scores included.
    for (let i = a.cells.length - 1; i >= 0; i--) {
      if (a.cells[i].points !== b.cells[i].points) return better(a.cells[i].points, b.cells[i].points);
    }
    return 0;
  };
  rows.sort(compare);

  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || compare(rows[i - 1], r) !== 0) rank = i + 1;
    return {
      boatId: r.boatId, finalist: r.finalist, rank,
      raceResults: r.cells.map(({ final: _final, ...cell }) => cell),
      totalPoints: r.totalPoints, discardedPoints: r.discardedPoints, netPoints: r.netPoints,
    };
  });
}

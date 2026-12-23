// Classifications made from the class tables: categories, clubs, prizes and the
// series of several regattas. Nothing here scores a race again.
import type { Domain } from './model';
import type { Boat, Id, ProjectFile } from './types';
import { crewNames, regattaResults, type ClassResult } from './regatta';
import { opsOf } from './regatta-ops';
import { isFleetRegatta } from './sailing-modes';
import { seasonOf } from './season';

export interface Placed { boat: Boat; place: number; net: number | null }
/** The order of a class with its boats. Empty while its groups cannot be compared yet. */
function orderOf(d: Domain, r: ClassResult): Placed[] {
  const boats = new Map((d.boats ?? []).map(b => [b.id, b]));
  const net = new Map(r.tables.length === 1 ? r.tables[0].rows.map(x => [x.boatId, x.netPoints]) : []);
  return (r.places ?? []).flatMap(p => { const boat = boats.get(p.boatId); return boat ? [{ boat, place: p.place, net: net.get(p.boatId) ?? null }] : []; });
}
/** Counts places again among those left: 2, 5, 5, 9 becomes 1, 2, 2, 4. */
const renumber = (list: Placed[]): Placed[] => list.map(x => ({ ...x, place: 1 + list.filter(y => y.place < x.place).length }));

export interface CategoryTable { cls: ClassResult['cls']; category: string; rows: Placed[] }
/** Each category of a class: the same races and the same points, without everyone else. */
export function categoryTables(d: Domain): CategoryTable[] {
  const { categories } = opsOf(d);
  return regattaResults(d).flatMap(r => categories.map(category => ({ cls: r.cls, category, rows: renumber(orderOf(d, r).filter(x => x.boat.categories?.includes(category))) })))
    .filter(x => x.rows.length > 0);
}

export interface ClubRow { club: string; place: number; points: number; counted: number[] }
/** In a class of 12 the winner earns its club 12 points, the second boat 11, and so on. */
const earned = (rows: Placed[]) => rows.map(x => ({ boat: x.boat, points: rows.length - x.place + 1 }));
function rank<T extends { points: number; counted: number[] }>(rows: T[]): (T & { place: number })[] {
  // Equal points: the better single score decides, then the next one.
  const cmp = (a: T, b: T) => b.points - a.points || a.counted.reduce((s, x, i) => s || (b.counted[i] ?? 0) - x, 0) || b.counted.length - a.counted.length;
  const sorted = [...rows].sort(cmp);
  return sorted.map(x => ({ ...x, place: 1 + sorted.filter(y => cmp(y, x) < 0).length }));
}
const best = (list: number[], n: number) => { const s = [...list].sort((a, b) => b - a); return n > 0 ? s.slice(0, n) : s; };
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export function clubTable(d: Domain): ClubRow[] {
  const { clubTop } = opsOf(d);
  if (!clubTop) return [];
  const clubs = new Map<string, { club: string; all: number[] }>();
  for (const { boat, points } of regattaResults(d).flatMap(r => earned(orderOf(d, r)))) {
    const club = boat.club?.trim();
    if (!club) continue;
    const row = clubs.get(club.toLowerCase()) ?? { club, all: [] };
    row.all.push(points); clubs.set(club.toLowerCase(), row);
  }
  return rank([...clubs.values()].map(c => { const counted = best(c.all, clubTop); return { club: c.club, counted, points: sum(counted) }; }));
}

export interface PrizeGroup { cls: ClassResult['cls'] | null; category: string; rows: { place: number; name: string; sail: string; club: string }[] }
/** Who is called up at the prize-giving, in the order it is done. */
export function prizeList(d: Domain): PrizeGroup[] {
  const { prizes } = opsOf(d);
  const winners = (rows: Placed[]) => rows.filter(x => x.place <= prizes).map(x => ({ place: x.place, name: crewNames(x.boat) || x.boat.sailNumber, sail: x.boat.sailNumber, club: x.boat.club ?? '' }));
  const categories = categoryTables(d);
  return [
    ...regattaResults(d).flatMap(r => [
      { cls: r.cls, category: '', rows: winners(orderOf(d, r)) },
      ...categories.filter(c => c.cls.id === r.cls.id).map(c => ({ cls: r.cls, category: c.category, rows: winners(c.rows) })),
    ]),
    { cls: null, category: '', rows: clubTable(d).filter(c => c.place <= prizes).map(c => ({ place: c.place, name: c.club, sail: '', club: '' })) },
  ].filter(g => g.rows.length > 0);
}

// ---- several regattas ---------------------------------------------------------

export interface SeriesEntry { name: string; club: string; place: number; points: number; events: number; counted: number[] }
export interface RegattaSeries { classes: { name: string; rows: SeriesEntry[] }[]; clubs: SeriesEntry[]; events: ProjectFile[]; counted: number }

/**
 * One classification over the regattas of a season. A sailor is recognised by the helm's
 * name within a class, because boats and sail numbers change hands. Only a class that has
 * finished its races counts, so a regatta under way cannot move the table.
 */
export function regattaSeries(files: ProjectFile[], id: string, bestOf = 0): RegattaSeries {
  const events = files.filter(f => isFleetRegatta(f.tournament.format) && seasonOf(f)?.id === id)
    .sort((a, b) => (a.tournament.dates?.start ?? a.tournament.createdAt).localeCompare(b.tournament.dates?.start ?? b.tournament.createdAt));
  type Acc = { name: string; club: string; all: number[] };
  const classes = new Map<string, { name: string; rows: Map<string, Acc> }>();
  const clubs = new Map<string, Acc>();
  const add = (map: Map<string, Acc>, name: string, club: string, points: number) => {
    const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!key) return;
    const row = map.get(key) ?? { name: name.trim(), club, all: [] };
    row.all.push(points); row.club = club || row.club; map.set(key, row);
  };
  const counted = new Set<Id>();
  for (const f of events) {
    const d = f as unknown as Domain;
    const perClub = new Map<string, Acc>();
    for (const r of regattaResults(d)) {
      if (!r.finished || !r.places?.length) continue;
      counted.add(f.tournament.id);
      const key = r.cls.name.replace(/[\s-]/g, '').toLowerCase();
      const cls = classes.get(key) ?? { name: r.cls.name, rows: new Map<string, Acc>() };
      classes.set(key, cls);
      for (const { boat, points } of earned(orderOf(d, r))) {
        add(cls.rows, boat.name || boat.sailNumber, boat.club ?? '', points);
        add(perClub, boat.club ?? '', '', points);
      }
    }
    // A club brings to the series what its best boats earned in each regatta.
    for (const c of perClub.values()) add(clubs, c.name, '', sum(best(c.all, opsOf(d).clubTop)));
  }
  const table = (rows: Map<string, Acc>): SeriesEntry[] => rank([...rows.values()].map(r => {
    const scores = best(r.all, bestOf);
    return { name: r.name, club: r.club, events: r.all.length, counted: scores, points: sum(scores) };
  }));
  return { classes: [...classes.values()].map(c => ({ name: c.name, rows: table(c.rows) })), clubs: table(clubs), events, counted: counted.size };
}

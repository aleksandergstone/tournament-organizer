// Matches for third place and for places 5–8 in a single elimination.
import { describe, expect, it } from 'vitest';
import { bracketParts, knockoutPlaces, podium } from '../src/engine/bracket-view';
import { setPlaceMatches, genSingleElim } from '../src/engine/elim';
import { upcomingOrder } from '../src/engine/display';
import { planKnockout, applyPlan } from '../src/engine/ko-plan';
import { computeStandings } from '../src/engine/standings';
import { genGroupsKnockout } from '../src/engine/generate';
import { previewStructure, specFor } from '../src/engine/mode-info';
import { recordResult } from '../src/engine/result';
import { buildReport } from '../src/engine/output';
import { blankTournament } from '../src/engine/model';
import { isComplete } from '../src/engine/season';
import { DEFAULT_RULES, type Match, type Participant, type PlacesPlayed } from '../src/engine/types';

const field = (n: number): Participant[] => Array.from({ length: n }, (_, i) => ({
  id: `p${i + 1}`, name: `p${i + 1}`, kind: 'team', tags: [], seed: i + 1, active: true, withdrawnRound: null, avatar: null,
}));
const rules = (placesPlayed?: PlacesPlayed) => ({ ...DEFAULT_RULES, seeding: 'seeded' as const, placesPlayed });
const cup = (n: number, placesPlayed?: PlacesPlayed) => genSingleElim(field(n), rules(placesPlayed)).matches;
const no = (id: string | null) => Number(id!.slice(1));
/** The better seed wins, so the right final order is simply 1, 2, 3, … */
function play(matches: Match[], stop: (m: Match) => boolean = () => false): Match[] {
  let ms = matches;
  for (;;) {
    const m = upcomingOrder(ms)[0];
    if (!m || stop(m)) return ms;
    const home = no(m.homeId) < no(m.awayId);
    const r = recordResult(ms, m.id, { homeScore: home ? 2 : 0, awayScore: home ? 0 : 2, status: 'played' }, DEFAULT_RULES, { knockout: true });
    expect(r.issues).toEqual([]);
    ms = r.matches;
  }
}
const order = (ms: Match[]) => knockoutPlaces(ms, id => id ?? '').map(p => [p.place, p.name]);
const pair = (ms: Match[], place: number) => {
  const m = ms.find(x => x.bracket?.place === place);
  return m && [no(m.homeId), no(m.awayId)].sort((a, b) => a - b);
};

describe('matches for places', () => {
  it('leaves the cup as it was unless asked', () => {
    expect(cup(8)).toHaveLength(7);
    expect(order(play(cup(8))).map(p => p[0])).toEqual([1, 2, 3, 3, 5, 5, 5, 5]);
  });

  it('lets the semifinal losers play for third place, before the final', () => {
    const ms = cup(8, 4);
    expect(ms).toHaveLength(8);
    const end = play(ms);
    expect(pair(end, 3)).toEqual([3, 4]);
    expect(order(end).slice(0, 4)).toEqual([[1, 'p1'], [2, 'p2'], [3, 'p3'], [4, 'p4']]);
    expect(order(end).slice(4).map(p => p[0])).toEqual([5, 5, 5, 5]);
    const open = upcomingOrder(play(ms, m => m.bracket?.place === 3));
    expect(open.map(m => m.bracket?.place ?? 'final')).toEqual([3, 'final']);
  });

  it('gives eight entrants eight places', () => {
    const ms = cup(8, 8);
    expect(ms).toHaveLength(12);
    const end = play(ms);
    expect([pair(end, 3), pair(end, 5), pair(end, 7)]).toEqual([[3, 4], [5, 6], [7, 8]]);
    expect(order(end)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, `p${n}`]));
    expect(isComplete(end)).toBe(true);
    const doc = buildReport({ tournament: { ...blankTournament(), format: 'single-elimination' }, participants: field(8), groups: [], matches: end }, 'bracket');
    expect(doc.sections.find(s => s.id === 'champion')!.rows).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, `p${n}`]));
  });

  it('makes only matches that somebody can play', () => {
    for (const [n, placed] of [[2, 0], [3, 0], [4, 1], [5, 1], [6, 2], [7, 3], [8, 5], [9, 5], [13, 5], [16, 5]]) {
      const end = play(cup(n, 8));
      expect(end.filter(m => m.bracket?.kind === 'place'), `${n}`).toHaveLength(placed);
      expect(isComplete(end), `${n}`).toBe(true);
      const places = order(end);
      expect(places, `${n}`).toHaveLength(n);
      const top = Math.min(n, 8);
      if (n >= 4) expect(places.slice(0, top).map(p => p[0]), `${n}`).toEqual(Array.from({ length: top }, (_, i) => i + 1));
      if (n > 8) expect(new Set(places.slice(8).map(p => p[0]))).toEqual(new Set([9]));
    }
  });

  it('names no third place while the match for it is still open', () => {
    let ms = play(cup(4, 4), m => m.bracket?.place === 3);
    const final = ms.find(m => m.bracket?.kind === 'winners' && m.result.status === 'scheduled')!;
    ms = recordResult(ms, final.id, { homeScore: 2, awayScore: 0, status: 'played' }, DEFAULT_RULES, { knockout: true }).matches;
    expect(podium(knockoutPlaces(ms, id => id ?? '')).map(p => p.place)).toEqual([1, 2]);
    expect(isComplete(ms)).toBe(false);
  });

  it('is added to a cup already being played, and taken away again', () => {
    const done = play(cup(8));
    const with3 = setPlaceMatches(done, 4);
    expect(with3.filter(m => m.bracket?.kind !== 'place')).toEqual(done);
    expect(pair(with3, 3)).toEqual([3, 4]);
    const third = with3.find(m => m.bracket?.place === 3)!;
    const played = play(with3);
    // Going on to places 3–8 keeps the third place result that is already in.
    const all = setPlaceMatches(played, 8);
    expect(all.find(m => m.id === third.id)!.result.winnerId).toBe('p3');
    expect(order(play(all)).map(p => p[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(setPlaceMatches(all, 2)).toEqual(done);
  });

  it('replaces the entrant when a semifinal is corrected', () => {
    const end = play(cup(4, 4));
    const semi = end.find(m => m.homeId === 'p1' || m.awayId === 'p1')!;
    const p1Home = semi.homeId === 'p1';
    const fixed = recordResult(end, semi.id, { homeScore: p1Home ? 0 : 2, awayScore: p1Home ? 2 : 0, status: 'played' }, DEFAULT_RULES, { knockout: true }).matches;
    const third = fixed.find(m => m.bracket?.place === 3)!;
    expect(pair(fixed, 3)).toEqual([1, 3]);
    expect(third.result.status).toBe('scheduled');
  });

  it('refuses a draw', () => {
    const ms = play(cup(4, 4), m => m.bracket?.place === 3);
    const third = ms.find(m => m.bracket?.place === 3)!;
    expect(recordResult(ms, third.id, { homeScore: 1, awayScore: 1, status: 'draw' }, DEFAULT_RULES, { knockout: true }).issues).toHaveLength(1);
  });

  it('works after a group stage and is counted in the preview', () => {
    const ps = field(8), r = { ...rules(4), groupCount: 2, advancePerGroup: 2 };
    const g = genGroupsKnockout(ps, r);
    const groupMs = play(g.matches);
    const tables = new Map(g.groups.map(x => [x.id, computeStandings(ps.filter(p => x.participantIds.includes(p.id)), groupMs.filter(m => m.groupId === x.id), r)]));
    const plan = planKnockout({ groups: g.groups, standingsByGroup: tables, participants: ps, rules: r, options: { perGroup: 2, wildcards: 0 }, existingMatches: groupMs });
    const all = applyPlan({ matches: groupMs } as never, plan, r).matches;
    expect(previewStructure('groups-knockout', 8, r).later).toBe(all.length - groupMs.length);
    expect(all.length - groupMs.length).toBe(4);
    expect(order(play(all).filter(m => !m.groupId)).map(p => p[0])).toEqual([1, 2, 3, 4]);
    expect(setPlaceMatches(all, 2).filter(m => m.groupId)).toEqual(groupMs);
  });

  it('is drawn apart from the bracket and offered where it applies', () => {
    expect(bracketParts(cup(8, 8)).map(p => [p.key, p.matches.length])).toEqual([['koTree', 7], ['thirdPlace', 1], ['fifthPlace', 3], ['seventhPlace', 1]]);
    const offered = (f: string) => specFor(f).fields.some(x => x.field === 'placesPlayed');
    expect(['single-elimination', 'groups-knockout', 'double-elimination', 'league', 'swiss'].map(offered)).toEqual([true, true, false, false, false]);
  });
});

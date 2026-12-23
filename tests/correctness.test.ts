// Does the app get the sport right? Every expectation here is worked out on its
// own (a brute-force count, a known federation rule), never read back from the
// code under test.
import { describe, expect, it } from 'vitest';
import { genGroupsKnockout, genLeague, genRoundRobin } from '../src/engine/generate';
import { genSingleElim } from '../src/engine/elim';
import { genDoubleElim } from '../src/engine/double';
import { detectConflicts, suggestSlots } from '../src/engine/schedule';
import { knockoutPlaces } from '../src/engine/bracket-view';
import { applyPlan, planKnockout } from '../src/engine/ko-plan';
import { applyWithdrawals, recordResult, undoWithdrawal } from '../src/engine/result';
import { computeStandings } from '../src/engine/standings';
import { swissPairings } from '../src/engine/swiss';
import { finalPlaces, isComplete } from '../src/engine/season';
import { DEFAULT_RULES, DEFAULT_SETTINGS, type Match, type Participant, type ProjectFile, type RuleSet } from '../src/engine/types';
import { blankTournament } from '../src/engine/model';

const field = (n: number): Participant[] => Array.from({ length: n }, (_, i) => ({
  id: `p${i + 1}`, name: `P${String(i + 1).padStart(2, '0')}`, kind: 'player', tags: [], seed: i + 1, active: true,
}));
const no = (id: string | null) => Number((id ?? 'p0').slice(1));
const rules = (patch: Partial<RuleSet> = {}): RuleSet => ({ ...DEFAULT_RULES, ...patch });

/** Plays everything that can be played; `winner` decides who takes a pairing. */
function playOut(start: Match[], winner: (m: Match) => string, r = rules(), knockout = true): Match[] {
  let ms = start;
  for (;;) {
    const m = ms.find(x => x.homeId && x.awayId && x.result.status === 'scheduled');
    if (!m) return ms;
    const home = winner(m) === m.homeId;
    const res = recordResult(ms, m.id, { homeScore: home ? 2 : 0, awayScore: home ? 0 : 2, status: 'played' }, r, { knockout });
    expect(res.issues).toEqual([]);
    ms = res.matches;
  }
}
const favourite = (m: Match) => (no(m.homeId) < no(m.awayId) ? m.homeId! : m.awayId!);
const file = (over: Partial<ProjectFile>): ProjectFile => ({
  version: 1, app: 'tournament-organizer', tournament: blankTournament(), participants: [], groups: [],
  matches: [], audit: [], settings: DEFAULT_SETTINGS, ...over,
});

describe('single elimination seeding', () => {
  it('pairs 1-8, 4-5, 2-7, 3-6 so the best two can only meet in the final', () => {
    const r1 = genSingleElim(field(8), rules()).matches.filter(m => m.round === 1);
    expect(r1.map(m => [no(m.homeId), no(m.awayId)])).toEqual([[1, 8], [4, 5], [2, 7], [3, 6]]);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 16, 21, 32, 33])('with %i players and no upsets, seeds finish 1, 2, 3, 3', n => {
    const ms = playOut(genSingleElim(field(n), rules()).matches, favourite);
    const real = ms.filter(m => m.result.status !== 'bye');
    expect(real).toHaveLength(n - 1);              // everyone but the winner loses once
    const places = knockoutPlaces(ms, id => id ?? '');
    expect(places).toHaveLength(n);
    const top = places.slice(0, Math.min(n, 4)).map(p => [p.place, no(p.id)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(top).toEqual([[1, 1], [2, 2], [3, 3], [3, 4]].slice(0, n));
  });

  it('gives the free passes to the best seeds', () => {
    const byes = genSingleElim(field(6), rules()).matches.filter(m => m.result.status === 'bye');
    expect(byes.map(m => no(m.homeId)).sort()).toEqual([1, 2]);
  });

  it('names nobody champion before the final is played', () => {
    let ms = genSingleElim(field(8), rules()).matches;
    for (const m of ms.filter(x => x.round === 1)) {
      ms = recordResult(ms, m.id, { homeScore: 1, awayScore: 0, status: 'played' }, rules(), { knockout: true }).matches;
    }
    expect(knockoutPlaces(ms, id => id ?? '')).toEqual([]);
  });
});

describe('double elimination', () => {
  it.each([3, 4, 5, 6, 7, 8, 11, 16, 19])('with %i players nobody is out before a second defeat', n => {
    // A lopsided but deterministic set of results, so upsets happen too.
    const odd = (m: Match) => ((no(m.homeId) * 7 + no(m.awayId) * 3) % 5 < 2 ? m.awayId! : m.homeId!);
    const ms = playOut(genDoubleElim(field(n), rules()).matches, odd);
    const lost = new Map<string, number>();
    for (const m of ms.filter(x => x.result.status === 'played')) {
      const l = m.result.winnerId === m.homeId ? m.awayId! : m.homeId!;
      lost.set(l, (lost.get(l) ?? 0) + 1);
    }
    const places = knockoutPlaces(ms, id => id ?? '');
    expect(places).toHaveLength(n);
    expect(lost.get(places[0].id) ?? 0).toBeLessThan(2);
    for (const p of places.slice(1)) expect(lost.get(p.id), p.id).toBe(2);
    expect(isComplete(ms)).toBe(true);
  });

  it('waits for the reset when the losers side takes the first grand final', () => {
    let ms = genDoubleElim(field(4), rules()).matches;
    const until = (stop: number) => {
      for (;;) {
        const m = ms.find(x => x.homeId && x.awayId && x.result.status === 'scheduled' && x.round < stop);
        if (!m) return;
        const h = favourite(m) === m.homeId;
        ms = recordResult(ms, m.id, { homeScore: h ? 1 : 0, awayScore: h ? 0 : 1, status: 'played' }, rules(), { knockout: true }).matches;
      }
    };
    until(900);
    const gf = ms.find(m => m.round === 900)!;
    ms = recordResult(ms, gf.id, { homeScore: 0, awayScore: 1, status: 'played' }, rules(), { knockout: true }).matches;
    expect(knockoutPlaces(ms, id => id ?? '')).toEqual([]);
    until(999);
    expect(knockoutPlaces(ms, id => id ?? '').map(p => [p.place, no(p.id)])).toEqual([[1, 1], [2, 2], [3, 3], [4, 4]]);
  });

  it('builds exactly the ending the organizer picked', () => {
    const rounds = (e: RuleSet['doubleElimEnding']) =>
      genDoubleElim(field(8), rules({ doubleElimEnding: e })).matches.filter(m => m.round >= 899).map(m => m.round).sort();
    expect(rounds('single')).toEqual([900]);
    expect(rounds('double')).toEqual([900, 901]);
    expect(rounds('thirdPlace')).toEqual([899, 900]);
  });
});

describe('round robin and league', () => {
  it.each([3, 4, 5, 8, 9])('%i players: everyone meets everyone once and never twice in a round', n => {
    const ms = genRoundRobin(field(n), rules()).filter(m => m.result.status !== 'bye');
    const pairs = new Set(ms.map(m => [m.homeId, m.awayId].sort().join('-')));
    expect(ms).toHaveLength(n * (n - 1) / 2);
    expect(pairs.size).toBe(ms.length);
    for (const r of new Set(ms.map(m => m.round))) {
      const ids = ms.filter(m => m.round === r).flatMap(m => [m.homeId, m.awayId]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('a table matches one added up by hand, and a free round is worth nothing', () => {
    const ps = field(5);
    const ms = playOut(genLeague(ps, rules({ homeAway: true })), favourite, rules(), false);
    const table = computeStandings(ps, ms, rules());
    // P1 wins all 8 games, P2 six, … P5 none. Three points a win, two goals a win.
    expect(table.map(r => [no(r.participantId), r.played, r.wins, r.losses, r.points, r.diff])).toEqual([
      [1, 8, 8, 0, 24, 16], [2, 8, 6, 2, 18, 8], [3, 8, 4, 4, 12, 0], [4, 8, 2, 6, 6, -8], [5, 8, 0, 8, 0, -16],
    ]);
  });
});

describe('swiss', () => {
  it('opens with the top half against the bottom half', () => {
    const r1 = swissPairings(field(8), [], new Map(), 1);
    expect(r1.map(m => [no(m.homeId), no(m.awayId)].sort((a, b) => a - b))).toEqual([[1, 5], [2, 6], [3, 7], [4, 8]]);
  });

  it.each([[6, 5], [7, 5], [8, 7], [9, 5], [10, 7], [16, 7], [25, 7]])('%i players, %i rounds: no rematch, one bye at most each', (n, rounds) => {
    const ps = field(n);
    let ms: Match[] = [];
    for (let r = 1; r <= rounds; r++) {
      const pts = new Map(computeStandings(ps, ms, rules()).map(x => [x.participantId, x.points]));
      ms = playOut([...ms, ...swissPairings(ps, ms, pts, r)],
        m => ((no(m.homeId) * r + no(m.awayId)) % 3 ? favourite(m) : (favourite(m) === m.homeId ? m.awayId! : m.homeId!)), rules(), false);
    }
    const pairs = ms.filter(m => m.awayId).map(m => [m.homeId, m.awayId].sort().join('-'));
    expect(new Set(pairs).size).toBe(pairs.length);
    const byes = ms.filter(m => m.result.status === 'bye').map(m => m.homeId);
    expect(new Set(byes).size).toBe(byes.length);
    expect(byes).toHaveLength(n % 2 ? rounds : 0);
  });

  it('is not over until every planned round has been paired', () => {
    const t = { ...blankTournament(), format: 'swiss' as const, rules: rules({ swissRounds: 3 }) };
    const ms = playOut(swissPairings(field(4), [], new Map(), 1), favourite, rules(), false);
    expect(isComplete(ms, t)).toBe(false);
  });
});

describe('groups and knockout', () => {
  it.each([[8, 2, 2], [12, 3, 2], [16, 4, 2], [16, 2, 4], [15, 4, 2]])('%i players in %i groups, %i advance: no group rematch in the first knockout round', (n, groupCount, perGroup) => {
    const ps = field(n), r = rules({ groupCount, advancePerGroup: perGroup });
    const g = genGroupsKnockout(ps, r);
    const ms = playOut(g.matches, favourite, r, false);
    const tables = new Map(g.groups.map(x => [x.id, computeStandings(
      ps.filter(p => x.participantIds.includes(p.id)), ms.filter(m => m.groupId === x.id), r)]));
    const plan = planKnockout({ groups: g.groups, standingsByGroup: tables, participants: ps, rules: r,
      options: { perGroup, wildcards: 0 }, existingMatches: ms });
    expect(plan.reason).toBeNull();
    // The best of each group really are the ones who go through.
    const expected = g.groups.flatMap(x => x.participantIds.map(no).sort((a, b) => a - b).slice(0, perGroup)).sort((a, b) => a - b);
    expect(plan.qualifiers.map(q => no(q.participantId)).sort((a, b) => a - b)).toEqual(expected);

    const groupOf = new Map(g.groups.flatMap(x => x.participantIds.map(id => [id, x.id] as const)));
    const first = Math.min(...plan.matches.map(m => m.round));
    for (const m of plan.matches.filter(x => x.round === first && x.awayId)) {
      expect(groupOf.get(m.homeId!)).not.toBe(groupOf.get(m.awayId!));
    }

    // The cup winner wins the event, whatever the group points say.
    const t = { ...blankTournament(), format: 'groups-knockout' as const, rules: r };
    expect(isComplete(ms, t)).toBe(false);
    const underdog = plan.qualifiers.map(q => no(q.participantId)).sort((a, b) => b - a)[0];
    const done = playOut(applyPlan({ tournament: t, participants: ps, groups: g.groups, matches: ms, audit: [] }, plan, r).matches,
      m => (no(m.homeId) === underdog ? m.homeId! : no(m.awayId) === underdog ? m.awayId! : favourite(m)), r);
    const places = finalPlaces(file({ tournament: t, participants: ps, groups: g.groups, matches: done }));
    expect(no(places[0].participantId)).toBe(underdog);
    expect(places).toHaveLength(n);
  });
});

describe('round robin fairness', () => {
  it('gives everyone an equal share of home matches', () => {
    for (let n = 3; n <= 14; n++) {
      const ps = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, active: true, tags: [], seed: i + 1 }));
      const home = new Map<string, number>(ps.map(p => [p.id, 0]));
      for (const m of genRoundRobin(ps as never, blankTournament().rules)) if (m.homeId && m.awayId) home.set(m.homeId, home.get(m.homeId)! + 1);
      expect(Math.max(...home.values()) - Math.min(...home.values()), `${n} players`).toBeLessThanOrEqual(1);
    }
  });
});

describe('correcting a bracket', () => {
  it('leaves the state it started from untouched, so undo brings everything back', () => {
    const rules = blankTournament().rules;
    const ps = Array.from({ length: 4 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, active: true, tags: [], seed: i + 1 }));
    let ms = genSingleElim(ps as never, rules).matches;
    for (let i = 0; i < 3; i++) {
      const open = ms.find(m => m.homeId && m.awayId && m.result.status === 'scheduled')!;
      ms = recordResult(ms, open.id, { homeScore: 2, awayScore: 1, status: 'played' }, rules, { knockout: true }).matches;
    }
    const before = JSON.stringify(ms);
    const semi = ms.find(m => m.round === 1)!;
    const after = recordResult(ms, semi.id, { homeScore: 0, awayScore: 1, status: 'played' }, rules, { knockout: true }).matches;
    expect(JSON.stringify(ms)).toBe(before);
    expect(after.find(m => m.round === 2)!.result.status).toBe('scheduled');
  });
});

describe('withdrawing from a double elimination', () => {
  const rules = blankTournament().rules;
  const ps = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, active: true, tags: [], seed: i + 1 }));
  const start = () => genDoubleElim(ps as never, rules).matches;
  it('also clears the losers bracket, so nobody waits for a player who left', () => {
    let ms = applyWithdrawals(start(), new Set(['p0'])).matches;
    for (let i = 0; i < 30; i++) {
      const open = ms.find(m => m.homeId && m.awayId && m.result.status === 'scheduled');
      if (!open) break;
      expect([open.homeId, open.awayId]).not.toContain('p0');
      ms = applyWithdrawals(recordResult(ms, open.id, { homeScore: 2, awayScore: 1, status: 'played' }, rules, { knockout: true }).matches, new Set(['p0'])).matches;
    }
    expect(knockoutPlaces(ms, id => id ?? '')).toHaveLength(8);
  });
  it('gives the matches back when the entrant returns', () => {
    const ms = undoWithdrawal(applyWithdrawals(start(), new Set(['p0'])).matches, 'p0');
    expect(ms.filter(m => m.result.status === 'walkover')).toHaveLength(0);
    expect(ms.filter(m => m.homeId && m.awayId && m.result.status === 'scheduled')).toHaveLength(4);
  });
});

describe('planning the day', () => {
  const ps = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, active: true, tags: [], seed: i + 1 }));
  const courts = [{ id: 'c1', name: 'C1', kind: 'court' as const }, { id: 'c2', name: 'C2', kind: 'court' as const }];
  const at = (h: number, m = 0) => new Date(2027, 0, 9, h, m).toISOString();
  const apply = (ms: Match[], plan: ReturnType<typeof suggestSlots>) => ms.map(m => {
    const s = plan.find(x => x.matchId === m.id);
    return s ? { ...m, scheduledAt: s.start, resourceId: s.resourceId, durationMin: s.durationMin } : m;
  });
  it('uses every place and never sends anyone to two matches at once', () => {
    const ms = genRoundRobin(ps as never, blankTournament().rules);
    const plan = suggestSlots(ms, courts, { dayStart: at(9), defaultDurationMin: 30 });
    expect(plan).toHaveLength(15);
    expect(new Set(plan.map(s => s.resourceId)).size).toBe(2);
    expect(detectConflicts(apply(ms, plan), courts)).toEqual([]);
    // 15 half-hour matches on two courts need at least eight slots.
    const last = Math.max(...plan.map(s => +new Date(s.end)));
    expect(last - +new Date(at(9))).toBeLessThanOrEqual(10 * 30 * 60_000);
  });
  it('starts a round only after the matches it depends on', () => {
    const ms = genSingleElim(ps as never, blankTournament().rules).matches;
    const plan = new Map(suggestSlots(ms, courts, { dayStart: at(9) }).map(s => [s.matchId, s]));
    for (const m of ms) for (const src of [m.bracket?.srcHome?.w, m.bracket?.srcAway?.w]) {
      if (src && plan.has(src) && plan.has(m.id)) expect(plan.get(m.id)!.start >= plan.get(src)!.end).toBe(true);
    }
  });
  it('stops for the night and goes on at the starting hour', () => {
    const ms = genRoundRobin(ps as never, blankTournament().rules);
    const plan = suggestSlots(ms, courts.slice(0, 1), { dayStart: at(9), dayEnd: '12:00', defaultDurationMin: 60 });
    expect(new Set(plan.map(s => new Date(s.start).getDate())).size).toBe(5);
    expect(plan.every(s => new Date(s.start).getHours() >= 9 && new Date(s.end).getHours() <= 12)).toBe(true);
  });
  it('reports an entrant booked on two places', () => {
    const [a, b] = genRoundRobin(ps as never, blankTournament().rules).filter(m => m.homeId === 'p1' || m.awayId === 'p1');
    const ms = [{ ...a, scheduledAt: at(9), resourceId: 'c1' }, { ...b, scheduledAt: at(9, 15), resourceId: 'c2' }];
    expect(detectConflicts(ms, courts).map(c => c.kind)).toEqual(['entrant']);
  });
});

describe('home and away', () => {
  it('names the return rounds the same way as the first ones', () => {
    const names = [...new Set(genRoundRobin(field(4), rules({ homeAway: true })).map(m => m.roundName.replace(/\d+/, '#')))];
    expect(names).toHaveLength(1);
  });
});

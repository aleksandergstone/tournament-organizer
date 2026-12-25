import { describe, expect, it } from 'vitest';
import { guideStep } from '../src/engine/guide';
import { blankTournament, type Domain } from '../src/engine/model';
import { genSingleElim } from '../src/engine/elim';
import { recordResult } from '../src/engine/result';
import type { Participant } from '../src/engine/types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: 'p' + i, name: 'P' + i, kind: 'team', tags: [], seed: i + 1, active: true, withdrawnRound: null, avatar: null,
})) as Participant[];
const project = (n: number): Domain => ({ tournament: { ...blankTournament(), name: 'Cup' }, participants: people(n), groups: [], matches: [], audit: [], resources: [] });

describe('the first-tournament guide follows the project itself', () => {
  it('starts with a new tournament even when another one is open', () => {
    const open = project(4);
    expect(guideStep(open, open.tournament.id, 'wizard')).toBe('create');
    expect(guideStep(open, open.tournament.id, 'home')).toBe('create');
  });

  it('goes players, draw, result, done — with a bye in the draw', () => {
    expect(guideStep(project(1), 'old', 'participants')).toBe('players');
    expect(guideStep(project(3), 'old', 'participants')).toBe('players');
    const d = project(3);
    expect(guideStep(d, 'old', 'rules')).toBe('draw');
    d.matches = genSingleElim(d.participants, d.tournament.rules).matches;
    // A bye is not a result the organizer entered.
    expect(guideStep(d, 'old', 'bracket')).toBe('result');
    const m = d.matches.find(x => x.homeId && x.awayId)!;
    const r = recordResult(d.matches, m.id, { homeScore: 2, awayScore: 1, status: 'played' }, d.tournament.rules, { knockout: true });
    expect(r.issues).toEqual([]);
    expect(guideStep({ ...d, matches: r.matches }, 'old', 'matches')).toBe('done');
  });

  it('stays out of regattas', () => {
    const d = project(3);
    expect(guideStep(d, d.tournament.id, 'sailing-wizard')).toBeNull();
    d.tournament.format = 'fleet-racing';
    expect(guideStep(d, 'old', 'sailing-overview')).toBeNull();
  });
});

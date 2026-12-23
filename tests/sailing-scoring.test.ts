import { describe, expect, it } from 'vitest';
import { computeSailingStandings, scoreRaceResults } from '../src/engine/sailing-scoring';
import { DEFAULT_RULES, type Boat, type Race, type RaceResult, type RaceResultStatus } from '../src/engine/types';

const boats: Boat[] = ['a', 'b', 'c'].map(id => ({
  id, name: id.toUpperCase(), sailNumber: id, classId: 'class',
  crewIds: [], active: true,
}));

function result(boatId: string, position: number | null, status: RaceResultStatus = 'FINISHED'): RaceResult {
  return {
    id: `result-${boatId}`, raceId: 'race', boatId, position, points: 0,
    status, penalty: null, adjustment: null, finishTime: null, elapsedSeconds: null, correctedSeconds: null, notes: '',
  };
}

function race(id: string, status: Race['status'], results: RaceResult[]): Race {
  return {
    id, number: 1, classId: 'class', status,
    publicationStatus: 'draft',
    corrections: [],
    results: results.map(item => ({ ...item, id: `${id}-${item.id}`, raceId: id })),
  };
}

describe('sailing scoring', () => {
  it('scores low-point finishers by place and non-finishers after the fleet', () => {
    const scored = scoreRaceResults([
      result('a', 2), result('b', 1), result('c', null, 'DNS'),
    ]);
    expect(scored.map(item => item.points)).toEqual([2, 1, 4]);
  });

  it('uses the selected high-point scale', () => {
    const scored = scoreRaceResults([result('a', 1), result('b', 2), result('c', 3)], 'high-point');
    expect(scored.map(item => item.points)).toEqual([3, 2, 1]);
  });

  it('does not include results from races that are not finished', () => {
    const standings = computeSailingStandings(
      boats,
      [race('unfinished', 'started', [result('a', 1), result('b', 2), result('c', 3)])],
      { ...DEFAULT_RULES },
    );
    expect(standings.every(row => row.raceResults.length === 0 && row.totalPoints === 0)).toBe(true);
  });

  it('discards the worst low-point result and ranks the net totals', () => {
    const results1 = scoreRaceResults([result('a', 1), result('b', 2), result('c', 3)]);
    const results2 = scoreRaceResults([result('a', 3), result('b', 1), result('c', 2)]);
    const standings = computeSailingStandings(
      boats,
      [race('r1', 'finished', results1), race('r2', 'finished', results2)],
      { ...DEFAULT_RULES, discardProfile: { racesToQualify: 2, schedule: [[2, 1]] } },
    );
    expect(standings.map(row => [row.boatId, row.totalPoints, row.discardedPoints, row.netPoints]))
      .toEqual([['b', 3, 2, 1], ['a', 4, 3, 1], ['c', 5, 3, 2]]);
  });

  it('reverses both ranking and discard direction for high-point scoring', () => {
    const one = scoreRaceResults([result('a', 1), result('b', 2), result('c', 3)], 'high-point');
    const two = scoreRaceResults([result('a', 3), result('b', 1), result('c', 2)], 'high-point');
    const standings = computeSailingStandings(
      boats,
      [race('r1', 'finished', one), race('r2', 'finished', two)],
      { ...DEFAULT_RULES, scoringSystem: 'high-point', discardProfile: { racesToQualify: 2, schedule: [[2, 1]] } },
    );
    expect(standings[0].boatId).toBe('b');
    expect(standings[0].netPoints).toBe(3);
  });

  // ---- hand-worked examples from the Racing Rules of Sailing, Appendix A ----
  const net = (races: Race[], rules = {}) => computeSailingStandings(boats, races, { ...DEFAULT_RULES, ...rules })
    .map(r => [r.boatId, r.netPoints, r.rank]);

  it('closes the places up behind a disqualified boat (A6.1)', () => {
    const scored = scoreRaceResults([result('a', null, 'DSQ'), result('b', 2), result('c', 3)]);
    expect(scored.map(r => r.points)).toEqual([4, 1, 2]);
  });
  it('shares the points of a dead heat (A7)', () => {
    const scored = scoreRaceResults([result('a', 1), result('b', 1), result('c', 3)]);
    expect(scored.map(r => r.points)).toEqual([1.5, 1.5, 3]);
  });
  it('adds a fifth of the score for not finishing for SCP and ZFP, never worse than it (44.3c)', () => {
    // Three entries: not finishing is 4 points, one fifth of it 0.8.
    expect(scoreRaceResults([result('a', 1, 'SCP'), result('b', 2), result('c', 3, 'ZFP')]).map(r => r.points)).toEqual([1.8, 2, 3.8]);
    expect(scoreRaceResults([result('a', 1), result('b', 2), { ...result('c', 3, 'DPI'), adjustment: 5 }])[2].points).toBe(4);
  });
  it('gives redress as points or as the average of the other races (A9)', () => {
    const races = [
      race('r1', 'finished', [result('a', 1), result('b', 2), result('c', 3)]),
      race('r2', 'finished', [result('a', 2), result('b', 1), result('c', 3)]),
      race('r3', 'finished', [result('a', null, 'RDG'), result('b', 1), result('c', 2)]),
    ];
    expect(net(races).find(r => r[0] === 'a')![1]).toBe(4.5);
    races[2].results[0].adjustment = 2;
    expect(net(races).find(r => r[0] === 'a')![1]).toBe(5);
  });
  it('never drops a DNE, and drops the next worst instead', () => {
    const rules = { discardProfile: { racesToQualify: 3, schedule: [[3, 1]] as [number, number][] } };
    const rows = net([
      race('r1', 'finished', [result('a', null, 'DNE'), result('b', 1), result('c', 2)]),
      race('r2', 'finished', [result('a', 3), result('b', 1), result('c', 2)]),
      race('r3', 'finished', [result('a', 1), result('b', 2), result('c', 3)]),
    ], rules);
    expect(rows.find(r => r[0] === 'a')![1]).toBe(5); // 4 DNE + 1, the third place dropped
  });
  it('breaks a tie by the best single scores (A8.1), then by the last race (A8.2)', () => {
    // a: 1+3, b: 2+2 → a has the better best score.
    expect(net([
      race('r1', 'finished', [result('a', 1), result('b', 2), result('c', 3)]),
      race('r2', 'finished', [result('a', 3), result('b', 2), result('c', 1)]),
    ]).map(r => r[0])).toEqual(['c', 'a', 'b']);
    // a: 1+2, b: 2+1 → same scores, b won the last race.
    expect(net([
      race('r1', 'finished', [result('a', 1), result('b', 2), result('c', 3)]),
      race('r2', 'finished', [result('a', 2), result('b', 1), result('c', 3)]),
    ]).map(r => [r[0], r[2]])).toEqual([['b', 1], ['a', 2], ['c', 3]]);
  });
  it('scores a boat missing from a race one place behind the entries', () => {
    expect(net([race('r1', 'finished', [result('a', 1), result('b', 2)])])).toEqual([['a', 1, 1], ['b', 2, 2], ['c', 4, 3]]);
  });
  it('uses the bonus table and the table the organizer typed', () => {
    const all = [result('a', 1), result('b', 2), result('c', 3)];
    expect(scoreRaceResults(all, 'bonus-point').map(r => r.points)).toEqual([0, 3, 5.7]);
    const rows = net([race('r1', 'finished', [result('a', 1), result('b', 2), result('c', null, 'DNF')])], { scoringSystem: 'custom', customPoints: { 1: 25, 2: 18, 3: 15 } });
    expect(rows).toEqual([['a', 25, 1], ['b', 18, 2], ['c', 0, 3]]);
  });
});

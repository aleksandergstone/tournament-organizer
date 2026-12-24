// The race day end to end without a screen: timetable, panel record, import, protest.
import { describe, expect, it } from 'vitest';
import { blankTournament, type Domain } from '../src/engine/model';
import { regattaRules } from '../src/engine/sailing-modes';
import { placeText, racePlaces, regattaResults, syncRaces } from '../src/engine/regatta';
import { addBreak, addProtest, approvedOnly, approveFinish, blankRace, decideProtest, hourOf, importRecord, movedStarts, officePlan, opsOf, planDays, raceDay, racesInOrder, recordDiff, removeBreak, setStarts, swapStarts, takeFinishes, undoDecision, waitsFor } from '../src/engine/regatta-ops';
import { boatsAtSea, cleanEntry, officeState, protestTimes, publicLog, shiftStarts, type Entry } from '../src/engine/committee';
import { buildSnapshot } from '../src/engine/publish';
import { regattaSections } from '../src/engine/output';

const T = (hm: string, s = 0) => new Date(`2026-06-13T${hm}:${String(s).padStart(2, '0')}`).toISOString();
function event(): Domain {
  const boats = (cls: string, n: number) => Array.from({ length: n }, (_, i) => ({
    id: `${cls}${i + 1}`, name: `Helm ${cls}${i + 1}`, crew: cls === 'b' ? [{ name: `Crew ${cls}${i + 1}`, role: 'crew' as const }] : [], sailNumber: String(i + 1), classId: cls, crewIds: [], active: true,
  }));
  return syncRaces({
    tournament: { ...blankTournament(), name: 'Cup', format: 'fleet-racing', dates: { start: '2026-06-13', end: '2026-06-14' }, rules: { ...regattaRules('fleet-racing'), scheduledRaces: 4, discardProfile: undefined } },
    participants: [], groups: [], matches: [], audit: [], races: [], boatClasses: [{ id: 'a', name: 'ILCA' }, { id: 'b', name: '420', crewSize: 2 }], boats: [...boats('a', 3), ...boats('b', 3)],
  });
}
let n = 0;
const log = (type: Entry['type'], at: string, more: Partial<Entry> = {}): Entry => ({ id: `e${String(++n).padStart(4, '0')}`, by: 'Ola', type, at, ...more });
const raceOf = (d: Domain, cls: string, no = 1) => d.races!.find(r => r.classId === cls && r.number === no)!;

describe('the timetable', () => {
  const told = (d: Domain) => { const list = racesInOrder(d); return list.map((r, i) => `${raceDay(r).slice(-2)} ${r.scheduledStart ? hourOf(r.scheduledStart) : raceDay(r) ? waitsFor(list, i) : '-'} ${r.classId}${r.number}`); };
  it('gives an hour to the first race of a day only and lets the others follow', () => {
    expect(told(planDays(event()))).toEqual(['13 11:05 a1', '13 start b1', '13 finish a2', '13 start b2', '14 11:05 a3', '14 start b3', '14 finish a4', '14 start b4']);
  });
  it('puts a break in front of a race, which then has an hour, and keeps it in place when races swap', () => {
    const base = planDays(event()), [a2, b2] = [raceOf(base, 'a', 2).id, raceOf(base, 'b', 2).id];
    const lunch = addBreak(base, a2, 'Lunch');
    // One turn of 60 minutes after 11:05, and an hour of rest.
    expect(told(lunch).slice(0, 4)).toEqual(['13 11:05 a1', '13 start b1', '13 13:05 a2', '13 start b2']);
    expect(regattaSections(lunch, 'schedule')[0].rows!.map(r => r[0])).toEqual(['11:00', expect.any(String), '', '13:00', expect.any(String)]);
    const swapped = swapStarts(lunch, a2, b2);
    expect(told(swapped).slice(2, 4)).toEqual(['13 13:05 b2', '13 start a2']);
    expect(officePlan(swapped).breaks).toEqual([{ raceId: b2, label: 'Lunch' }]);
    expect(told(removeBreak(lunch, a2))).toEqual(told(base));
    expect(planDays(lunch).regatta!.breaks).toEqual([]);
  });
  it('leaves out races that would start after the last warning', () => {
    let d = event();
    d = { ...d, regatta: { ...opsOf(d), days: [{ date: '2026-06-13', first: '11:00', last: '12:00', races: 4, protestUntil: '' }] } };
    expect(told(planDays(d))).toEqual(['13 11:05 a1', '13 start b1', '13 finish a2', '13 start b2', ' - a3', ' - b3', ' - a4', ' - b4']);
  });
  it('swaps two races and shifts one with everything after it that day', () => {
    let d = planDays(event());
    const [a, b] = [raceOf(d, 'a'), raceOf(d, 'b')];
    d = swapStarts(d, a.id, b.id);
    expect(told(d).slice(0, 3)).toEqual(['13 11:05 b1', '13 start a1', '13 finish a2']);
    d = setStarts(d, { [a.id]: T('11:10'), [raceOf(d, 'a', 2).id]: T('12:05'), [raceOf(d, 'b', 2).id]: T('12:10') });
    const moved = shiftStarts(d.races!.map(r => ({ id: r.id, start: r.scheduledStart ?? null })), a.id, 30, officePlan(d).zone);
    expect(Object.keys(moved)).toHaveLength(3); // not the race before it, not tomorrow
    expect(hourOf(moved[a.id])).toBe('11:40');
  });
  it('takes over starts moved afloat, once, and lets a later change in the app win', () => {
    let d = planDays(event());
    d = { ...d, regatta: { ...d.regatta!, startsAt: T('09:00') } };
    const a = raceOf(d, 'a');
    const entry = log('plan', T('10:00'), { starts: { [a.id]: T('11:30') } });
    const see = (x: Domain) => movedStarts(x, officeState(officePlan(x), [entry], Date.parse(T('10:01'))));
    expect(see(d)).toEqual({ [a.id]: T('11:30') });
    expect(see(setStarts(d, see(d)))).toEqual({});
    expect(see(setStarts(d, { [a.id]: T('12:00') }))).toEqual({});
  });
});

describe('the committee record', () => {
  const d = planDays(event());
  const plan = officePlan(d);
  const [a, b] = [raceOf(d, 'a').id, raceOf(d, 'b').id];
  const at = (l: Entry[], hm: string, s = 0) => officeState(plan, l, Date.parse(T(hm, s)));
  const stage = (l: Entry[], hm: string, id = a) => at(l, hm).races.find(s => s.race.id === id)!;
  const go = [log('sequence', T('10:58'), { raceIds: [a], startAt: T('11:05'), prep: 'I' }), log('sequence', T('11:01'), { raceIds: [b], startAt: T('11:10') })];

  it('flies the flags of rule 26 by the clock and starts the race by itself', () => {
    expect(at(go, '10:59').flags).toEqual([]);
    expect(at(go, '11:00').flags).toEqual(['class:a']);
    expect(at(go, '11:02').flags).toEqual(['class:a', 'I']);
    expect(at(go, '11:04').flags).toEqual(['class:a']);
    // The start of the first class is the warning signal of the next one.
    expect(at(go, '11:05').flags).toEqual(['class:b']);
    expect([stage(go, '11:04').stage, stage(go, '11:05').stage]).toEqual(['sequence', 'running']);
    expect(at(go, '10:59').next).toBe(Date.parse(T('11:00')));
  });
  it('sorts two classes finishing together, whatever order the entries arrive in', () => {
    const f = (boatId: string | null, race: string | null, s: number) => log('finish', T('11:50', s), { boatId, raceIds: race ? [race] : [] });
    const mixed = [f('b2', b, 1), f('a3', a, 2), f('b1', b, 3), f(null, null, 4), f('a1', a, 5)];
    const all = [...go, ...mixed].reverse();
    const seen = at(all, '11:51');
    expect(seen.races.filter(s => s.finishes.length).map(s => s.finishes.map(x => x.boatId))).toEqual([['a3', 'a1'], ['b2', 'b1']]);
    expect(seen.unknown).toHaveLength(1);
    expect(boatsAtSea(seen).map(x => x.boatId)).toEqual(['a2', 'b3']);
    // Naming the unknown boat puts it where it finished, not at the end.
    const named = at([...all, log('edit', T('11:55'), { target: mixed[3].id, boatId: 'a2', raceIds: [a] })], '11:56');
    expect(named.races[0].finishes.map(x => x.boatId)).toEqual(['a3', 'a2', 'a1']);
    expect(named.unknown).toEqual([]);
  });
  it('undoes an entry, and undoes the undo', () => {
    const fin = log('finish', T('11:50'), { boatId: 'a1', raceIds: [a] });
    const undo = log('void', T('11:51'), { target: fin.id });
    expect(stage([...go, fin, undo], '11:52').finishes).toHaveLength(0);
    expect(stage([...go, fin, undo, log('void', T('11:52'), { target: undo.id })], '11:53').finishes).toHaveLength(1);
  });
  it('wipes the finish after a general recall but keeps a black flag', () => {
    const l = [...go, log('code', T('11:05', 5), { raceIds: [a], boatId: 'a1', code: 'BFD' }), log('code', T('11:05', 6), { raceIds: [a], boatId: 'a2', code: 'OCS' }), log('recall', T('11:05', 20), { raceIds: [a], up: ['SUB1'] })];
    expect(stage(l, '11:06')).toMatchObject({ stage: 'postponed', codes: { a1: 'BFD' }, finishes: [] });
    expect(at(l, '11:06').flags).toContain('SUB1');
  });
  it('opens protest time only when the last race of the class that day is over', () => {
    const over = (id: string, hm: string) => [log('start', T(hm), { raceIds: [id] }), log('finish', T(hm, 30), { raceIds: [id], boatId: 'a1' }), log('close', T(hm, 50), { raceIds: [id] })];
    const one = over(a, '11:05'), two = over(raceOf(d, 'a', 2).id, '12:05');
    expect(protestTimes(plan, at(one, '11:30'))).toEqual([]);
    expect(protestTimes(plan, at([...one, ...two], '12:30'))).toEqual([{ classId: 'a', day: '2026-06-13', until: T('13:05', 30) }]);
  });
  it('shows the public no start codes, notes or names of officials', () => {
    const l = [...go, log('code', T('11:05'), { raceIds: [a], boatId: 'a1', code: 'OCS' }), log('code', T('11:20'), { raceIds: [a], boatId: 'a2', code: 'RET' }), log('note', T('11:21'), { text: 'x' }), log('penalty', T('11:22'), { boatId: 'a1' })];
    const seen = publicLog(l);
    expect(seen.map(e => e.code ?? e.type)).toEqual(['sequence', 'sequence', 'RET']);
    expect(JSON.stringify(seen)).not.toContain('Ola');
  });
  it('refuses malformed entries and strips what it does not know', () => {
    expect(cleanEntry({ id: 'x', type: 'finish', at: 'yesterday' }, 'Ola')).toBeNull();
    expect(cleanEntry({ id: 'x', type: 'hack', at: T('11:00') }, 'Ola')).toBeNull();
    expect(cleanEntry({ id: 'x', type: 'flag', at: T('11:00'), by: 'Somebody', up: ['AP', '<b>'], evil: 1 }, 'Ola')).toEqual({ id: 'x', type: 'flag', at: T('11:00'), by: 'Ola', up: ['AP'] });
  });
});

describe('from the record to official results', () => {
  let d = planDays(event());
  const a = raceOf(d, 'a').id;
  const l = [log('start', T('11:05'), { raceIds: [a] }), log('code', T('11:05', 9), { raceIds: [a], boatId: 'a1', code: 'OCS' }),
    log('finish', T('11:50'), { raceIds: [a], boatId: 'a1' }), log('finish', T('11:51'), { raceIds: [a], boatId: 'a3' }), log('close', T('12:00'), { raceIds: [a] })];
  const rec = (x: Domain) => officeState(officePlan(x), l, Date.parse(T('12:01'))).races.find(s => s.race.id === a)!;
  const said = (x: Domain) => Object.fromEntries(raceOf(x, 'a').results.map(r => [r.boatId, r.position ?? r.status]));
  const points = (x: Domain) => Object.fromEntries(regattaResults(x)[0].tables[0].rows.map(r => [r.boatId, r.netPoints]));

  it('drops a boat over early from the order, times the rest and scores the missing DNF', () => {
    d = importRecord(d, rec(d));
    expect(said(d)).toEqual({ a1: 'OCS', a2: 'DNF', a3: 1 });
    expect(raceOf(d, 'a').results.find(r => r.boatId === 'a3')!.elapsedSeconds).toBe(46 * 60);
    expect(raceOf(d, 'a')).toMatchObject({ status: 'finished', publicationStatus: 'provisional' });
    expect(raceOf(d, 'a').committee!.finishes.map(f => f.boatId)).toEqual(['a1', 'a3']);
    expect(recordDiff(d, raceOf(d, 'a'), rec(d))).toEqual([]);
  });
  it('points out a correction made in the app instead of overwriting it', () => {
    const fixed = { ...d, races: d.races!.map(r => (r.id === a ? { ...r, results: r.results.map(x => (x.boatId === 'a2' ? { ...x, status: 'FINISHED' as const, position: 2 } : x)) } : r)) };
    expect(recordDiff(fixed, raceOf(fixed, 'a'), rec(fixed)).map(x => x.boatId)).toEqual(['a2']);
  });
  it('carries a protest decision into the table and takes it back', () => {
    const before = points(d);
    const filed = addProtest(d, { id: 'p1', at: T('12:10'), kind: 'protest', raceId: a, boatId: 'a2', againstId: 'a3', rule: '10', text: 'secret story', contact: '600', source: 'site', late: false, status: 'new', hearingAt: null, room: '', outcome: null, decision: '' });
    expect(addProtest(filed, opsOf(filed).protests[0])).toBe(filed);
    const decided = decideProtest(filed, 'p1', { outcome: 'penalised', boatId: 'a3', code: 'DSQ', points: null, decision: 'Rule 10' });
    expect(points(decided)).toMatchObject({ a3: 4 });
    // A second decision starts from the original result, not from the first penalty.
    const again = decideProtest(decided, 'p1', { outcome: 'dismissed', boatId: null, code: 'DSQ', points: null, decision: '' });
    expect(points(again)).toEqual(before);
    expect(points(undoDecision(decided, 'p1'))).toEqual(before);
    const page = JSON.stringify(buildSnapshot({ tournament: decided.tournament, participants: [], matches: [], regatta: { ...decided, regatta: { ...decided.regatta!, codes: { a1: 'SECRET' } } }, slug: 'cup', visibility: 'public', revision: 1 }));
    for (const hidden of ['secret story', 'SECRET', '"600"']) expect(page).not.toContain(hidden);
  });
  it('enters a closed finish by itself, waiting for approval, and follows the panel until then', () => {
    const base = planDays(event());
    const id = raceOf(base, 'a').id;
    const fin = (b: string, hm: string) => log('finish', T(hm), { raceIds: [id], boatId: b });
    const [one, two] = [fin('a1', '11:50'), fin('a2', '11:51')];
    const run = [log('start', T('11:05'), { raceIds: [id] }), log('code', T('11:06'), { raceIds: [id], boatId: 'a3', code: 'OCS' }), one, two];
    const shut = log('close', T('11:55'), { raceIds: [id] });
    const take = (x: Domain, ...l: Entry[]) => takeFinishes(x, officeState(officePlan(x), l, Date.parse(T('12:30'))));
    const got = (x: Domain) => raceOf(x, 'a').results.map(r => r.position ?? r.status);
    expect(take(base, ...run)).toBe(base); // still racing
    const in1 = take(base, ...run, shut);
    expect(got(in1)).toEqual([1, 2, 'OCS']);
    expect(raceOf(in1, 'a').committee!.state).toBe('waiting');
    expect(take(in1, ...run, shut)).toBe(in1);
    // Two boats exchanged in the panel afterwards: the result follows.
    const swap = [log('edit', T('11:56'), { target: one.id, boatId: 'a2' }), log('edit', T('11:56', 1), { target: two.id, boatId: 'a1' })];
    const in2 = take(in1, ...run, shut, ...swap);
    expect(got(in2)).toEqual([2, 1, 'OCS']);
    // The public sees no result, and no false start, before the approval.
    const page = (x: Domain) => buildSnapshot({ tournament: x.tournament, participants: [], matches: [], regatta: x, slug: 'cup', visibility: 'public', revision: 1 }).regatta!;
    expect([page(in2).results.length, JSON.stringify(page(in2)).includes('OCS')]).toEqual([0, false]);
    expect(regattaResults(approvedOnly(in2))[0].tables[0].columns).toEqual([]);
    // Place column: the place or the code. Points for everybody: OCS in a class of 3 scores 4.
    const ok = approveFinish(in2, id);
    expect(page(ok).results[0].rows.map(r => [r[0], r.at(-1)])).toEqual([['1', '1'], ['2', '2'], ['OCS', '4']]);
    // Approved or cleared, the app has the last word.
    expect(take(ok, ...run, shut)).toBe(ok);
    const cleared = { ...in2, races: in2.races!.map(r => (r.id === id ? { ...blankRace(r), committee: { ...r.committee!, state: 'cleared' as const } } : r)) };
    expect(take(cleared, ...run, shut)).toBe(cleared);
    // Opened again in the panel: the result is taken back. An empty log takes nothing back.
    expect(raceOf(take(in1, ...run, shut, log('reopen', T('11:58'), { raceIds: [id] })), 'a').status).toBe('scheduled');
    expect(take(in1)).toBe(in1);
  });
  it('writes a place, a place with a penalty, or a code', () => {
    const r = (boatId: string, position: number | null, status: 'FINISHED' | 'SCP' | 'OCS') => ({ id: boatId, raceId: 'r', boatId, position, status, points: 0 });
    const list = [r('x', 1, 'FINISHED'), r('y', 2, 'SCP'), r('z', null, 'OCS')];
    expect(list.map(x => placeText(x, racePlaces(list)))).toEqual(['1', '2 SCP', 'OCS']);
  });
  it('moves boats up in the race list when one ahead is disqualified', () => {
    const list = [['x', 1, 'FINISHED'], ['y', null, 'DSQ'], ['z', 3, 'FINISHED'], ['w', 3, 'FINISHED'], ['v', 5, 'FINISHED']] as const;
    const results = list.map(([boatId, position, status]) => ({ id: boatId, raceId: 'r', boatId, position, status, points: 0 }));
    expect([...racePlaces(results)]).toEqual([['x', 1], ['z', 2], ['w', 2], ['v', 4]]);
  });
  it('lists a two-person boat once, with its number, crew and club apart', () => {
    const s = buildSnapshot({ tournament: d.tournament, participants: [], matches: [], regatta: d, slug: 'cup', visibility: 'public', revision: 1 });
    expect(s.regatta!.entries.map(x => [x.group, x.rows.length, x.rows[0]])).toEqual([['ILCA', 3, ['1', 'Helm a1', '']], ['420', 3, ['1', 'Helm b1, Crew b1', '']]]);
  });
});

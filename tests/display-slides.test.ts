// The hall screen must say what the public page says, so it is checked against the same snapshot.
import { describe, expect, it } from 'vitest';
import { blankTournament, type Domain } from '../src/engine/model';
import { DEFAULT_RULES, type Boat } from '../src/engine/types';
import { regattaRules } from '../src/engine/sailing-modes';
import { syncRaces } from '../src/engine/regatta';
import { addNotice, planDays } from '../src/engine/regatta-ops';
import { officeState, publicLog, type Entry } from '../src/engine/committee';
import { clock, displaySlides, finishRows, nextSlide, nextStarts, whenText } from '../src/engine/display-slides';
import { genSingleElim } from '../src/engine/elim';
import { buildSnapshot } from '../src/engine/publish';

const T = (hm: string) => new Date(`2026-06-13T${hm}:00`).toISOString();
const boat = (id: string, classId: string): Boat => ({ id, name: `Helm ${id}`, crew: [], sailNumber: id.toUpperCase(), classId, crewIds: [], active: true });
const snapshot = (d: Domain, fleet: boolean) => buildSnapshot({ ...d, regatta: fleet ? d : undefined, office: d, slug: 's', visibility: 'unlisted', revision: 1 });

/** Two classes; the first race of ILCA is over, b2 did not finish. */
function regatta(): Domain {
  let d = syncRaces({
    tournament: { ...blankTournament(), name: 'Cup', format: 'fleet-racing', dates: { start: '2026-06-13', end: '2026-06-13' }, rules: { ...regattaRules('fleet-racing'), scheduledRaces: 2 } },
    participants: [], groups: [], matches: [], audit: [], races: [], boatClasses: [{ id: 'a', name: 'ILCA' }, { id: 'o', name: 'Open' }],
    boats: [boat('a1', 'a'), boat('a2', 'a'), boat('a3', 'a'), boat('o1', 'o'), boat('o2', 'o')],
  });
  const first = d.races!.find(r => r.classId === 'a' && r.number === 1)!.id;
  d = syncRaces({ ...d, races: d.races!.map(r => (r.id !== first ? r : { ...r, status: 'finished' as const, results: r.results.map(x => ({ ...x, status: x.boatId === 'a2' ? 'DNF' as const : 'FINISHED' as const, position: x.boatId === 'a3' ? 1 : x.boatId === 'a1' ? 2 : null })) })) });
  return addNotice(planDays(d), { id: 'n1', at: T('09:00'), kind: 'weather', title: 'Wind', text: '15 knots' });
}

describe('the hall screen of a regatta', () => {
  const d = regatta(), snap = snapshot(d, true), plan = snap.regatta!.plan;
  const open = d.races!.find(r => r.classId === 'o' && r.number === 1)!.id;
  const log: Entry[] = [
    { id: '1', at: T('11:00'), by: 'Ola', type: 'start', raceIds: [open] },
    { id: '2', at: T('11:40'), by: 'Ola', type: 'finish', raceIds: [open], boatId: 'o2' },
    { id: '3', at: T('11:41'), by: 'Ola', type: 'note', text: 'secret' },
    { id: '4', at: T('11:42'), by: 'Ola', type: 'notice', title: 'Lunch', text: 'At the club' },
  ];
  const state = officeState(plan, publicLog(log), Date.parse(T('11:45')));
  const slides = displaySlides(snap, state);
  const slide = (key: string) => slides.find(x => x.key === key)!;

  it('carries every table of the public page, class by class', () => {
    expect(slide('standings:ILCA').sections[0]!.table).toEqual(snap.regatta!.standings.find(x => x.group === 'ILCA'));
    expect(slide('last:ILCA').sections.map(x => x.table)).toEqual(snap.regatta!.results);
    expect(slide('last:ILCA').sections[0]!.table!.rows.map(r => r[1])).toEqual(['A3', 'A1', 'A2']);
    expect(slides.filter(x => x.key.startsWith('entries:')).flatMap(x => x.sections.map(s => s.table))).toEqual(snap.regatta!.entries);
    // Every race of the plan is on the timetable.
    expect(slide('schedule').sections.flatMap(x => x.table!.rows.map(r => r[1])).filter(Boolean).sort()).toEqual(plan.races.map(r => r.name).sort());
  });
  it('shows notices from the app and the panel, newest first, and no private note', () => {
    expect(slide('board').sections.map(x => x.text).slice(0, 2)).toEqual(['At the club', '15 knots']);
    expect(JSON.stringify(slides)).not.toContain('secret');
  });
  it('lists boats as they finish and what starts next', () => {
    const race = state.races.find(x => x.race.id === open)!;
    expect(race.stage).toBe('running');
    expect(finishRows(plan, race)).toEqual([['1', 'O2', 'Helm o2', clock(T('11:40'), true)]]);
    expect(finishRows(plan, { ...race, codes: { o1: 'DNS' } }).at(-1)).toEqual(['', 'O1', 'Helm o1', 'DNS']);
    const next = nextStarts(state, Date.parse(T('11:45')), '2026-06-13');
    expect(next.every(x => x.stage === 'planned')).toBe(true);
    const timed = { ...next[0]!, start: T('13:00') };
    expect(whenText(plan, timed)).toBe(clock(Date.parse(T('13:00')) - plan.signals[0] * 60_000));
  });
  it('puts the finish that is not approved yet under Results, and says so', () => {
    const [first] = slide('last:Open').sections;
    expect(first!.table!.rows.map(r => r[1])).toEqual(['O2']);
    expect(first!.title).toContain('Unofficial results');
    // Once the organizer has approved the race, only the official table is left.
    const over = officeState({ ...plan, races: plan.races.map(r => (r.id === open ? { ...r, done: true } : r)) }, log, Date.parse(T('11:45')));
    expect(displaySlides(snap, over).some(x => x.key === 'last:Open')).toBe(false);
  });
  it('turns through everything except what is opened by hand', () => {
    const seen: string[] = [];
    for (let k = slides[0]!.key; !seen.includes(k); k = nextSlide(slides, k)) seen.push(k);
    expect(seen).toEqual(slides.filter(x => !x.manual).map(x => x.key));
    expect(nextSlide([], '')).toBe('');
  });
});

describe('the hall screen of a tournament of matches', () => {
  it('has the bracket, the results and the participants, and no regatta pages', () => {
    const participants = ['A', 'B', 'C', 'D'].map((name, i) => ({ id: name, name, seed: i + 1, active: true, tags: [] })) as unknown as Domain['participants'];
    const { matches } = genSingleElim(participants, { ...DEFAULT_RULES });
    matches[0] = { ...matches[0]!, result: { ...matches[0]!.result, status: 'played', homeScore: 3, awayScore: 1 } };
    const d: Domain = { tournament: { ...blankTournament(), name: 'Cup', format: 'single-elimination' }, participants, matches, groups: [], audit: [] };
    const slides = displaySlides(snapshot(d, false), null);
    expect(slides.map(x => x.key)).toEqual(['bracket:0', 'results', 'participants']);
    expect(slides[1]!.sections[0]!.table!.rows).toHaveLength(1);
    expect(slides[1]!.sections[0]!.table!.rows[0]![2]).toBe('3:1');
  });
});

// Results worked out by hand first: corrected time, categories, clubs, a series, imports,
// the three offices of the panel and regattas of duels.
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { blankTournament, type Domain } from '../src/engine/model';
import { DEFAULT_RULES, type Boat, type Participant, type ProjectFile, type TimeSystem } from '../src/engine/types';
import { regattaRules } from '../src/engine/sailing-modes';
import { correctedTime, crewAt, regattaResults, syncRaces, untimed } from '../src/engine/regatta';
import { acceptEntry, addProtest, canImport, decideProtest, deskOf, importRecord, isDuelRegatta, officePlan, opsOf, panelDiff, planDays, setStarts, takeDesk, undoDecision, withHistory } from '../src/engine/regatta-ops';
import { categoryTables, clubTable, prizeList, regattaSeries } from '../src/engine/regatta-tables';
import { addRows, entryRows, parseCsv, parseXlsx, readTable } from '../src/engine/table-file';
import { compareFinish, mayWrite, officeState, publicLog, pushBack, roleLog, type Entry } from '../src/engine/committee';
import { genSingleElim } from '../src/engine/elim';
import { buildSnapshot } from '../src/engine/publish';
import { buildReport, type ReportKind } from '../src/engine/output';

const T = (hm: string, s = 0) => new Date(`2026-06-13T${hm}:${String(s).padStart(2, '0')}`).toISOString();
let n = 0;
const log = (type: Entry['type'], at: string, more: Partial<Entry> = {}): Entry => ({ id: `e${String(++n).padStart(4, '0')}`, by: 'Ola', type, at, ...more });
const boat = (id: string, more: Partial<Boat> = {}): Boat => ({ id, name: `Helm ${id}`, crew: [], sailNumber: id.toUpperCase(), classId: 'a', crewIds: [], active: true, ...more });

/** One class; `orders` are the finishing orders of its races. */
function sailed(boats: Boat[], orders: string[][], more: Partial<Domain> = {}): Domain {
  const d = syncRaces({
    tournament: { ...blankTournament(), name: 'Cup', format: 'fleet-racing', dates: { start: '2026-06-13', end: '2026-06-13' }, rules: { ...regattaRules('fleet-racing'), scheduledRaces: orders.length, discardProfile: undefined } },
    participants: [], groups: [], matches: [], audit: [], races: [], boatClasses: [{ id: 'a', name: 'ILCA' }], boats, ...more,
  });
  return syncRaces({ ...d, races: d.races!.map(r => ({ ...r, status: 'finished' as const, results: r.results.map(x => {
    const i = orders[r.number - 1]!.indexOf(x.boatId);
    return i < 0 ? { ...x, status: 'DNF' as const, position: null } : { ...x, status: 'FINISHED' as const, position: i + 1 };
  }) })) });
}

describe('corrected time', () => {
  it('follows the three systems', () => {
    expect(correctedTime('tot', 3600, 0.95)).toBe(3420);
    expect(correctedTime('portsmouth', 3600, 1100)).toBe(3273); // 3600 x 1000 / 1100
    expect(correctedTime('tod', 3600, 120, 5)).toBe(3000); // 120 s for each of 5 miles
    expect(correctedTime('tod', 3600, 120, null)).toBeNull();
    expect(correctedTime('tot', 3600, null)).toBeNull();
  });
  const handicap = (system: TimeSystem, ratings: (number | null)[], miles = 5) => {
    const d = planDays(sailed(['x', 'y', 'z'].map((id, i) => boat(id, { rating: ratings[i] })), [[]], { boatClasses: [{ id: 'a', name: 'Open', handicap: system }] }));
    const race = { ...d.races![0]!, status: 'scheduled' as const, distanceNm: miles };
    const open = { ...d, races: [race] };
    // y crosses first after 3500 s, then x after 3600 s, then z after 3700 s.
    const l = [log('start', T('11:00'), { raceIds: [race.id] }), log('finish', new Date(Date.parse(T('11:00')) + 3500e3).toISOString(), { raceIds: [race.id], boatId: 'y' }),
      log('finish', new Date(Date.parse(T('11:00')) + 3600e3).toISOString(), { raceIds: [race.id], boatId: 'x' }), log('finish', new Date(Date.parse(T('11:00')) + 3700e3).toISOString(), { raceIds: [race.id], boatId: 'z' })];
    return importRecord(open, officeState(officePlan(open), l, Date.parse(T('13:00'))).races[0]!);
  };
  const places = (d: Domain) => Object.fromEntries(d.races![0]!.results.map(r => [r.boatId, [r.position, r.correctedSeconds]]));
  it('puts the boats in order of it when a panel record comes in', () => {
    expect(places(handicap('tot', [0.95, 1, 0.9]))).toEqual({ x: [2, 3420], y: [3, 3500], z: [1, 3330] });
    expect(places(handicap('portsmouth', [1100, 1000, 1000]))).toEqual({ x: [1, 3273], y: [2, 3500], z: [3, 3700] });
    expect(places(handicap('tod', [120, 80, 100]))).toEqual({ x: [1, 3000], y: [2, 3100], z: [3, 3200] });
  });
  it('gives a tie the average of the places it takes', () => {
    const d = handicap('tot', [0.9, 0.9257142857, 1]); // 3240 and 3240
    expect(places(d)).toEqual({ x: [1, 3240], y: [1, 3240], z: [3, 3700] });
    expect(Object.fromEntries(regattaResults(d)[0]!.tables[0]!.rows.map(r => [r.boatId, r.netPoints]))).toEqual({ x: 1.5, y: 1.5, z: 3 });
  });
  it('keeps the order on the water and says what is missing until every boat has a rating', () => {
    const d = handicap('tot', [0.95, null, 0.9]);
    expect(d.races![0]!.results.map(r => [r.boatId, r.position])).toEqual([['x', 2], ['y', 1], ['z', 3]]);
    expect(untimed(d, d.races![0]!)).toEqual(['y']);
    const rated = syncRaces({ ...d, boats: d.boats!.map(b => (b.id === 'y' ? { ...b, rating: 1 } : b)) });
    expect(untimed(rated, rated.races![0]!)).toEqual([]);
    expect(places(rated)).toMatchObject({ z: [1, 3330], x: [2, 3420], y: [3, 3500] });
    const fix = withHistory(d, rated, { author: 'Jan', why: 'Rating', source: 'race-committee' }).races![0]!.corrections!.at(-1)!;
    expect([fix.author, JSON.parse(fix.previousValue!), JSON.parse(fix.newValue!)]).toEqual(['Jan', { y: '1', z: '3' }, { y: '3', z: '1' }]);
  });
});

describe('classifications', () => {
  const boats = [boat('p', { club: 'AZS', categories: ['U17'] }), boat('q', { club: 'YKP' }), boat('r', { club: 'azs' }), boat('s', { club: 'YKP', categories: ['U17'] }), boat('v', { categories: ['U17'] })];
  // Points: p 1+2=3, q 2+1=3 (q won the last race), r 3+3, s 4+5=9, v 5+4=9 (v better last).
  const base = sailed(boats, [['p', 'q', 'r', 's', 'v'], ['q', 'p', 'r', 'v', 's']]);
  const d = { ...base, regatta: { ...opsOf(base), categories: ['U17', 'Masters'], clubTop: 2, prizes: 2 } };
  it('ranks a category by the points of the whole class', () => {
    expect(categoryTables(d).map(t => [t.category, t.rows.map(x => [x.boat.id, x.place, x.net])])).toEqual([['U17', [['p', 1, 3], ['v', 2, 9], ['s', 3, 9]]]]);
  });
  it('adds up the best boats of each club, whatever the spelling of its name', () => {
    // In a class of 5: q 5, p 4, r 3, v 2, s 1.
    expect(clubTable(d).map(c => [c.place, c.club, c.counted, c.points])).toEqual([[1, 'AZS', [4, 3], 7], [2, 'YKP', [5, 1], 6]]);
    expect(clubTable({ ...d, regatta: { ...d.regatta, clubTop: 1 } }).map(c => [c.club, c.points])).toEqual([['YKP', 5], ['AZS', 4]]);
  });
  it('calls up the winners and puts them on the documents', () => {
    expect(prizeList(d).map(g => g.rows.map(x => `${x.place} ${x.name}`))).toEqual([['1 Helm q', '2 Helm p'], ['1 Helm p', '2 Helm v'], ['1 AZS', '2 YKP']]);
    const doc = (kind: ReportKind) => buildReport({ regatta: d, tournament: d.tournament, participants: [], groups: [], matches: [] }, kind);
    expect(doc('prizes').sections).toHaveLength(3);
    expect(doc('diplomas').sections.map(s => s.diploma!.name)).toEqual(['Helm q', 'Helm p', 'Helm p', 'Helm v', 'AZS', 'YKP']);
    expect(doc('standings').sections.map(s => s.rows.length)).toEqual([5, 3, 2]);
  });
  it('counts the best regattas of a season', () => {
    const file = (id: string, start: string, order: string[]) => {
      const x = sailed(boats, [order]);
      return { ...x, version: 1, app: 'tournament-organizer', settings: {}, regatta: { ...opsOf(x), clubTop: 1 }, tournament: { ...x.tournament, id, dates: { start, end: start }, season: { id: 'S', name: 'S', best: 2 } } } as unknown as ProjectFile;
    };
    const files = [file('1', '2026-05-01', ['p', 'q', 'r', 's', 'v']), file('2', '2026-06-01', ['q', 'p', 'r', 's', 'v']), file('3', '2026-07-01', ['r', 'q', 'v', 's', 'p'])];
    const rows = (best: number) => regattaSeries(files, 'S', best).classes[0]!.rows.map(r => [r.place, r.name, r.points, r.events]);
    // All three: q 4+5+4=13, r 3+3+5=11, p 5+4+1=10. Best two: q 9, p 9 (equal, same best scores but q has 5,4 and p 5,4), r 8.
    expect(rows(0).slice(0, 3)).toEqual([[1, 'Helm q', 13, 3], [2, 'Helm r', 11, 3], [3, 'Helm p', 10, 3]]);
    expect(rows(2).slice(0, 3).map(r => [r[0], r[2]])).toEqual([[1, 9], [1, 9], [3, 8]]);
    // Each club's best boat: AZS 5+4+5, YKP 4+5+4.
    expect(regattaSeries(files, 'S').clubs.map(c => [c.name.toUpperCase(), c.points])).toEqual([['AZS', 14], ['YKP', 13]]);
  });
  it('keeps the old crew on the races it sailed', () => {
    const b = boat('p', { name: 'New', pastCrews: [{ until: 4, name: 'Second', crew: [] }, { until: 2, name: 'First', crew: [] }] });
    expect([1, 2, 3, 4, 5].map(number => crewAt(b, { number, medalRace: false }).name)).toEqual(['First', 'First', 'Second', 'Second', 'New']);
  });
});

describe('entries from a spreadsheet', () => {
  const zip = (files: Record<string, string>) => {
    const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const raw = Buffer.from(text), data = deflateRawSync(raw), head = Buffer.alloc(30), entry = Buffer.alloc(46);
      head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(name.length, 26);
      entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
      parts.push(head, Buffer.from(name), data); dir.push(entry, Buffer.from(name)); at += 30 + name.length + data.length;
    }
    const end = Buffer.alloc(22), d = Buffer.concat(dir); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(at, 16);
    return new Uint8Array(Buffer.concat([...parts, d, end]));
  };
  it('reads quotes, separators and an old Windows file', async () => {
    expect(parseCsv('\uFEFFKlasa;Uwagi\r\n420;"a;b ""c""\nd"\r\n\r\n')).toEqual([['Klasa', 'Uwagi'], ['420', 'a;b "c"\nd']]);
    const cp1250 = new Uint8Array([...'Sternik;Klub\n'].map(c => c.charCodeAt(0)).concat([0xa3, 0x75, 0x6b, 0x61, 0x73, 0x7a, 0x3b, 0x41])); // Łukasz;A
    expect(await readTable(new Blob([cp1250]))).toEqual([['Sternik', 'Klub'], ['Łukasz', 'A']]);
  });
  it('reads an Excel sheet with gaps, shared and inline text', async () => {
    const x = zip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="Zg" sheetId="1" r:id="rId7"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId7" Target="worksheets/sheet4.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Nr żagla</t></si><si><r><t>Ster</t></r><r><t>nik</t></r></si><si><t>Jan &amp; Ola</t></si></sst>',
      'xl/worksheets/sheet4.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>123</v></c><c r="B2"/><c r="C2" t="s"><v>2</v></c></row><row r="3"><c r="C3" t="inlineStr"><is><t>Ewa</t></is></c></row></sheetData></worksheet>',
    });
    expect(await parseXlsx(x.buffer as ArrayBuffer)).toEqual([['Nr żagla', '', 'Sternik'], ['123', '', 'Jan & Ola'], ['', '', 'Ewa']]);
  });
  it('makes boats, missing classes and categories, and skips a boat entered twice', () => {
    const rows = entryRows(parseCsv('Klasa,Nr żagla,Imię,Nazwisko,Załoga,Klub,Kategoria,Przelicznik,E-mail\nILCA,P,Jan,Nowy,,AZS,,,\n420,POL 5,Ewa,Mała,"Ala Duża",YKP,U17,"1,05",e@x.pl\n420,pol5,Iga,Inna,,,,,'))!;
    const { domain, added, skipped, classes } = addRows(sailed([boat('p')], [[]]), rows, 'a');
    expect([added, classes, skipped.length]).toEqual([1, ['420'], 2]);
    const b = domain.boats!.find(x => x.sailNumber === 'POL 5')!;
    expect(b).toMatchObject({ name: 'Ewa Mała', crew: [{ name: 'Ala Duża' }], club: 'YKP', rating: 1.05, contact: 'e@x.pl', categories: ['U17'] });
    expect(domain.boatClasses!.find(c => c.id === b.classId)).toMatchObject({ name: '420', crewSize: 2 });
    expect(domain.regatta!.categories).toContain('U17');
    expect(entryRows([['Foo', 'Bar'], ['1', '2']])).toBeNull();
  });
});

describe('the committee and its offices', () => {
  const start = sailed(['p', 'q', 'r', 's'].map(id => boat(id)), [[], []]);
  const d = planDays({ ...start, regatta: { ...opsOf(start), windowMin: 15 }, races: start.races!.map(r => ({ ...r, status: 'scheduled' as const })) });
  const [one, two] = d.races!.map(r => r.id) as [string, string];
  const see = (l: Entry[], at: string) => officeState(officePlan(d), l, Date.parse(at));
  const go = log('start', T('11:05'), { raceIds: [one] });
  const fin = (b: string, hm: string, type: Entry['type'] = 'finish') => log(type, T(hm), { raceIds: [one], boatId: b });

  it('scores DNF a boat that is out, or comes in, after the finishing window', () => {
    // The first boat over is disqualified for the start, so the window opens with q at 12:00.
    const l = [go, fin('p', '11:50'), log('code', T('11:06'), { raceIds: [one], boatId: 'p', code: 'UFD' }), fin('q', '12:00'), fin('r', '12:16')];
    expect(see(l, T('12:14')).races[0]).toMatchObject({ windowEnd: T('12:15'), missed: [] });
    const s = see(l, T('12:20')).races[0]!;
    expect(s.missed).toEqual(['s']);
    expect(Object.fromEntries(importRecord(d, s).races![0]!.results.map(r => [r.boatId, r.position ?? r.status]))).toEqual({ p: 'UFD', q: 1, r: 'DNF', s: 'DNF' });
  });
  it('keeps every boat of a started race afloat until someone sees it back', () => {
    const dnc = log('code', T('11:06'), { raceIds: [one], boatId: 's', code: 'DNC' });
    const back = log('water', T('12:30'), { boatId: 'q', code: 'in' });
    expect(see([], T('10:00')).water).toEqual({});
    expect(see([go, fin('p', '11:50'), dnc, back], T('13:00')).water).toEqual({ p: 'finished', q: 'in', r: 'out', s: 'none' });
    // The office saw s leave, so a missed start does not bring it ashore.
    expect(see([log('water', T('10:00'), { boatId: 's', code: 'out' }), go, dnc], T('13:00')).water.s).toBe('out');
  });
  it('compares two records of a finish without calling one missed boat a list of errors', () => {
    const main = [go, fin('p', '11:50'), fin('q', '11:51'), fin('r', '11:52'), fin('s', '11:53')];
    const other = (...order: string[]) => compareFinish(see([...main, ...order.map((b, i) => fin(b, `11:5${i}`, 'control'))], T('12:00')).races[0]!);
    expect(other('p', 'q', 'r', 's')).toEqual([]);
    expect(other('p', 'r', 's')).toEqual([{ boatId: 'q', main: 2, control: null }]);
    expect(other('p', 'r', 'q', 's')).toEqual([{ boatId: 'q', main: 2, control: 3 }, { boatId: 'r', main: 3, control: 2 }]);
  });
  it('moves the later starts of the day by the delay, and nothing when on time', () => {
    const timed = setStarts(d, { [two]: T('12:05') });
    const planned = Object.fromEntries(timed.races!.map(r => [r.id, r.scheduledStart!]));
    const later = (min: number) => pushBack(officeState(officePlan(timed), [], Date.parse(T('09:00'))), [one], new Date(Date.parse(planned[one]!) + min * 60_000).toISOString(), officePlan(d).zone);
    expect(later(25)).toEqual({ [two]: new Date(Date.parse(planned[two]!) + 25 * 60_000).toISOString() });
    expect([later(0), later(-5)]).toEqual([{}, {}]);
  });
  it('gives each office its own entries, and the public none of them', () => {
    expect([mayWrite('race', 'finish'), mayWrite('race', 'hearing'), mayWrite('jury', 'hearing'), mayWrite('jury', 'finish'), mayWrite('desk', 'check'), mayWrite('desk', 'void')]).toEqual([true, false, true, false, true, false]);
    const l = [go, log('check', T('09:00'), { boatId: 'p', code: 'fee', text: 'on' }), log('hearing', T('13:00'), { target: 'p1', code: 'note', text: 'x' }), fin('p', '11:50', 'control')];
    expect(publicLog(l).map(e => e.type)).toEqual(['start']);
    expect((['race', 'jury', 'desk'] as const).map(r => roleLog(r, l).map(e => e.type))).toEqual([['start', 'control'], ['start', 'hearing'], ['start', 'check']]);
  });
  it('takes hearings and check-ins over once, so a later change in the app stays', () => {
    const withCase = addProtest({ ...d, regatta: { ...opsOf(d), checks: ['fee'] } }, { id: 'p1', at: T('12:30'), kind: 'protest', raceId: one, boatId: 'p', againstId: 'q', rule: '10', text: 'x', contact: '', source: 'site', late: false, status: 'new', hearingAt: null, room: '', outcome: null, decision: '' });
    const l = [log('check', T('09:00'), { boatId: 'p', code: 'fee', text: 'on' }), log('hearing', T('12:40'), { target: 'p1', code: 'time', startAt: T('15:00') }), log('hearing', T('12:41'), { target: 'p1', code: 'room', text: 'Bosmanat' })];
    const got = takeDesk(withCase, l);
    expect(opsOf(got).protests[0]).toMatchObject({ status: 'scheduled', hearingAt: T('15:00'), room: 'Bosmanat' });
    expect(deskOf(got).checks.p).toEqual(['fee']);
    const unticked = { ...got, boats: got.boats!.map(b => ({ ...b, checks: {} })) };
    expect(takeDesk(unticked, l)).toBe(unticked);
    const page = JSON.stringify(buildReport({ regatta: got, tournament: got.tournament, participants: [], groups: [], matches: [] }, 'hearings').sections);
    expect(page).toContain('Bosmanat'); expect(page).toContain('15:00');
  });
  it('takes a notice from the panel over once, and not one taken back there', () => {
    const post = log('notice', T('09:00'), { code: 'weather', title: 'Wind 5', text: 'Reef' }), oops = log('notice', T('09:01'), { title: 'Oops' });
    const l = [post, oops, log('void', T('09:02'), { target: oops.id })];
    const got = takeDesk(d, l);
    expect(opsOf(got).notices).toEqual([{ id: post.id, no: 1, at: T('09:00'), title: 'Wind 5', text: 'Reef', kind: 'weather' }]);
    expect(officePlan(got).taken).toEqual([post.id]);
    const removed = { ...got, regatta: { ...got.regatta!, notices: [] } };
    expect(takeDesk(removed, l)).toBe(removed);
  });
  it('lets an online entry in once and publishes nothing private', () => {
    const e = { id: 'reg_1', at: T('08:00'), classId: 'a', sailNumber: 'POL 77', club: 'AZS', sailors: [{ name: 'Ewa', role: 'crew' as const }], categories: ['U17'], contact: 'ewa@example.org', note: 'late arrival', status: 'new' as const };
    const open = { ...d, regatta: { ...opsOf(d), categories: ['U17'], entryOpen: true, entryUntil: '2099-01-01', entries: [e, { ...e, id: 'reg_2', sailNumber: 'pol77' }] } };
    const got = acceptEntry(open, 'reg_1')!;
    expect(got.boats!.at(-1)).toMatchObject({ name: 'Ewa', sailNumber: 'POL 77', contact: 'ewa@example.org' });
    expect(got.races![0]!.results).toHaveLength(5);
    expect(acceptEntry(got, 'reg_2')).toBeNull();
    const page = JSON.stringify(buildSnapshot({ tournament: got.tournament, participants: [], matches: [], regatta: got, slug: 'cup', visibility: 'public', revision: 1 }));
    expect(page).toContain('POL 77'); expect(page).toContain('"entryForm":{');
    for (const hidden of ['example.org', 'late arrival', 'reg_2']) expect(page).not.toContain(hidden);
  });
});

describe('a regatta of duels', () => {
  const people = ['Ala', 'Bea', 'Cyd', 'Dag'].map((name, i): Participant => ({ id: name, name, kind: 'player', tags: [], seed: i + 1, active: true, withdrawnRound: null, avatar: null }));
  const d: Domain = {
    tournament: { ...blankTournament(), name: 'Duel', sport: 'Sailing', discipline: 'sailing', format: 'single-elimination', rules: { ...DEFAULT_RULES } } as Domain['tournament'],
    participants: people, groups: [], audit: [], matches: genSingleElim(people, DEFAULT_RULES).matches,
  };
  const m = d.matches.find(x => x.homeId && x.awayId)!;
  const [home, away] = [m.homeId!, m.awayId!];
  const rec = (x: Domain, ...l: Entry[]) => officeState(officePlan(x), l, Date.parse(T('13:00'))).races.find(s => s.race.id === m.id)!;
  const inFinal = (x: Domain) => x.matches.filter(q => q.id !== m.id && q.round > m.round).flatMap(q => [q.homeId, q.awayId]).filter(Boolean);
  const start = log('start', T('11:00'), { raceIds: [m.id] });
  const finish = (b: string, hm: string) => log('finish', T(hm), { raceIds: [m.id], boatId: b });

  it('takes the winner from the panel, and a penalty hands the race to the other side', () => {
    expect(isDuelRegatta(d)).toBe(true);
    expect(officePlan(d).races).toHaveLength(2);
    const s = rec(d, start, finish(away, '11:20'), finish(home, '11:21'));
    const played = importRecord(d, s);
    expect(played.matches.find(x => x.id === m.id)!.result.winnerId).toBe(away);
    expect(inFinal(played)).toEqual([away]);
    expect(panelDiff(played, s)).toEqual([]);
    const filed = addProtest(played, { id: 'p1', at: T('12:00'), kind: 'protest', raceId: m.id, boatId: home, againstId: away, rule: '10', text: 'secret', contact: '600', source: 'site', late: false, status: 'new', hearingAt: null, room: '', outcome: null, decision: '' });
    const decided = decideProtest(filed, 'p1', { outcome: 'penalised', boatId: away, code: 'DSQ', points: null, decision: 'Rule 10' });
    expect(inFinal(decided)).toEqual([home]);
    expect(inFinal(undoDecision(decided, 'p1'))).toEqual([away]);
    const page = JSON.stringify(buildSnapshot({ tournament: filed.tournament, participants: people, matches: filed.matches, office: filed, slug: 'cup', visibility: 'public', revision: 1 } as never));
    expect(page).toContain('"office":{'); expect(page).not.toContain('secret');
  });
  it('gives the race to the only boat left when the other one retires', () => {
    expect(canImport(rec(d, start))).toBe(false);
    const s = rec(d, start, log('code', T('11:10'), { raceIds: [m.id], boatId: home, code: 'RET' }));
    expect(importRecord(d, s).matches.find(x => x.id === m.id)!.result.winnerId).toBe(away);
  });
});

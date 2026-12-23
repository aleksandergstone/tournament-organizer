// Running the regatta around the races: the timetable, what the judges' panel gets,
// bringing its record of the finish back, and protests. Pure, like the rest of the engine.
import type { Domain } from './model';
import type { Boat, BoatEntry, CheckKey, CorrectionEntry, Id, Protest, Race, RaceResult, RaceResultStatus, RegattaDay, RegattaOps } from './types';
import { CHECK_KEYS, nowIso, uid } from './types';
import { boatLabel, crewNames, raceName, rankByTime, syncRaces } from './regatta';
import type { Desk, Entry, OfficePlan, OfficeRace, OfficeState, RaceState } from './committee';
import { describeFormat, hasBracket } from './generate';
import { disciplineOf } from './discipline';
import { isFleetRegatta } from './sailing-modes';
import { recordResult } from './result';
import { recomputeBracket } from './recompute';
import { t } from '../i18n';

const MIN = 60_000;
export const CLASS_COLORS = ['#1f5eff', '#d4380d', '#0f8a4b', '#8e44ad', '#c58a00', '#0891b2', '#c2185b', '#5d4037'];
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = (date: string, time: string) => new Date(`${date}T${time}`).getTime();
const two = (n: number) => String(n).padStart(2, '0');
/** The local calendar day of a moment, YYYY-MM-DD, and its local hour. */
export const dayKey = (iso: string) => { const x = new Date(iso); return `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())}`; };
export const hourOf = (iso: string) => { const x = new Date(iso); return `${two(x.getHours())}:${two(x.getMinutes())}`; };

/** The event's days as entered, or one for today when no dates were given. */
function eventDates(d: Domain): string[] {
  const { start, end } = d.tournament.dates;
  if (!start) return [dayKey(nowIso())];
  const out: string[] = [];
  const x = new Date(`${start}T12:00`), last = new Date(`${end || start}T12:00`);
  for (; x <= last && out.length < 31; x.setDate(x.getDate() + 1)) out.push(dayKey(x.toISOString()));
  return out.length ? out : [start];
}

export function opsOf(d: Domain): RegattaOps {
  const base: RegattaOps = {
    days: [], signals: [5, 4, 1], gapMin: 5, turnMin: 60, limitMin: 90, windowMin: 20, protestMin: 60,
    startsAt: '', protests: [], notices: [], codes: {},
    categories: [], clubTop: 0, prizes: 3, checks: ['fee', 'licence', 'insurance'], entryOpen: false, entryUntil: '', entries: [], applied: [], ...d.regatta,
  };
  if (base.days.length) return base;
  const dates = eventDates(d);
  const rounds = new Set((d.races ?? []).map(r => (r.medalRace ? 'm' : r.number))).size;
  const days: RegattaDay[] = dates.map(date => ({ date, first: '11:00', last: '16:00', races: Math.max(1, Math.ceil(rounds / dates.length)), protestUntil: '' }));
  return { ...base, days };
}

const live = (r: Race) => r.status !== 'cancelled' && r.status !== 'abandoned';

/** Every race in the order it is sailed: by its time, and without one in the order of the plan. */
export function racesInOrder(d: Domain): Race[] {
  const cls = new Map((d.boatClasses ?? []).map((c, i) => [c.id, i]));
  const round = (r: Race) => (r.medalRace ? Infinity : r.number);
  const time = (r: Race) => (r.scheduledStart ? Date.parse(r.scheduledStart) : Infinity);
  const by = (a: number, b: number) => (a === b ? 0 : a - b);
  return (d.races ?? []).filter(live).sort((a, b) => by(time(a), time(b)) || by(round(a), round(b))
    || (cls.get(a.classId) ?? 0) - (cls.get(b.classId) ?? 0) || (a.flightId ?? '').localeCompare(b.flightId ?? ''));
}

const withStarts = (d: Domain, starts: ReadonlyMap<Id, string | null>): Domain => ({
  ...d, races: d.races?.map(r => (starts.has(r.id) ? { ...r, scheduledStart: starts.get(r.id) } : r)),
  matches: d.matches.map(m => (starts.has(m.id) ? { ...m, scheduledAt: starts.get(m.id) ?? null } : m)),
  regatta: { ...opsOf(d), startsAt: nowIso() },
});
export const setStarts = (d: Domain, starts: Record<Id, string | null>): Domain => withStarts(d, new Map(Object.entries(starts)));

/**
 * Lays the races out over the days: race 1 of every class a few minutes apart, then race 2.
 * Races already sailed keep the time they had. What does not fit stays without a time.
 */
export function planDays(d: Domain): Domain {
  const ops = opsOf(d);
  const open = racesInOrder({ ...d, races: (d.races ?? []).filter(r => r.status !== 'finished').map(r => ({ ...r, scheduledStart: null })) });
  const rounds: Race[][] = [];
  for (const r of open) {
    const last = rounds[rounds.length - 1];
    if (last && last[0].number === r.number && !!last[0].medalRace === !!r.medalRace) last.push(r); else rounds.push([r]);
  }
  const starts = new Map<Id, string | null>(open.map(r => [r.id, null]));
  for (const day of [...ops.days].sort((a, b) => a.date.localeCompare(b.date))) {
    // A day partly sailed has fewer races left, and the next one cannot start before the last.
    const sailed = (d.races ?? []).filter(r => r.status === 'finished' && r.scheduledStart && dayKey(r.scheduledStart) === day.date);
    const done = new Set(sailed.map(r => (r.medalRace ? 'm' : r.number))).size;
    let time = at(day.date, day.first) + ops.signals[0] * MIN;
    if (sailed.length) time = Math.max(time, Math.max(...sailed.map(r => Date.parse(r.scheduledStart!))) + ops.turnMin * MIN);
    for (let k = done; k < day.races && rounds.length; k++) {
      if (day.last && time - ops.signals[0] * MIN > at(day.date, day.last)) break;
      const round = rounds.shift()!;
      round.forEach((r, i) => starts.set(r.id, new Date(time + i * ops.gapMin * MIN).toISOString()));
      // The first class sails again after its turn, but never before the last class has started.
      time += Math.max(ops.turnMin, round.length * ops.gapMin) * MIN;
    }
  }
  return withStarts(d, starts);
}

/** Two races change places: each takes the other's time. */
export function swapStarts(d: Domain, a: Id, b: Id): Domain {
  const of = (id: Id) => d.races!.find(r => r.id === id)?.scheduledStart ?? null;
  return setStarts(d, { [a]: of(b), [b]: of(a) });
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** A protest code for every boat that has none yet. */
export function withCodes(d: Domain): Domain {
  const ops = opsOf(d);
  const missing = officePlan(d).boats.filter(b => !ops.codes[b.id]);
  if (!missing.length) return d;
  const fresh = Object.fromEntries(missing.map(b => [b.id,
    Array.from(crypto.getRandomValues(new Uint8Array(6)), x => ALPHABET[x % ALPHABET.length]).join('')]));
  return { ...d, regatta: { ...ops, codes: { ...ops.codes, ...fresh } } };
}

/** A regatta of duels: two sides in every race, run by the ordinary draw instead of boats and races. */
export const isDuelRegatta = (d: Domain): boolean => !isFleetRegatta(d.tournament.format) && disciplineOf(d.tournament).id === 'sailing';
const DUEL = 'duel';
const PLAYED: ReadonlySet<string> = new Set(['played', 'overtime', 'draw', 'walkover', 'cancelled']);

/** The timetable as the public page and the judges' panel read it. */
export function officePlan(d: Domain): OfficePlan {
  const ops = opsOf(d);
  const hours = (pick: (x: RegattaDay) => string) => Object.fromEntries(ops.days.filter(pick).map(x => [x.date, new Date(at(x.date, pick(x))).toISOString()]));
  const side = new Map(d.participants.map(p => [p.id, p.name]));
  const people = isDuelRegatta(d) ? {
    classes: [{ id: DUEL, name: describeFormat(d.tournament.format), color: CLASS_COLORS[0] }],
    boats: d.participants.filter(p => p.active).map(p => ({ id: p.id, sail: p.name, crew: '', club: '', classId: DUEL })),
    // A pairing nobody has reached yet is not a race anyone could start.
    races: d.matches.filter(m => m.homeId && m.awayId && m.result.status !== 'bye').map((m): OfficeRace => ({
      id: m.id, name: `${side.get(m.homeId!) ?? ''} – ${side.get(m.awayId!) ?? ''} (${m.roundName})`, classId: DUEL, boats: [m.homeId!, m.awayId!],
      start: m.scheduledAt ?? null, done: PLAYED.has(m.result.status), off: false,
    })),
  } : {
    classes: (d.boatClasses ?? []).map((c, i) => ({ id: c.id, name: c.name, color: CLASS_COLORS[i % CLASS_COLORS.length] })),
    boats: (d.boats ?? []).filter(b => b.active).map(b => ({ id: b.id, sail: b.sailNumber || b.name, crew: crewNames(b), club: b.club ?? '', classId: b.classId })),
    races: racesInOrder(d).concat((d.races ?? []).filter(r => !live(r))).map(r => ({
      id: r.id, name: raceName(d, r), classId: r.classId, boats: r.results.map(x => x.boatId),
      start: r.scheduledStart ?? null, done: r.status === 'finished', off: !live(r),
    })),
  };
  return {
    ...people, signals: ops.signals, limitMin: ops.limitMin, windowMin: ops.windowMin, protestMin: ops.protestMin,
    protestUntil: hours(x => x.protestUntil), lastWarning: hours(x => x.last),
    startsAt: ops.startsAt || '1970-01-01T00:00:00.000Z', zone: localZone(),
  };
}
/** The name of a boat, or of a side in a duel. */
export function sideName(d: Domain, id: Id | null | undefined): string {
  if (!id) return '';
  const boat = d.boats?.find(b => b.id === id);
  return boat ? boatLabel(boat) : d.participants.find(p => p.id === id)?.name ?? t('common.unknown');
}

/** Planned starts the committee moved afloat, as far as the app does not have them yet. */
export function movedStarts(d: Domain, state: OfficeState): Record<Id, string | null> {
  const mine = new Map([...(d.races ?? []).map(r => [r.id, r.scheduledStart ?? null] as const), ...d.matches.map(m => [m.id, m.scheduledAt ?? null] as const)]);
  return Object.fromEntries(state.races.filter(s => !s.race.done && !s.race.off && mine.has(s.race.id) && mine.get(s.race.id) !== s.start).map(s => [s.race.id, s.start]));
}

/** The results a committee record stands for. A boat with neither a finish nor a code did not finish,
 *  and neither did one that came in after the finishing window. */
export function recordResults(race: Race, s: RaceState): RaceResult[] {
  const placed = s.finishes.filter(f => f.boatId && !s.codes[f.boatId] && !f.late);
  return race.results.map(r => {
    const code = s.codes[r.boatId] as RaceResultStatus | undefined;
    const i = placed.findIndex(f => f.boatId === r.boatId);
    const base = { ...r, adjustment: null, finishTime: null, elapsedSeconds: null };
    if (code || i < 0) return { ...base, position: null, status: code ?? 'DNF' as const };
    return {
      ...base, position: i + 1, status: 'FINISHED' as const, finishTime: placed[i].at,
      elapsedSeconds: s.startAt ? Math.round((Date.parse(placed[i].at) - Date.parse(s.startAt)) / 1000) : null,
    };
  });
}

/** Boats whose entered result is not what the committee wrote down. Empty for a race not entered yet. */
export function recordDiff(d: Domain, race: Race, s: RaceState): { boatId: Id; mine: RaceResult; panel: RaceResult }[] {
  if (race.status !== 'finished') return [];
  const panel = rankByTime(d, { ...race, actualStart: s.startAt }, recordResults(race, s));
  return race.results.flatMap((r, i) => (r.status !== panel[i].status || (r.position ?? null) !== (panel[i].position ?? null) ? [{ boatId: r.boatId, mine: r, panel: panel[i] }] : []));
}
/** The side that won a duel by the panel's record: the first across the line without a code, or the only one left. */
function duelWinner(s: RaceState): Id | null {
  const left = s.race.boats.filter(b => !s.codes[b]);
  return s.finishes.find(f => f.boatId && left.includes(f.boatId))?.boatId ?? (left.length === 1 ? left[0] : null);
}

/** What importing a panel record would change in a race that already has a result, ready to show. */
export function panelDiff(d: Domain, s: RaceState): { boatId: Id; mine: string; panel: string }[] {
  const race = d.races?.find(r => r.id === s.race.id);
  const said = (r: RaceResult) => (r.status === 'FINISHED' ? String(r.position ?? '–') : r.status);
  if (race) return recordDiff(d, race, s).map(x => ({ boatId: x.boatId, mine: said(x.mine), panel: said(x.panel) }));
  const m = d.matches.find(x => x.id === s.race.id), won = duelWinner(s);
  if (!m || !won || !m.result.winnerId || m.result.winnerId === won) return [];
  return s.race.boats.map(b => ({ boatId: b, mine: b === m.result.winnerId ? '1' : '2', panel: b === won ? '1' : '2' }));
}
export const canImport = (s: RaceState): boolean => (s.race.classId === DUEL ? !!duelWinner(s) : s.finishes.length > 0);

const giveDuel = (d: Domain, id: Id, winner: Id): Domain => {
  const m = d.matches.find(x => x.id === id);
  if (!m) return d;
  const { matches } = recordResult(d.matches, id, { status: 'played', homeScore: m.homeId === winner ? 1 : 0, awayScore: m.awayId === winner ? 1 : 0, winnerId: winner, walkoverWinnerId: null },
    d.tournament.rules, { knockout: hasBracket(d.tournament.format) && !m.groupId });
  return { ...d, matches };
};

export function importRecord(d: Domain, s: RaceState): Domain {
  const won = duelWinner(s);
  if (s.race.classId === DUEL) return won ? giveDuel(d, s.race.id, won) : d;
  const now = nowIso();
  return withHistory(d, syncRaces({
    ...d, races: (d.races ?? []).map(r => (r.id !== s.race.id ? r : {
      ...r, status: 'finished' as const, publicationStatus: 'provisional' as const, publishedAt: now, actualStart: s.startAt, results: recordResults(r, s),
      committee: { importedAt: now, finishes: s.finishes.flatMap(f => (f.boatId ? [{ boatId: f.boatId, at: f.at }] : [])), codes: s.codes },
    })),
  }), { author: t('office.title'), why: t('hist.import'), source: 'race-committee' });
}

// ---- history ------------------------------------------------------------------

const shortResult = (r: RaceResult | undefined) => (!r ? '–' : r.status === 'FINISHED' ? String(r.position ?? '–') : [r.status, r.position, r.adjustment != null ? `(${r.adjustment})` : null].filter(x => x != null).join(' '));
/**
 * Writes down who changed the results of a race that already had them, and why.
 * Every way of changing a result goes through here, a corrected rating included.
 */
export function withHistory(before: Domain, after: Domain, by: { author: string; why: string; source: CorrectionEntry['source']; ref?: string }): Domain {
  const old = new Map((before.races ?? []).map(r => [r.id, r]));
  return {
    ...after, races: after.races?.map(r => {
      const was = old.get(r.id);
      if (was?.status !== 'finished') return r;
      const now = new Map(r.status === 'finished' ? r.results.map(x => [x.boatId, x]) : []);
      const changed = was.results.map(x => [x.boatId, shortResult(x), shortResult(now.get(x.boatId))]).filter(([, a, b]) => a !== b);
      if (!changed.length) return r;
      return {
        ...r, publishedAt: nowIso(), corrections: [...r.corrections ?? [], {
          id: uid('fix'), at: nowIso(), author: by.author, target: 'result' as const, description: by.why, source: by.source, decisionRef: by.ref ?? null,
          previousValue: JSON.stringify(Object.fromEntries(changed.map(([b, x]) => [b, x]))), newValue: JSON.stringify(Object.fromEntries(changed.map(([b, , x]) => [b, x]))),
        }],
      };
    }),
  };
}

// ---- protests ---------------------------------------------------------------

export function patchProtest(d: Domain, id: Id, patch: Partial<Protest>): Domain {
  const ops = opsOf(d);
  return { ...d, regatta: { ...ops, protests: ops.protests.map(p => (p.id === id ? { ...p, ...patch } : p)) } };
}

export function addProtest(d: Domain, p: Omit<Protest, 'no'>): Domain {
  const ops = opsOf(d);
  if (ops.protests.some(x => x.id === p.id)) return d;
  return { ...d, regatta: { ...ops, protests: [...ops.protests, { ...p, no: Math.max(0, ...ops.protests.map(x => x.no)) + 1 }] } };
}

const setResult = (d: Domain, raceId: Id, boatId: Id, patch: Partial<RaceResult>): Domain => ({
  ...d, races: (d.races ?? []).map(r => (r.id !== raceId ? r : { ...r, results: r.results.map(x => (x.boatId === boatId ? { ...x, ...patch } : x)) })),
});

/** Puts the result back to what it was before this protest was decided. */
export function undoDecision(d: Domain, id: Id): Domain {
  const p = opsOf(d).protests.find(x => x.id === id);
  if (!p?.applied) return d;
  const { match, raceId } = p.applied;
  if (match) return patchProtest({ ...d, matches: recomputeBracket(d.matches.map(m => (m.id === raceId ? { ...m, result: match, modifiedAt: nowIso() } : m))) }, id, { applied: null });
  return withHistory(d, syncRaces(patchProtest(setResult(d, raceId, p.applied.boatId, p.applied.before), id, { applied: null })), byJury(p, t('hist.undone', { n: p.no })));
}
const byJury = (p: Protest, why: string) => ({ author: t('hist.jury'), why, source: 'protest-committee' as const, ref: p.id });

export interface Ruling { outcome: Protest['outcome']; decision: string; boatId: Id | null; code: RaceResultStatus; points: number | null }

/** Records the decision and carries it into the race: the table follows by itself. */
export function decideProtest(d: Domain, id: Id, r: Ruling): Domain {
  const clean = undoDecision(d, id);
  const p = opsOf(clean).protests.find(x => x.id === id);
  if (!p) return d;
  const changes = r.outcome === 'penalised' || r.outcome === 'redress';
  const duel = r.outcome === 'penalised' ? clean.matches.find(m => m.id === p.raceId && PLAYED.has(m.result.status) && (m.homeId === r.boatId || m.awayId === r.boatId)) : undefined;
  if (duel) {
    // In a duel a penalised boat loses the race to the other one.
    const other = duel.homeId === r.boatId ? duel.awayId! : duel.homeId!;
    return patchProtest(giveDuel(clean, duel.id, other), id, {
      status: 'decided', outcome: r.outcome, decision: r.decision,
      applied: { raceId: duel.id, boatId: r.boatId!, before: { position: null, status: 'FINISHED' }, match: duel.result },
    });
  }
  const race = changes ? (clean.races ?? []).find(x => x.id === p.raceId && x.status === 'finished') : undefined;
  const before = race?.results.find(x => x.boatId === r.boatId);
  const decided = patchProtest(clean, id, {
    status: 'decided', outcome: r.outcome, decision: r.decision,
    applied: race && before ? { raceId: race.id, boatId: before.boatId, before: { position: before.position ?? null, status: before.status, adjustment: before.adjustment ?? null } } : null,
  });
  if (!race || !before) return decided;
  const keepsPlace = ['SCP', 'RDG', 'DPI'].includes(r.code);
  const done = syncRaces(setResult(decided, race.id, before.boatId, { status: r.code, adjustment: r.points, position: keepsPlace ? before.position ?? null : null }));
  return withHistory(d, done, byJury(p, t('hist.protest', { n: p.no })));
}

// ---- the race office ------------------------------------------------------------

/** What the panel of the protest committee and of the race office needs and the public must not see. */
export function deskOf(d: Domain): Desk {
  const ops = opsOf(d);
  const races = new Map(officePlan(d).races.map(r => [r.id, r.name]));
  return {
    // Withdrawn ones too: the site would otherwise take them for protests the app has not seen yet.
    protests: ops.protests.map(p => ({
      id: p.id, no: p.no, kind: p.kind, race: races.get(p.raceId ?? '') ?? '', by: sideName(d, p.boatId), against: sideName(d, p.againstId), rule: p.rule, text: p.text,
      contact: p.contact, status: p.status, hearingAt: p.hearingAt, room: p.room, witnesses: p.witnesses ?? '', note: p.decision,
    })),
    checkKeys: ops.checks, checks: Object.fromEntries((d.boats ?? []).map(b => [b.id, CHECK_KEYS.filter(k => b.checks?.[k])])), applied: ops.applied,
  };
}

/** Takes over hearings and check-ins written down in the panel. Each entry once, so what is changed here later stays. */
export function takeDesk(d: Domain, log: readonly Entry[]): Domain {
  const ops = opsOf(d);
  const fresh = log.filter(e => (e.type === 'check' || e.type === 'hearing') && !ops.applied.includes(e.id)).sort((a, b) => a.at.localeCompare(b.at));
  if (!fresh.length) return d;
  let out: Domain = { ...d, regatta: { ...ops, applied: [...ops.applied, ...fresh.map(e => e.id)] } };
  for (const e of fresh) {
    if (e.type === 'check') {
      if ((CHECK_KEYS as readonly string[]).includes(e.code ?? '')) out = { ...out, boats: out.boats?.map(b => (b.id === e.boatId ? { ...b, checks: { ...b.checks, [e.code as CheckKey]: e.text === 'on' } } : b)) };
      continue;
    }
    const p = opsOf(out).protests.find(x => x.id === e.target);
    if (!p || p.status === 'decided' || p.status === 'withdrawn') continue;
    const text = e.text ?? '';
    out = patchProtest(out, p.id, e.code === 'time' ? { hearingAt: e.startAt ?? null, status: e.startAt ? 'scheduled' : 'new' }
      : e.code === 'room' ? { room: text } : e.code === 'witness' ? { witnesses: text } : { decision: text });
  }
  return out;
}

const plainSail = (x: string) => x.replace(/[\s-]/g, '').toLowerCase();
export const sameSail = (a: string, b: string): boolean => plainSail(a) === plainSail(b);

/** Lets an online entry in, as a boat like any other. Null when its sail number is taken in the class. */
export function acceptEntry(d: Domain, id: Id): Domain | null {
  const ops = opsOf(d), e = ops.entries.find(x => x.id === id);
  if (!e || !d.boatClasses?.some(c => c.id === e.classId)) return null;
  if (e.sailNumber && d.boats?.some(b => b.classId === e.classId && sameSail(b.sailNumber, e.sailNumber))) return null;
  const [helm, ...crew] = e.sailors;
  const boat: Boat = {
    id: uid('boat'), crewIds: [], active: true, classId: e.classId, sailNumber: e.sailNumber, club: e.club || null, name: helm?.name ?? '', crew,
    categories: e.categories.filter(c => ops.categories.includes(c)), contact: e.contact || null, notes: e.note || null,
  };
  return syncRaces({ ...d, boats: [...d.boats ?? [], boat], regatta: { ...ops, entries: markEntry(ops.entries, id, 'accepted') } });
}
export const markEntry = (list: BoatEntry[], id: Id, status: BoatEntry['status']): BoatEntry[] => list.map(e => (e.id === id ? { ...e, status } : e));

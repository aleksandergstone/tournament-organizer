// Running the regatta around the races: the timetable, what the judges' panel gets,
// bringing its record of the finish back, and protests. Pure, like the rest of the engine.
import type { Domain } from './model';
import type { Boat, BoatEntry, CheckKey, CorrectionEntry, Id, Protest, Race, RaceResult, RaceResultStatus, RegattaDay, RegattaNotice, RegattaOps } from './types';
import { CHECK_KEYS, nowIso, uid } from './types';
import { boatLabel, crewNames, raceName, rankByTime, syncRaces } from './regatta';
import { inOrder, NOTICE_KINDS, officeState, type Desk, type Entry, type OfficePlan, type OfficeRace, type OfficeState, type RaceState } from './committee';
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
    startsAt: '', protests: [], notices: [], breaks: [], codes: {},
    categories: [], clubTop: 0, prizes: 3, checks: ['fee', 'licence', 'insurance'], entryOpen: false, entryUntil: '', entries: [], applied: [], ...d.regatta,
  };
  if (base.days.length) return base;
  const dates = eventDates(d);
  const rounds = new Set((d.races ?? []).map(r => (r.medalRace ? 'm' : r.number))).size;
  const days: RegattaDay[] = dates.map(date => ({ date, first: '11:00', last: '16:00', races: Math.max(1, Math.ceil(rounds / dates.length)), protestUntil: '' }));
  return { ...base, days };
}

const live = (r: Race) => r.status !== 'cancelled' && r.status !== 'abandoned';

/** The day a race is planned for, '' when it has none. */
export const raceDay = (r: Race): string => (r.scheduledStart ? dayKey(r.scheduledStart) : r.scheduledDay ?? '');
const sameRound = (a: Race, b: Race) => a.number === b.number && !!a.medalRace === !!b.medalRace;

/** Every race in the order it is sailed: by its hour, one without an hour after the race before it. */
export function racesInOrder(d: Domain): Race[] {
  const cls = new Map((d.boatClasses ?? []).map((c, i) => [c.id, i]));
  const round = (r: Race) => (r.medalRace ? Infinity : r.number);
  const by = (a: number, b: number) => (a === b ? 0 : a - b);
  const plan = (d.races ?? []).filter(live).sort((a, b) => by(a.order ?? Infinity, b.order ?? Infinity) || by(round(a), round(b))
    || (cls.get(a.classId) ?? 0) - (cls.get(b.classId) ?? 0) || (a.flightId ?? '').localeCompare(b.flightId ?? ''));
  return inOrder(plan, r => ({ start: r.scheduledStart, day: raceDay(r) }));
}

/**
 * What a race without an hour waits for. Unless the organizer said otherwise, the classes of
 * one round start one after another and a new round waits until the previous race is over.
 */
export function waitsFor(list: readonly Race[], i: number): 'start' | 'finish' {
  const r = list[i], before = list[i - 1];
  return r.follows ?? (before && raceDay(before) === raceDay(r) && sameRound(before, r) ? 'start' : 'finish');
}

type Slot = Partial<Pick<Race, 'scheduledStart' | 'scheduledDay' | 'order' | 'follows'>>;
const withSlots = (d: Domain, slots: ReadonlyMap<Id, Slot>, breaks = opsOf(d).breaks): Domain => ({
  ...d, races: d.races?.map(r => (slots.has(r.id) ? { ...r, ...slots.get(r.id) } : r)),
  matches: d.matches.map(m => (slots.has(m.id) ? { ...m, scheduledAt: slots.get(m.id)!.scheduledStart ?? null } : m)),
  regatta: { ...opsOf(d), breaks, startsAt: nowIso() },
});
/** New hours. A race that loses its hour stays on its day and follows the one before it. */
export function setStarts(d: Domain, starts: Record<Id, string | null>, follows?: 'start' | 'finish'): Domain {
  const races = new Map((d.races ?? []).map(r => [r.id, r]));
  return withSlots(d, new Map(Object.entries(starts).map(([id, start]): [Id, Slot] => {
    const r = races.get(id);
    return [id, { scheduledStart: start, scheduledDay: start ? dayKey(start) : r ? raceDay(r) || null : null, ...(follows ? { follows } : {}) }];
  })));
}

/**
 * Lays the races out over the days: race 1 of every class a few minutes apart, then race 2.
 * Only the first race of a day gets an hour, the others follow it. Races already sailed stay
 * where they were. What does not fit has neither an hour nor a day.
 */
export function planDays(d: Domain): Domain {
  const ops = opsOf(d);
  const sailedAll = racesInOrder(d).filter(r => r.status === 'finished');
  const open = racesInOrder({ ...d, races: (d.races ?? []).filter(r => r.status !== 'finished').map(r => ({ ...r, scheduledStart: null, scheduledDay: null, order: undefined })) });
  const rounds: Race[][] = [];
  for (const r of open) {
    const last = rounds[rounds.length - 1];
    if (last && sameRound(last[0], r)) last.push(r); else rounds.push([r]);
  }
  const slots = new Map<Id, Slot>([
    ...sailedAll.map((r, i): [Id, Slot] => [r.id, { order: i }]),
    ...open.map((r, i): [Id, Slot] => [r.id, { scheduledStart: null, scheduledDay: null, follows: undefined, order: sailedAll.length + i }]),
  ]);
  for (const day of [...ops.days].sort((a, b) => a.date.localeCompare(b.date))) {
    // A day partly sailed has fewer races left, and the next one cannot start before the last.
    const sailed = sailedAll.filter(r => raceDay(r) === day.date);
    const done = new Set(sailed.map(r => (r.medalRace ? 'm' : r.number))).size;
    let time = at(day.date, day.first) + ops.signals[0] * MIN;
    if (done) time = Math.max(time + done * ops.turnMin * MIN, ...sailed.map(r => (Date.parse(r.actualStart ?? r.scheduledStart ?? '') || 0) + ops.turnMin * MIN));
    for (let k = done; k < day.races && rounds.length; k++) {
      if (day.last && time - ops.signals[0] * MIN > at(day.date, day.last)) break;
      const round = rounds.shift()!;
      round.forEach((r, i) => Object.assign(slots.get(r.id)!, { scheduledDay: day.date, scheduledStart: k || i ? null : new Date(time).toISOString() }));
      // The first class sails again after its turn, but never before the last class has started.
      time += Math.max(ops.turnMin, round.length * ops.gapMin) * MIN;
    }
  }
  const planned = new Set(open.map(r => r.id));
  return withSlots(d, slots, ops.breaks.filter(b => !planned.has(b.raceId)));
}

/** Two races change places. The hours and the breaks stay where they were. */
export function swapStarts(d: Domain, a: Id, b: Id): Domain {
  const slots = new Map(racesInOrder(d).map((r, i): [Id, Slot] => [r.id, { scheduledStart: r.scheduledStart ?? null, scheduledDay: r.scheduledDay ?? null, follows: r.follows, order: i }]));
  const [x, y] = [slots.get(a), slots.get(b)];
  if (!x || !y) return d;
  slots.set(a, y); slots.set(b, x);
  return withSlots(d, slots, opsOf(d).breaks.map(p => ({ ...p, raceId: p.raceId === a ? b : p.raceId === b ? a : p.raceId })));
}

/** Roughly when a race without an hour would start: a turn for every round since the last known hour. */
export function likelyStart(d: Domain, id: Id): string {
  const ops = opsOf(d), list = racesInOrder(d);
  const i = list.findIndex(r => r.id === id), day = raceDay(list[i]);
  let minutes = 0;
  for (let k = i; k >= 0 && raceDay(list[k]) === day; k--) {
    const known = list[k].actualStart ?? list[k].scheduledStart;
    if (known) return new Date(Date.parse(known) + minutes * MIN).toISOString();
    // A turn runs from the first start of a round to the first of the next, so the gaps of earlier rounds are in it.
    if (!list[k - 1] || !sameRound(list[k], list[k - 1])) minutes += ops.turnMin;
    else if (sameRound(list[k], list[i])) minutes += ops.gapMin;
  }
  const first = ops.days.find(x => x.date === day)?.first ?? '11:00';
  return new Date(at(day || dayKey(nowIso()), first) + ops.signals[0] * MIN).toISOString();
}

const BREAK_MIN = 60;
/** A break in front of a race, which gets the hour racing goes on. */
export function addBreak(d: Domain, raceId: Id, label: string): Domain {
  const next = setStarts(d, { [raceId]: new Date(Date.parse(likelyStart(d, raceId)) + BREAK_MIN * MIN).toISOString() });
  return { ...next, regatta: { ...opsOf(next), breaks: [...opsOf(next).breaks, { raceId, label }] } };
}
export function removeBreak(d: Domain, raceId: Id): Domain {
  const next = setStarts(d, { [raceId]: null });
  return { ...next, regatta: { ...opsOf(next), breaks: opsOf(next).breaks.filter(b => b.raceId !== raceId) } };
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
  const inPlan = racesInOrder(d), ids = new Set(inPlan.map(r => r.id));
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
    races: inPlan.concat((d.races ?? []).filter(r => !live(r))).map((r, i): OfficeRace => ({
      id: r.id, name: raceName(d, r), classId: r.classId, boats: r.results.map(x => x.boatId),
      start: r.scheduledStart ?? null, ...(raceDay(r) ? { day: raceDay(r) } : {}), ...(!r.scheduledStart && ids.has(r.id) ? { after: waitsFor(inPlan, i) } : {}),
      // Until the finish is approved here the committee may still correct it in the panel.
      done: r.status === 'finished' && r.committee?.state !== 'waiting', off: !live(r),
    })),
  };
  return {
    ...people, signals: ops.signals, limitMin: ops.limitMin, windowMin: ops.windowMin, protestMin: ops.protestMin,
    protestUntil: hours(x => x.protestUntil), lastWarning: hours(x => x.last),
    startsAt: ops.startsAt || '1970-01-01T00:00:00.000Z', zone: localZone(),
    breaks: ops.breaks.filter(b => ids.has(b.raceId)), taken: ops.applied,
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

const committeeOf = (s: RaceState) => ({ finishes: s.finishes.flatMap(f => (f.boatId ? [{ boatId: f.boatId, at: f.at }] : [])), codes: s.codes });

/** Enters the finish as the result of the race, waiting for the organizer to approve or change it. */
export function importRecord(d: Domain, s: RaceState): Domain {
  const won = duelWinner(s);
  if (s.race.classId === DUEL) return won ? giveDuel(d, s.race.id, won) : d;
  const now = nowIso();
  return withHistory(d, syncRaces({
    ...d, races: (d.races ?? []).map(r => (r.id !== s.race.id ? r : {
      ...r, status: 'finished' as const, publicationStatus: 'provisional' as const, publishedAt: now, actualStart: s.startAt, results: recordResults(r, s),
      committee: { importedAt: now, ...committeeOf(s), state: 'waiting' as const },
    })),
  }), { author: t('office.title'), why: t('hist.import'), source: 'race-committee' });
}

/** A race with no results, as before it was sailed. */
export const blankRace = (r: Race): Race => ({
  ...r, status: 'scheduled', publicationStatus: 'draft',
  results: r.results.map(x => ({ ...x, position: null, status: 'DNC' as const, adjustment: null, finishTime: null, elapsedSeconds: null, correctedSeconds: null })),
});

/**
 * Brings every finish closed in the panel in as a result, and keeps it in step with the panel
 * until somebody approves, changes or clears it here. From then on the app has the last word.
 */
export function takeFinishes(d: Domain, state: OfficeState): Domain {
  let out = d;
  for (const s of state.races) {
    const r = d.races?.find(x => x.id === s.race.id);
    if (!r || !live(r)) continue;
    const waiting = r.status === 'finished' && r.committee?.state === 'waiting';
    if (s.stage === 'closed' && s.finishes.length) {
      const known = waiting && JSON.stringify([r.actualStart ?? null, r.committee!.finishes, r.committee!.codes]) === JSON.stringify([s.startAt, ...Object.values(committeeOf(s))]);
      if (waiting ? !known || recordDiff(d, r, s).length : r.status !== 'finished' && r.committee?.state !== 'cleared') out = importRecord(out, s);
    } else if (waiting && s.stage !== 'planned' && s.stage !== 'closed') {
      // Opened again or called back in the panel: what was entered from it no longer stands.
      out = syncRaces({ ...out, races: out.races!.map(x => (x.id === r.id ? { ...blankRace(x), committee: undefined } : x)) });
    }
  }
  return out;
}
/** The organizer agrees with the finish as it came in. */
export const approveFinish = (d: Domain, id: Id): Domain => ({
  ...d, races: d.races?.map(r => (r.id === id && r.committee ? { ...r, publishedAt: nowIso(), committee: { ...r.committee, state: undefined } } : r)),
});
/** The regatta as anyone may see it: a finish nobody has approved yet is not a result. */
export const approvedOnly = (d: Domain): Domain => ({ ...d, races: d.races?.map(r => (r.committee?.state === 'waiting' ? blankRace(r) : r)) });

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
  ...d, races: (d.races ?? []).map(r => (r.id !== raceId ? r : { ...r, results: r.results.map(x => (x.boatId === boatId ? { ...x, ...patch } : x)), committee: r.committee && { ...r.committee, state: undefined } })),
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

export const noticeNo = (list: { no?: number }[], i: number): number => list[i].no ?? list.length - i;
/** Pins a notice on the board, newest first, with the next number. */
export function addNotice(d: Domain, n: Omit<RegattaNotice, 'no'>): Domain {
  const ops = opsOf(d);
  return { ...d, regatta: { ...ops, notices: [{ ...n, no: Math.max(0, ...ops.notices.map((_, i, all) => noticeNo(all, i))) + 1 }, ...ops.notices] } };
}

/** Takes over hearings, check-ins and notices written down in the panel. Each entry once, so what is changed here later stays. */
export function takeDesk(d: Domain, log: readonly Entry[]): Domain {
  const ops = opsOf(d);
  // A notice taken back in the panel before it got here is not one.
  const standing = new Set(log.some(e => e.type === 'notice') ? officeState(officePlan(d), log, 0).notices.map(n => n.id) : []);
  const fresh = log.filter(e => (e.type === 'check' || e.type === 'hearing' || (e.type === 'notice' && standing.has(e.id))) && !ops.applied.includes(e.id)).sort((a, b) => a.at.localeCompare(b.at));
  if (!fresh.length) return d;
  let out: Domain = { ...d, regatta: { ...ops, applied: [...ops.applied, ...fresh.map(e => e.id)] } };
  for (const e of fresh) {
    if (e.type === 'notice') { out = addNotice(out, { id: e.id, at: e.at, title: e.title ?? '', text: e.text ?? '', kind: NOTICE_KINDS.find(k => k === e.code) ?? 'notice' }); continue; }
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

// The race committee's record, shared word for word by the app, the public site and
// the panel in the judge's browser. The same file lives in both repositories.
//
// Everything the committee does is an entry in a log that only grows. What is running,
// which flags fly and who finished where is worked out from it, so a phone that was
// offline, two people working at once and an undo all lead to the same answer.

export interface OfficeClass { id: string; name: string; color: string }
export interface OfficeBoat { id: string; sail: string; crew: string; club: string; classId: string }
export interface OfficeRace {
  id: string; name: string; classId: string; boats: string[];
  /** Planned start, ISO. Null for a race that simply follows the one before it. */
  start: string | null;
  /** The day it is planned for (YYYY-MM-DD), and what it waits for when it has no hour. */
  day?: string; after?: 'start' | 'finish';
  /** Results already stand in the app, or the race was called off there. */
  done: boolean; off: boolean;
}
export interface OfficePlan {
  classes: OfficeClass[]; boats: OfficeBoat[]; races: OfficeRace[];
  /** Minutes before the start: warning, preparatory, one-minute. */
  signals: [number, number, number];
  /** Time limit for the first boat and the window for the rest, minutes. 0 = none. */
  limitMin: number; windowMin: number;
  protestMin: number;
  /** A fixed end of protest time for a day (YYYY-MM-DD to ISO). */
  protestUntil: Record<string, string>;
  /** Last possible warning signal for a day (YYYY-MM-DD to ISO). */
  lastWarning: Record<string, string>;
  /** When the planned starts were last settled in the app. Older panel moves are already in them. */
  startsAt: string;
  zone: string;
  /** Pauses in the day, each in front of a race. */
  breaks?: { raceId: string; label: string }[];
  /** Notices written in the panel that the app has taken over: from then on the app decides about them. */
  taken?: string[];
}

export const PREP_FLAGS = ['P', 'I', 'Z', 'U', 'BLACK'] as const;
export const FLAGS = ['AP', 'N', 'X', 'SUB1', 'P', 'I', 'Z', 'U', 'BLACK', 'A', 'H', 'L', 'M', 'S', 'C', 'Y', 'ORANGE', 'BLUE', 'YELLOW', 'RED'] as const;
export const CODES = ['OCS', 'UFD', 'BFD', 'DNS', 'DNC', 'DNF', 'RET'] as const;
/** What the public may see before the app confirms the results. */
const PUBLIC_CODES: readonly string[] = ['DNF', 'RET'];

export const NOTICE_KINDS = ['notice', 'change', 'info', 'weather', 'other'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export interface PanelNotice { id: string; at: string; kind: NoticeKind; title: string; text: string }

export type EntryType = 'plan' | 'sequence' | 'start' | 'recall' | 'postpone' | 'abandon' | 'close' | 'reopen'
  | 'finish' | 'control' | 'code' | 'penalty' | 'water' | 'flag' | 'note' | 'edit' | 'void' | 'check' | 'hearing' | 'notice';
export const ENTRY_TYPES: readonly EntryType[] = ['plan', 'sequence', 'start', 'recall', 'postpone', 'abandon', 'close', 'reopen',
  'finish', 'control', 'code', 'penalty', 'water', 'flag', 'note', 'edit', 'void', 'check', 'hearing', 'notice'];

/** Who signs in to the panel, and what each may write down. Everyone has a password of their own. */
export const ROLES = ['race', 'jury', 'desk'] as const;
export type Role = (typeof ROLES)[number];
const WRITES: Record<Role, readonly EntryType[]> = {
  race: ENTRY_TYPES.filter(x => x !== 'check' && x !== 'hearing'), jury: ['hearing', 'notice'], desk: ['check', 'water', 'notice'],
};
export const mayWrite = (role: Role, type: EntryType): boolean => WRITES[role].includes(type);
/** What a hearing entry sets, named by its `code`. */
export const HEARING_FIELDS = ['time', 'room', 'witness', 'note'] as const;
/** What the protest committee and the race office work on. Private: only the panel gets it. */
export interface Desk {
  protests: { id: string; no: number; kind: string; race: string; by: string; against: string; rule: string; text: string; contact: string; status: string; hearingAt: string | null; room: string; witnesses: string; note: string }[];
  checkKeys: string[];
  /** Boat id to the checks it has passed. */
  checks: Record<string, string[]>;
  /** Entries already in the two lists above. */
  applied: string[];
}

export interface Entry {
  id: string; at: string; by: string; type: EntryType;
  raceIds?: string[];
  boatId?: string | null;
  /** New planned starts: race id to ISO, or null for "to be announced". */
  starts?: Record<string, string | null>;
  /** The starting signal of a sequence. */
  startAt?: string;
  prep?: string;
  code?: string;
  text?: string;
  title?: string;
  /** Flags hoisted and lowered with this action. */
  up?: string[]; down?: string[];
  /** The entry an edit or a void speaks about. */
  target?: string;
  /** For an edit: the corrected time of a finish. */
  time?: string;
}

export type RaceStage = 'planned' | 'postponed' | 'sequence' | 'running' | 'closed' | 'abandoned';
export interface Finish { id: string; at: string; boatId: string | null; raceId: string | null; text: string; place: number; late?: boolean }
export interface RaceState {
  race: OfficeRace; stage: RaceStage;
  start: string | null;
  /** The day it is sailed on, as far as anyone knows. */
  day: string;
  /** The starting signal, planned to the second or already given. */
  startAt: string | null;
  prep: string;
  finishes: Finish[];
  codes: Record<string, string>;
  closedAt: string | null;
  /** The same finish written down by a second person. */
  control: Finish[];
  /** When the finishing window closes, once the first boat is in; and who was still out then. */
  windowEnd: string | null; missed: string[];
}
export interface OfficeState {
  races: RaceState[];
  flags: string[];
  /** Boats seen at the finish that nobody has identified yet. */
  unknown: Finish[];
  water: Record<string, string>;
  penalties: { id: string; at: string; boatId: string; raceId: string | null; text: string }[];
  /** Notices from the panel, oldest first. */
  notices: PanelNotice[];
  /** When the picture changes by itself next (a signal, a start), ms. */
  next: number | null;
  last: string | null;
}

const MIN = 60_000;
const ms = (iso: string | null | undefined): number => (iso ? Date.parse(iso) : NaN);

export function officeState(plan: OfficePlan, log: readonly Entry[], now: number): OfficeState {
  const order = [...log].sort((a, b) => ms(a.at) - ms(b.at) || (a.id < b.id ? -1 : 1));
  const gone = new Set<string>();
  // Newest first, so an undone undo brings the entry back.
  for (const e of [...order].reverse()) if (e.type === 'void' && e.target && !gone.has(e.id)) gone.add(e.target);
  const edits = new Map<string, Partial<Entry>>();
  for (const e of order) {
    if (e.type !== 'edit' || !e.target || gone.has(e.id)) continue;
    const old = edits.get(e.target) ?? {};
    edits.set(e.target, {
      ...old, ...(e.boatId !== undefined ? { boatId: e.boatId } : {}), ...(e.raceIds ? { raceIds: e.raceIds } : {}),
      ...(e.time ? { time: e.time } : {}),
    });
  }

  const states = new Map<string, RaceState>(plan.races.map(race => [race.id, {
    race, stage: race.off ? 'abandoned' : race.done ? 'closed' : 'planned', start: race.start, day: '', startAt: null, prep: 'P', finishes: [], codes: {}, closedAt: null, control: [], windowEnd: null, missed: [],
  }]));
  const flags: string[] = [];
  const unknown: Finish[] = [];
  const water: Record<string, string> = {};
  const seenOut = new Set<string>();
  const penalties: OfficeState['penalties'] = [];
  const notices: PanelNotice[] = [];
  // Whoever is meant to start counts as afloat until someone sees them back: a boat that never finishes is the one to look for.
  const out = (s: RaceState) => { for (const b of s.race.boats) water[b] = 'out'; };
  const clear = (s: RaceState) => {
    // A boat black-flagged at a start may not sail the restart; every other start code is wiped.
    s.finishes = []; s.control = []; s.closedAt = null; s.codes = Object.fromEntries(Object.entries(s.codes).filter(([, c]) => c === 'BFD'));
  };

  for (const e of order) {
    if (gone.has(e.id)) continue;
    for (const f of e.down ?? []) { const i = flags.indexOf(f); if (i >= 0) flags.splice(i, 1); }
    for (const f of e.up ?? []) if (!flags.includes(f)) flags.push(f);
    const mine = (e.raceIds ?? []).map(id => states.get(id)).filter((s): s is RaceState => !!s);
    switch (e.type) {
      case 'plan':
        for (const [id, start] of Object.entries(e.starts ?? {})) {
          const s = states.get(id);
          if (!s || s.race.done || s.race.off) continue;
          if (ms(e.at) > ms(plan.startsAt)) s.start = start;
          if (s.stage === 'postponed' || s.stage === 'abandoned') { s.stage = 'planned'; clear(s); }
          else if (s.stage === 'sequence') { s.stage = 'planned'; s.startAt = null; }
        }
        break;
      case 'sequence':
        for (const s of mine) { clear(s); s.stage = 'sequence'; s.startAt = e.startAt ?? e.at; s.prep = e.prep ?? 'P'; out(s); }
        break;
      case 'start':
        for (const s of mine) { clear(s); s.stage = 'running'; s.startAt = e.startAt ?? e.at; out(s); }
        break;
      case 'recall': case 'postpone':
        for (const s of mine) { clear(s); s.stage = 'postponed'; s.startAt = null; }
        break;
      case 'abandon':
        for (const s of mine) { clear(s); s.stage = 'abandoned'; s.startAt = null; }
        break;
      case 'close': for (const s of mine) { s.stage = 'closed'; s.closedAt = e.at; } break;
      case 'reopen': for (const s of mine) { s.stage = 'running'; s.closedAt = null; } break;
      case 'finish': case 'control': {
        const fix = edits.get(e.id) ?? {};
        const boatId = fix.boatId !== undefined ? fix.boatId : e.boatId ?? null;
        const raceId = (fix.raceIds ?? e.raceIds)?.[0] ?? null;
        const f: Finish = { id: e.id, at: fix.time ?? e.at, boatId, raceId, text: e.text ?? '', place: 0 };
        const s = raceId ? states.get(raceId) : undefined;
        if (e.type === 'control') { if (boatId && s && !s.control.some(x => x.boatId === boatId)) s.control.push(f); break; }
        if (!boatId || !s) unknown.push(f);
        else if (!s.finishes.some(x => x.boatId === boatId)) s.finishes.push(f);
        if (boatId) water[boatId] = 'finished';
        break;
      }
      case 'code':
        for (const s of mine) if (e.boatId) { if (e.code) s.codes[e.boatId] = e.code; else delete s.codes[e.boatId]; if (e.code === 'DNC' && !seenOut.has(e.boatId)) water[e.boatId] = 'none'; }
        break;
      case 'penalty': if (e.boatId) penalties.push({ id: e.id, at: e.at, boatId: e.boatId, raceId: e.raceIds?.[0] ?? null, text: e.text ?? '' }); break;
      case 'notice': notices.push({ id: e.id, at: e.at, kind: NOTICE_KINDS.find(k => k === e.code) ?? 'notice', title: e.title ?? '', text: e.text ?? '' }); break;
      case 'water': if (e.boatId) { water[e.boatId] = e.code ?? 'out'; if (water[e.boatId] === 'out') seenOut.add(e.boatId); else seenOut.delete(e.boatId); } break;
    }
  }

  let next = Infinity;
  const soon = (t: number) => { if (t > now && t < next) next = t; };
  const [warn, prep, one] = plan.signals;
  for (const s of states.values()) {
    // The app has the last word: a race it has scored or called off is over here too.
    if (s.race.done) s.stage = 'closed'; else if (s.race.off) s.stage = 'abandoned';
    s.day = s.startAt || s.start ? dayOf((s.startAt ?? s.start)!, plan.zone) : s.race.day ?? '';
    s.finishes.sort((a, b) => ms(a.at) - ms(b.at));
    s.finishes.forEach((f, i) => { f.place = i + 1; });
    s.control.sort((a, b) => ms(a.at) - ms(b.at));
    // The window opens with the first boat that has really finished: one over early does not count.
    const first = s.finishes.find(f => f.boatId && !s.codes[f.boatId]);
    if (plan.windowMin > 0 && first) {
      const end = ms(first.at) + plan.windowMin * MIN;
      s.windowEnd = new Date(end).toISOString();
      for (const f of s.finishes) f.late = ms(f.at) > end;
      if (now > end || s.stage === 'closed') s.missed = s.race.boats.filter(b => !s.codes[b] && !s.finishes.some(f => f.boatId === b));
      else soon(end + 1);
    }
    // Signals follow the clock, so nobody has to tap a flag up and down during a start.
    if (s.stage === 'planned') soon(ms(s.start));
    if (s.stage !== 'sequence' && s.stage !== 'running') continue;
    const at = ms(s.startAt);
    if (s.stage === 'sequence') {
      for (const m of [warn, prep, one, 0]) soon(at - m * MIN);
      if (now >= at) s.stage = 'running';
      else {
        if (now >= at - warn * MIN && !flags.includes(`class:${s.race.classId}`)) flags.push(`class:${s.race.classId}`);
        if (now >= at - prep * MIN && now < at - one * MIN && !flags.includes(s.prep)) flags.push(s.prep);
      }
    }
  }
  unknown.sort((a, b) => ms(a.at) - ms(b.at));
  return {
    races: [...states.values()], flags, unknown, water, penalties, notices,
    next: Number.isFinite(next) ? next : null, last: order.length ? order[order.length - 1]!.at : null,
  };
}

/**
 * Races in the order they are sailed: by their hour, and one without an hour right after the
 * race planned before it. Those with neither an hour nor a day stay at the end.
 */
export function inOrder<T>(list: readonly T[], when: (x: T) => { start: string | null | undefined; day: string }): T[] {
  let day = '', at = Infinity;
  return list.map((x, i) => {
    const w = when(x);
    if (!w.start && !w.day) return { x, i, at: Infinity };
    if (w.start) at = ms(w.start); else if (w.day !== day) at = ms(w.day);
    day = w.day;
    return { x, i, at };
  }).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at) || a.i - b.i).map(y => y.x);
}
/** The whole programme in order, sailed races at the hour they really started. */
export const programme = (state: OfficeState): RaceState[] => inOrder(state.races, s => ({ start: s.startAt ?? s.start, day: s.day }));
/** The races still to start, the next one first. */
export const upcomingRaces = (state: OfficeState): RaceState[] => programme(state).filter(s => s.stage === 'planned' || s.stage === 'postponed');

/** Who can still finish: the boats of running races that have neither a finish nor a code. */
export function boatsAtSea(state: OfficeState): { boatId: string; raceId: string }[] {
  return state.races.filter(s => s.stage === 'running').flatMap(s => {
    const seen = new Set([...s.finishes.map(f => f.boatId), ...Object.keys(s.codes).filter(b => !['OCS', 'UFD', 'BFD'].includes(s.codes[b] ?? ''))]);
    return s.race.boats.filter(b => !seen.has(b)).map(boatId => ({ boatId, raceId: s.race.id }));
  });
}

/**
 * Where two records of one finish disagree: boats only one of them has, and boats in a
 * different order. Places are counted among the boats both have, so one missed boat is
 * one difference and not a whole list of them.
 */
export function compareFinish(s: RaceState): { boatId: string; main: number | null; control: number | null }[] {
  if (!s.control.length) return [];
  const ids = (l: Finish[]) => l.flatMap(f => (f.boatId ? [f.boatId] : []));
  const a = ids(s.finishes), b = ids(s.control);
  const x = a.filter(i => b.includes(i)), y = b.filter(i => a.includes(i));
  const place = (l: string[], i: string) => { const k = l.indexOf(i); return k < 0 ? null : k + 1; };
  return [...new Set([...a, ...b])].filter(i => !x.includes(i) || x.indexOf(i) !== y.indexOf(i))
    .map(boatId => ({ boatId, main: place(a, boatId), control: place(b, boatId) }));
}

/**
 * New times for the rest of the day when a race starts later than planned. Races already
 * under way or over are left alone, and so is everything when the race is on time.
 */
export function pushBack(state: OfficeState, raceIds: readonly string[], startAt: string, zone: string): Record<string, string> {
  const own = state.races.find(s => raceIds.includes(s.race.id) && s.start);
  const minutes = own ? Math.round((ms(startAt) - ms(own.start)) / MIN) : 0;
  if (!own || minutes <= 0) return {};
  const rest = state.races.filter(s => s === own || (!raceIds.includes(s.race.id) && ['planned', 'postponed'].includes(s.stage)))
    .map(s => ({ id: s.race.id, start: s.start }));
  const { [own.race.id]: _own, ...out } = shiftStarts(rest, own.race.id, minutes, zone);
  return out;
}

/** Moves one race and everything after it that day by the same amount. */
export function shiftStarts(starts: { id: string; start: string | null }[], fromId: string, minutes: number, zone: string): Record<string, string> {
  const from = starts.find(s => s.id === fromId)?.start;
  if (!from) return {};
  const day = dayOf(from, zone);
  return Object.fromEntries(starts.filter(s => s.start && ms(s.start) >= ms(from) && dayOf(s.start, zone) === day)
    .map(s => [s.id, new Date(ms(s.start) + minutes * MIN).toISOString()]));
}

const days = new Map<string, Intl.DateTimeFormat>();
/** YYYY-MM-DD in the event's own time zone. */
export function dayOf(iso: string, zone: string): string {
  try {
    let f = days.get(zone);
    if (!f) days.set(zone, f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
    return f.format(new Date(iso));
  } catch { return iso.slice(0, 10); }
}

/**
 * When protest time ends, for each class and day.
 *
 * It opens once every race of the class that day is over: minutes after the last boat
 * finished, unless the organizer fixed an hour for the day.
 */
export function protestTimes(plan: OfficePlan, state: OfficeState): { classId: string; day: string; until: string }[] {
  const out = new Map<string, { classId: string; day: string; until: string; last: number; open: boolean }>();
  for (const s of state.races) {
    // A race that only follows another one counts too: the day is not over before it is.
    const day = s.day || (s.closedAt ? dayOf(s.closedAt, plan.zone) : '');
    if (!day) continue;
    const key = `${s.race.classId}|${day}`;
    const row = out.get(key) ?? { classId: s.race.classId, day, until: '', last: 0, open: false };
    if (s.stage === 'closed') row.last = Math.max(row.last, ...s.finishes.map(f => ms(f.at)), s.finishes.length ? 0 : ms(s.closedAt) || 0);
    else if (s.stage !== 'abandoned') row.open = true;
    out.set(key, row);
  }
  return [...out.values()].flatMap(r => {
    const until = plan.protestUntil[r.day] ?? (!r.open && r.last ? new Date(r.last + plan.protestMin * MIN).toISOString() : '');
    return until ? [{ classId: r.classId, day: r.day, until }] : [];
  });
}

/** The log as one office may have it: its own notes and what everybody can see. */
export function roleLog(role: Role, log: readonly Entry[]): Entry[] {
  if (role === 'race') return log.filter(e => e.type !== 'check' && e.type !== 'hearing');
  const open = new Set(publicLog(log).map(e => e.id));
  return log.filter(e => mayWrite(role, e.type) || open.has(e.id));
}

/** The log as spectators may have it: no names of officials, no start codes, no private notes. */
export function publicLog(log: readonly Entry[]): Entry[] {
  return log.filter(e => !['penalty', 'water', 'note', 'control', 'check', 'hearing'].includes(e.type) && (e.type !== 'code' || !e.code || PUBLIC_CODES.includes(e.code)))
    .map(e => { const copy = { ...e, by: '' }; if (e.type !== 'notice') delete copy.text; return copy; });
}

/** One entry as it may be stored, or null. Everything the panel sends passes through here. */
export function cleanEntry(raw: unknown, by: string): Entry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 80): string | undefined => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined);
  const iso = (v: unknown): string | undefined => (typeof v === 'string' && v.length < 40 && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : undefined);
  const list = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 80).slice(0, 200) : undefined);
  const id = str(r.id), at = iso(r.at), type = r.type as EntryType;
  if (!id || !at || !ENTRY_TYPES.includes(type)) return null;
  const out: Entry = { id, at, by, type };
  const raceIds = list(r.raceIds); if (raceIds) out.raceIds = raceIds;
  if (r.boatId === null) out.boatId = null; else { const b = str(r.boatId); if (b) out.boatId = b; }
  if (typeof r.starts === 'object' && r.starts !== null) {
    out.starts = Object.fromEntries(Object.entries(r.starts).slice(0, 300).flatMap(([k, v]): [string, string | null][] => {
      const t = iso(v); return k.length > 80 ? [] : v === null ? [[k, null]] : t ? [[k, t]] : [];
    }));
  }
  const startAt = iso(r.startAt); if (startAt) out.startAt = startAt;
  const time = iso(r.time); if (time) out.time = time;
  const prep = str(r.prep, 10); if (prep && (PREP_FLAGS as readonly string[]).includes(prep)) out.prep = prep;
  const code = str(r.code, 10); if (code) out.code = code;
  const text = str(r.text, 1000); if (text) out.text = text;
  const title = str(r.title, 120); if (title) out.title = title;
  if (type === 'notice' && !title) return null;
  const target = str(r.target); if (target) out.target = target;
  const known = (l: string[] | undefined) => l?.filter(f => (FLAGS as readonly string[]).includes(f));
  const up = known(list(r.up)); if (up?.length) out.up = up;
  const down = known(list(r.down)); if (down?.length) out.down = down;
  return out;
}

/** The first letter of a class, as it is on its flag. */
const initial = (name: string): string => /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? '';
const NAMED: readonly string[] = ['SUB1', 'BLACK', 'ORANGE', 'BLUE', 'YELLOW', 'RED'];
/** What a flag is called: its letter, or its name when it has none. */
export const flagSign = (t: (key: never) => string, flag: string): string => (NAMED.includes(flag) ? t(`sign.${flag}` as never) : flag);
/** A flag in words, the same everywhere: the letter first and then what it means. */
export function flagWords(t: (key: never, vars?: Record<string, string>) => string, flag: string, className = ''): string {
  return flag.startsWith('class:') ? `${initial(className)}: ${t('flag.class' as never, { name: className })}` : `${flagSign(t, flag)}: ${t(`flag.${flag}` as never)}`;
}

/** A signal flag as a small drawing in its own shape. A class flag is white with the first letter of the class. */
export function flagSvg(flag: string, name = ''): string {
  const draw = (outline: string, inner: string) => `<svg viewBox="0 0 30 22" class="flag" aria-hidden="true">${inner}<path d="${outline}" fill="none" stroke="#0006"/></svg>`;
  const box = (inner: string) => `<svg viewBox="0 0 30 22" class="flag" aria-hidden="true"><g stroke="none">${inner}</g><path d="M.5 .5h29v21h-29z" fill="none" stroke="#0006"/></svg>`;
  const r = (x: number, y: number, w: number, h: number, c: string) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${c}"/>`;
  const W = '#fff', R = '#d3202f', B = '#1747a6', Y = '#ffd200', K = '#111';
  const x = (c: string) => `<path d="M0 0L30 22M30 0L0 22" stroke="${c}" stroke-width="5"/>`;
  switch (flag) {
    // The answering pennant: tapering, with a blunt end.
    case 'AP': return draw('M.5 .5L29.5 6v10L.5 21.5z', [0, 6, 12, 18, 24].map((v, i) => `<path d="M${v} ${v / 5}L${v + 6} ${(v + 6) / 5}V${22 - (v + 6) / 5}L${v} ${22 - v / 5}z" fill="${i % 2 ? W : R}"/>`).join(''));
    case 'N': return box(r(0, 0, 30, 22, W) + Array.from({ length: 16 }, (_, i) => ((i + (i >> 2)) % 2 ? '' : r((i % 4) * 7.5, (i >> 2) * 5.5, 7.5, 5.5, B))).join(''));
    case 'X': return box(r(0, 0, 30, 22, W) + r(12, 0, 6, 22, B) + r(0, 8, 30, 6, B));
    case 'SUB1': return '<svg viewBox="0 0 30 22" class="flag" aria-hidden="true"><path d="M.5 .5L29.5 11L.5 21.5z" fill="#1747a6"/><path d="M4 6L18 11L4 16z" fill="#ffd200"/></svg>';
    case 'P': return box(r(0, 0, 30, 22, B) + r(9, 6, 12, 10, W));
    case 'I': return box(r(0, 0, 30, 22, Y) + `<circle cx="15" cy="11" r="6" fill="${K}"/>`);
    case 'Z': return box(`<path d="M0 0h30L15 11z" fill="${Y}"/><path d="M30 0v22L15 11z" fill="${B}"/><path d="M0 22h30L15 11z" fill="${R}"/><path d="M0 0v22L15 11z" fill="${K}"/>`);
    case 'U': return box(r(0, 0, 15, 11, R) + r(15, 0, 15, 11, W) + r(0, 11, 15, 11, W) + r(15, 11, 15, 11, R));
    case 'BLACK': return box(r(0, 0, 30, 22, K));
    // A swallowtail.
    case 'A': return draw('M.5 .5h29L22 11l7.5 10.5H.5z', r(0, 0, 14, 22, W) + `<path d="M14 0h16L22 11l8 11H14z" fill="${B}"/>`);
    case 'H': return box(r(0, 0, 15, 22, W) + r(15, 0, 15, 22, R));
    case 'L': return box(r(0, 0, 15, 11, Y) + r(15, 0, 15, 11, K) + r(0, 11, 15, 11, K) + r(15, 11, 15, 11, Y));
    case 'M': return box(r(0, 0, 30, 22, B) + x(W));
    case 'S': return box(r(0, 0, 30, 22, W) + r(8, 6, 14, 10, B));
    case 'C': return box(r(0, 0, 30, 22, B) + r(0, 4.4, 30, 13.2, W) + r(0, 8.8, 30, 4.4, R));
    case 'Y': return box(r(0, 0, 30, 22, Y) + '<path d="M-4 8L10 -6M-4 20L22 -6M-2 30L34 -6M10 30L36 4M22 30L36 16" stroke="#d3202f" stroke-width="4"/>');
    case 'ORANGE': return box(r(0, 0, 30, 22, '#ff7a00'));
    case 'BLUE': return box(r(0, 0, 30, 22, B));
    case 'YELLOW': return box(r(0, 0, 30, 22, Y));
    case 'RED': return box(r(0, 0, 30, 22, R));
    default: return box(r(0, 0, 30, 22, W) + `<text x="15" y="17.6" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="19" fill="${K}">${initial(name)}</text>`);
  }
}

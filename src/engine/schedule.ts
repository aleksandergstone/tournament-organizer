// Venue scheduling — assign matches to courts/tables/stations and time slots.
// Pure and deterministic: the same input always produces the same plan.
import { PLAYED } from './display';
import { Match, VenueResource } from './types';
import { isDormantReset } from './double';
import { playOrder } from './pairings';
import { t } from '../i18n';

export const DEFAULT_DURATION_MIN = 30;

export interface ScheduleEntry {
  matchId: string;
  resourceId: string | null;
  resourceName: string;
  start: string | null;
  end: string | null;
  durationMin: number;
}

export interface ScheduleConflict {
  kind: 'overlap' | 'unknown-resource' | 'entrant';
  resourceId: string;
  resourceName: string;
  matchIds: string[];
  start: string;
  end: string;
  message: string;
}

export interface SlotSuggestion {
  matchId: string;
  resourceId: string;
  resourceName: string;
  start: string;
  end: string;
  durationMin: number;
}

export function durationOf(m: Match, fallback = DEFAULT_DURATION_MIN): number {
  const d = m.durationMin;
  return typeof d === 'number' && d > 0 ? Math.round(d) : fallback;
}

export function endOf(start: string, durationMin: number): string {
  return new Date(new Date(start).getTime() + durationMin * 60_000).toISOString();
}

/** Matches that are scheduled (have a time) — regardless of status. */
export function scheduledMatches(matches: Match[]): Match[] {
  return matches.filter(m => !!m.scheduledAt && m.result.status !== 'bye'
    && ((!!m.homeId && !!m.awayId) || m.result.status === 'tbd'));
}

export function toEntries(matches: Match[], resources: VenueResource[]): ScheduleEntry[] {
  const byId = new Map(resources.map(r => [r.id, r]));
  return scheduledMatches(matches)
    .map(m => ({
      matchId: m.id,
      resourceId: m.resourceId ?? null,
      resourceName: m.resourceId ? byId.get(m.resourceId)?.name ?? '' : (m.venue ?? ''),
      start: m.scheduledAt ?? null,
      end: m.scheduledAt ? endOf(m.scheduledAt, durationOf(m)) : null,
      durationMin: durationOf(m),
    }))
    .sort((a, b) => (a.start! < b.start! ? -1 : a.start! > b.start! ? 1 : a.resourceName.localeCompare(b.resourceName)));
}


/**
 * Two matches on one place, one entrant in two matches, and places that are gone.
 * `names` labels the entrants in the message. Never throws.
 */
export function detectConflicts(matches: Match[], resources: VenueResource[], names?: Map<string, string>): ScheduleConflict[] {
  const byId = new Map(resources.map(r => [r.id, r]));
  const conflicts: ScheduleConflict[] = [];

  for (const e of toEntries(matches, resources)) {
    if (e.resourceId && !byId.has(e.resourceId)) {
      conflicts.push({
        kind: 'unknown-resource',
        resourceId: e.resourceId,
        resourceName: e.resourceName || t('sch.resourceGone'),
        matchIds: [e.matchId],
        start: e.start!, end: e.end!,
        message: t('engine.conflictUnknown', { place: e.resourceName || t('sch.resourceGonePhrase') }),
      });
    }
  }

  const grouped = new Map<string, ScheduleEntry[]>();
  for (const e of toEntries(matches, resources)) {
    if (!e.resourceId) continue;                 // unassigned: not a conflict
    const list = grouped.get(e.resourceId) ?? [];
    list.push(e);
    grouped.set(e.resourceId, list);
  }

  for (const [resourceId, list] of grouped) {
    const sorted = list.sort((a, b) => (a.start! < b.start! ? -1 : a.start! > b.start! ? 1 : 0));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1], cur = sorted[i];
      if (cur.start! < prev.end!) {
        conflicts.push({
          kind: 'overlap',
          resourceId,
          resourceName: prev.resourceName,
          matchIds: [prev.matchId, cur.matchId],
          start: cur.start!,
          end: prev.end!,
          message: t('sch.conflictOverlap', { place: prev.resourceName, from: fmtTime(cur.start!), to: fmtTime(prev.end!) }),
        });
      }
    }
  }
  const byEntrant = new Map<string, ScheduleEntry[]>();
  const matchOf = new Map(matches.map(m => [m.id, m]));
  for (const e of toEntries(matches, resources)) {
    const m = matchOf.get(e.matchId)!;
    for (const id of [m.homeId, m.awayId]) if (id) byEntrant.set(id, [...(byEntrant.get(id) ?? []), e]);
  }
  for (const [id, list] of byEntrant) {
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1], cur = list[i];
      if (cur.start! >= prev.end!) continue;
      conflicts.push({
        kind: 'entrant', resourceId: '', resourceName: '', matchIds: [prev.matchId, cur.matchId],
        start: cur.start!, end: prev.end!,
        message: t('sch.conflictEntrant', { name: names?.get(id) ?? t('common.unknown'), from: fmtTime(cur.start!), to: fmtTime(prev.end!) }),
      });
    }
  }
  return conflicts.sort((a, b) => (a.start < b.start ? -1 : a.message < b.message ? -1 : 1));
}

/**
 * Deterministic greedy planner: walks the not-yet-scheduled matches in playing
 * order and puts each on the earliest slot any place can offer. A place holds one
 * match at a time, nobody plays two at once, and a match waits for the ones its
 * players come from. Play stops at `dayEnd` and goes on the next day.
 */
export function suggestSlots(
  matches: Match[],
  resources: VenueResource[],
  opts: { dayStart: string; dayEnd?: string; slotMin?: number; defaultDurationMin?: number; matchIds?: string[] },
): SlotSuggestion[] {
  const slotMin = Math.max(5, opts.slotMin ?? 5);
  const fallback = opts.defaultDurationMin ?? DEFAULT_DURATION_MIN;
  const wanted = opts.matchIds ? new Set(opts.matchIds) : null;
  const base = new Date(opts.dayStart);
  if (Number.isNaN(base.getTime())) return [];

  const byId = new Map(matches.map(m => [m.id, m]));
  const feeders = (m: Match) => [m.bracket?.srcHome, m.bracket?.srcAway]
    .map(s => s?.w ?? s?.l).filter((id): id is string => !!id && byId.has(id));
  const depths = new Map<string, number>();
  const depth = (m: Match): number => {
    const known = depths.get(m.id);
    if (known !== undefined) return known;
    depths.set(m.id, 0); // a damaged file with a loop must not hang the app
    const d = Math.max(0, ...feeders(m).map(id => 1 + depth(byId.get(id)!)));
    depths.set(m.id, d);
    return d;
  };
  const queue = matches
    .filter(m => m.result.status !== 'bye' && !PLAYED.has(m.result.status) && !m.scheduledAt && !isDormantReset(m)
      && ((m.homeId && m.awayId) || m.result.status === 'tbd')
      && (!wanted || wanted.has(m.id)))
    .sort((a, b) => depth(a) - depth(b) || playOrder(a, b) || matches.indexOf(a) - matches.indexOf(b));

  type Span = { from: number; to: number };
  const busy = new Map<string, Span[]>();   // keyed by place id and by entrant id
  const ends = new Map<string, number>();
  const book = (m: Match, resourceId: string | null | undefined, span: Span) => {
    for (const key of [resourceId, m.homeId, m.awayId]) {
      if (key) busy.set(key, [...(busy.get(key) ?? []), span]);
    }
    ends.set(m.id, span.to);
  };
  for (const m of scheduledMatches(matches)) {
    const from = new Date(m.scheduledAt!).getTime();
    book(m, m.resourceId, { from, to: from + durationOf(m, fallback) * 60_000 });
  }

  // How long one day lasts, from the start time to the closing time.
  const [endH, endM] = (opts.dayEnd ?? '').split(':').map(Number);
  const closing = new Date(base); closing.setHours(endH, endM || 0, 0, 0);
  const dayMs = Number.isFinite(endH) && closing > base ? closing.getTime() - base.getTime() : Infinity;
  /** The first moment at or after `at` when a match of this length fits into a day. */
  const fitDay = (at: number, dur: number): number => {
    if (dayMs === Infinity || dur > dayMs) return at;
    for (let day = 0; day < 60; day++) {
      const start = new Date(base); start.setDate(start.getDate() + day);
      const t = Math.max(at, start.getTime());
      if (t + dur <= start.getTime() + dayMs) return t;
    }
    return at;
  };
  const step = slotMin * 60_000;
  const earliest = (m: Match, resourceId: string, dur: number): number => {
    const spans = [resourceId, m.homeId, m.awayId].flatMap(k => (k ? busy.get(k) ?? [] : []));
    let t = Math.max(base.getTime(), ...feeders(m).map(id => ends.get(id) ?? 0));
    for (let i = 0; i <= spans.length * 2 + 60; i++) {
      t = fitDay(base.getTime() + Math.ceil((t - base.getTime()) / step) * step, dur);
      const clash = spans.filter(b => t < b.to && t + dur > b.from);
      if (clash.length === 0) break;
      t = Math.max(...clash.map(b => b.to));
    }
    return t;
  };

  const out: SlotSuggestion[] = [];
  for (const m of queue) {
    const durationMin = durationOf(m, fallback);
    const own = resources.filter(r => r.id === m.resourceId);
    let best: { resource: VenueResource; from: number } | null = null;
    for (const resource of own.length ? own : resources) {
      const from = earliest(m, resource.id, durationMin * 60_000);
      if (!best || from < best.from) best = { resource, from };
    }
    if (!best) continue;
    const to = best.from + durationMin * 60_000;
    book(m, best.resource.id, { from: best.from, to });
    out.push({
      matchId: m.id, resourceId: best.resource.id, resourceName: best.resource.name,
      start: new Date(best.from).toISOString(), end: new Date(to).toISOString(), durationMin,
    });
  }
  return out;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

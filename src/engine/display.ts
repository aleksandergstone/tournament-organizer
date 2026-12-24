// Display Mode model — what a projector / hall screen should show right now.
// Pure: takes the current state, returns exactly what to render. No I/O, no timers.
import { Match, StandingRow } from './types';
import { isDormantReset } from './double';
import { playOrder } from './pairings';
import { t } from '../i18n';

export type DisplayStatus = 'live' | 'waiting' | 'complete';

export interface DisplayMatch {
  id: string;
  roundName: string;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
  status: Match['result']['status'];
  resource: string | null;
  startsAt: string | null;
}

export interface DisplayModel {
  tournamentName: string;
  status: DisplayStatus;
  statusLabel: string;
  current: DisplayMatch | null;
  next: DisplayMatch | null;
  top: StandingRow[];
  openCount: number;
  playedCount: number;
  totalCount: number;
  updatedAt: string;
}

const OPEN: ReadonlySet<Match['result']['status']> = new Set(['scheduled', 'unfinished', 'interrupted']);
export const PLAYED: ReadonlySet<Match['result']['status']> = new Set(['played', 'draw', 'walkover', 'overtime']);

/** How far the event is. A bye and an unneeded deciding final are not matches anyone plays. */
export function matchCounts(matches: Match[]): { total: number; played: number; open: number } {
  const real = matches.filter(m => m.result.status !== 'bye' && !isDormantReset(m));
  const played = real.filter(m => PLAYED.has(m.result.status)).length;
  return { total: real.length, played, open: real.length - played };
}

/** Open matches with both sides known, in "what happens next" order. */
export function upcomingOrder(matches: Match[]): Match[] {
  return matches
    .filter(m => OPEN.has(m.result.status) && m.homeId && m.awayId)
    .sort((a, b) => {
      const at = a.scheduledAt ?? '';
      const bt = b.scheduledAt ?? '';
      if (at && bt && at !== bt) return at < bt ? -1 : 1;
      if (at !== bt) return at ? -1 : 1;          // scheduled first, unscheduled after
      return playOrder(a, b) || (a.id < b.id ? -1 : 1);
    });
}

function toCard(m: Match, names: Map<string, string>): DisplayMatch {
  return {
    id: m.id,
    roundName: m.roundName,
    home: m.homeId ? names.get(m.homeId) ?? t('common.unknown') : t('common.tbd'),
    away: m.awayId ? names.get(m.awayId) ?? t('common.unknown') : t('common.tbd'),
    homeScore: m.result.homeScore,
    awayScore: m.result.awayScore,
    status: m.result.status,
    resource: m.venue ?? null,
    startsAt: m.scheduledAt ?? null,
  };
}

export function buildDisplay(input: {
  tournamentName: string;
  matches: Match[];
  names: Map<string, string>;
  standings: StandingRow[];
  updatedAt: string;
  topN?: number;
}): DisplayModel {
  const { matches, names, standings, updatedAt } = input;
  const order = upcomingOrder(matches);
  const playedCount = matches.filter(m => PLAYED.has(m.result.status)).length;
  const totalCount = matches.filter(m => (m.homeId && m.awayId) || (m.result.status === 'tbd' && !isDormantReset(m))).length;

  let status: DisplayStatus;
  let statusLabel: string;
  if (order.length > 0) {
    status = 'live';
    statusLabel = playedCount === 0 && order[0].result.status === 'scheduled' ? t('disp.statusUpNext') : t('disp.statusInProgress');
  } else if (totalCount > 0 && playedCount >= totalCount) {
    status = 'complete';
    statusLabel = t('disp.statusComplete');
  } else {
    status = 'waiting';
    statusLabel = t('disp.statusWaiting');
  }

  return {
    tournamentName: input.tournamentName || t('app.untitled'),
    status,
    statusLabel,
    current: order[0] ? toCard(order[0], names) : null,
    next: order[1] ? toCard(order[1], names) : null,
    top: standings.slice(0, input.topN ?? 5),
    openCount: order.length,
    playedCount,
    totalCount,
    updatedAt,
  };
}

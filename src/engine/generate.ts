import { duelFormat, SAILING_MODES } from './sailing-modes';
import { Group, Match, Participant, RuleSet } from './types';
import { mkMatch, nextPow2, orderParticipants } from './pairings';
import { t, type Dict } from '../i18n';

function tagRR(m: Match, groupId: string | null, kind: 'group' | 'league'): Match {
  m.bracket = { kind, manual: true };
  m.groupId = groupId;
  return m;
}

export function genRoundRobin(ps: Participant[], rules: RuleSet, groupId: string | null = null, groupName = ''): Match[] {
  const ordered = orderParticipants(ps.filter(p => p.active), rules);
  if (ordered.length < 2) return [];
  const list: (Participant | null)[] = [...ordered];
  // The missing opponent takes the fixed place, so everybody rests exactly once.
  if (list.length % 2 === 1) list.unshift(null);
  const n = list.length;
  const rounds = n - 1;
  const arr = [...list];
  const out: Match[] = [];
  const roundName = (no: number) => groupName ? `${groupName} ${t('round.r', { n: no })}` : t('round.n', { n: no });
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      const rn = roundName(r + 1);
      // The fixed player alternates and the rest follow their place in the circle,
      // so nobody hosts more than one match more than anyone else.
      const home = i === 0 ? r % 2 === 0 : i % 2 === 1;
      if (a && b) out.push(tagRR(mkMatch(r + 1, rn, home ? a.id : b.id, home ? b.id : a.id, groupId), groupId, groupId ? 'group' : 'league'));
      else out.push(tagRR(mkMatch(r + 1, rn, a ? a.id : null, b ? b.id : null, groupId), groupId, groupId ? 'group' : 'league'));
    }
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }
  if (rules.homeAway) {
    const second = out.filter(m => m.result.status !== 'bye').map(m =>
      tagRR(mkMatch(m.round + rounds, roundName(m.round + rounds), m.awayId, m.homeId, groupId), groupId, groupId ? 'group' : 'league'));
    out.push(...second);
  }
  return out;
}

export function splitGroups(ps: Participant[], groupCount: number, rules: RuleSet): Group[] {
  const active = orderParticipants(ps.filter(p => p.active), rules);
  const n = Math.max(1, groupCount);
  const groups: Group[] = Array.from({ length: n }, (_, i) => ({
    id: 'g' + i + '_' + Math.random().toString(36).slice(2, 6),
    name: t('round.group', { group: String.fromCharCode(65 + i) }),
    participantIds: [],
  }));
  active.forEach((p, i) => {
    let idx = i % n;
    if (rules.seeding === 'seeded') {
      const round = Math.floor(i / n);
      idx = round % 2 === 0 ? i % n : n - 1 - (i % n);
    }
    groups[idx].participantIds.push(p.id);
  });
  return groups;
}

export function genGroupsKnockout(ps: Participant[], rules: RuleSet): { groups: Group[]; matches: Match[] } {
  const groups = splitGroups(ps, Math.max(2, rules.groupCount ?? 2), rules);
  const byId = new Map(ps.map(p => [p.id, p]));
  const matches: Match[] = [];
  for (const g of groups) {
    const members = g.participantIds.map(id => byId.get(id)!).filter(Boolean);
    matches.push(...genRoundRobin(members, { ...rules, homeAway: false }, g.id, g.name));
  }
  return { groups, matches };
}

export function genLeague(ps: Participant[], rules: RuleSet): Match[] {
  return genRoundRobin(ps, { ...rules, homeAway: rules.homeAway ?? true }, null, '');
}

// ---- groups -> knockout progression (no manual re-entry) ----

export type QualifierMode = 'top' | 'wildcard';

export interface QualifierPick {
  participantId: string;
  fromGroupId: string;
  groupRank: number;   // 1-based within group
  points: number;
  diff: number;
  scored: number;
}

export interface QualifierOptions {
  perGroup: number;        // top N per group (0 = none, use wildcards only)
  wildcards?: number;      // best non-qualified across groups (default 0)
  mode?: QualifierMode;
}

// Deterministic qualifier selection from per-group standings.
// Order: group position first (all P1, then P2, ...), ties broken by the same
// RuleSet tiebreak order used for standings (points, diff, scored, seed, name
// via computeStandings rank). Wildcards: best runners-up across groups by
// (points, diff, scored, groupRank, name) — never by UI order.
export function pickQualifiers(
  groups: Group[],
  standingsByGroup: Map<string, import('./types').StandingRow[]>,
  opts: QualifierOptions,
): QualifierPick[] {
  const perGroup = Math.max(0, Math.floor(opts.perGroup));
  const wild = Math.max(0, Math.floor(opts.wildcards ?? 0));
  const out: QualifierPick[] = [];
  const taken = new Set<string>();
  for (const g of groups) {
    const st = standingsByGroup.get(g.id) ?? [];
    for (let i = 0; i < Math.min(perGroup, st.length); i++) {
      const row = st[i];
      out.push({ participantId: row.participantId, fromGroupId: g.id, groupRank: i + 1, points: row.points, diff: row.diff, scored: row.scored });
      taken.add(row.participantId);
    }
  }
  if (wild > 0) {
    const cands: QualifierPick[] = [];
    for (const g of groups) {
      const st = standingsByGroup.get(g.id) ?? [];
      for (let i = perGroup; i < st.length; i++) {
        const row = st[i];
        if (taken.has(row.participantId)) continue;
        cands.push({ participantId: row.participantId, fromGroupId: g.id, groupRank: i + 1, points: row.points, diff: row.diff, scored: row.scored });
      }
    }
    cands.sort((a, b) => b.points - a.points || b.diff - a.diff || b.scored - a.scored || a.groupRank - b.groupRank || (a.participantId < b.participantId ? -1 : 1));
    for (const c of cands.slice(0, wild)) { out.push(c); taken.add(c.participantId); }
  }
  return out;
}

// Seed qualifiers into a single-elim KO bracket: order all group winners first
// (by points/diff/scored), then runners-up, etc. The result is best first; the
// generator pairs top-vs-bottom, so group winners cannot meet in round 1.
export function seedKnockout(picks: QualifierPick[], participants: Participant[]): Participant[] {
  const byId = new Map(participants.map(p => [p.id, p]));
  const rankOf = new Map(picks.map(q => [q.participantId, q.groupRank]));
  const ptsOf = new Map(picks.map(q => [q.participantId, q.points]));
  const diffOf = new Map(picks.map(q => [q.participantId, q.diff]));
  const arr = picks.map(q => byId.get(q.participantId)!).filter(Boolean);
  arr.sort((a, b) =>
    (rankOf.get(a.id) ?? 99) - (rankOf.get(b.id) ?? 99) ||
    (ptsOf.get(b.id) ?? 0) - (ptsOf.get(a.id) ?? 0) ||
    (diffOf.get(b.id) ?? 0) - (diffOf.get(a.id) ?? 0) ||
    (a.seed ?? 9999) - (b.seed ?? 9999) ||
    a.name.localeCompare(b.name));
  // The bracket pairs seed i with seed size+1-i. Where that is a rematch from the
  // group stage, trade places with someone who finished in the same position.
  const groupOf = new Map(picks.map(q => [q.participantId, q.fromGroupId]));
  const sum = nextPow2(arr.length) - 1;
  const clash = (i: number) => {
    const j = sum - i;
    return !!arr[i] && !!arr[j] && groupOf.get(arr[i].id) === groupOf.get(arr[j].id);
  };
  for (let i = arr.length - 1; i > sum / 2; i--) {
    if (!clash(i)) continue;
    for (let k = arr.length - 1; k >= 0; k--) {
      if (k === i || rankOf.get(arr[k].id) !== rankOf.get(arr[i].id)) continue;
      [arr[i], arr[k]] = [arr[k], arr[i]];
      if (!clash(i) && !clash(k)) break;
      [arr[i], arr[k]] = [arr[k], arr[i]];
    }
  }
  return arr;
}

/** The dictionary key for a competition format, so callers can translate. */
export function formatKey(f: string): keyof Dict | null {
  const m: Record<string, keyof Dict> = {
    'single-elimination': 'format.single-elimination', 'double-elimination': 'format.double-elimination',
    'round-robin': 'format.round-robin', 'swiss': 'format.swiss',
    'groups-knockout': 'format.groups-knockout', 'league': 'format.league',
    'team-match': 'format.team-match', 'individual-match': 'format.individual-match',
    'custom': 'format.custom',
    'fleet-racing': 'format.fleet-racing', 'match-racing': 'format.match-racing', 'team-racing': 'format.team-racing',
    'knockout': 'format.knockout', 'group-stage-finals': 'format.group-stage-finals', 'flighted-racing': 'format.flighted-racing',
    'medal-race': 'format.medal-race', 'custom-regatta': 'format.custom-regatta',
  };
  return m[f] ?? null;
}

const POINT_TABLE_FORMATS: ReadonlySet<string> = new Set([
  'round-robin', 'league', 'swiss', 'groups-knockout', 'team-match', 'individual-match', 'custom',
]);

/**
 * Does a points table mean anything in this format? A knockout bracket is won by
 * being the last one standing, so ranking by points there would be noise — those
 * formats get the final result instead.
 */
export function hasPointTable(f: string): boolean {
  return POINT_TABLE_FORMATS.has(f);
}

/** Formats that end in a knockout bracket worth drawing. */
export function hasBracket(f: string): boolean {
  return f === 'single-elimination' || f === 'double-elimination' || f === 'groups-knockout';
}

/** The mode's name as it was chosen: a regatta of duels runs on an ordinary draw under its own name. */
export function describeEvent(tour: { format: string; discipline?: string | null }): string {
  const own = tour.discipline === 'sailing' ? SAILING_MODES.find(m => duelFormat(m.format) === tour.format) : undefined;
  return describeFormat(own?.format ?? tour.format);
}

export function describeFormat(f: string): string {
  const k = formatKey(f);
  return k ? t(k) : f;
}

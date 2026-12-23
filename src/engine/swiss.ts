import { Match, Participant } from './types';
import { mkMatch } from './pairings';
import { t } from '../i18n';

const UNPLAYED: ReadonlySet<string> = new Set(['scheduled', 'unfinished', 'interrupted', 'tbd']);

/**
 * Pairs the field top-down within score groups, upper half against lower half,
 * and backs out of any choice that would force a rematch further down.
 * Returns null when no rematch-free round was found within the search budget.
 */
function pairWithoutRematch(
  pool: Participant[], points: (id: string) => number, met: (a: string, b: string) => boolean,
): [Participant, Participant][] | null {
  // shortcut: 20 000 steps cover hundreds of players; past that the caller allows a rematch.
  let budget = 20_000;
  const solve = (rest: Participant[]): [Participant, Participant][] | null => {
    if (rest.length === 0) return [];
    if (--budget < 0) return null;
    const [p, ...others] = rest;
    const group = others.filter(q => points(q.id) === points(p.id));
    const lower = others.slice(group.length);
    // Opponent across the half first, then his neighbours, then the next score group.
    const half = Math.floor(group.length / 2);
    const candidates = [...group.slice(half), ...group.slice(0, half).reverse(), ...lower];
    for (const q of candidates) {
      if (met(p.id, q.id)) continue;
      const tail = solve(others.filter(x => x !== q));
      if (tail) return [[p, q], ...tail];
    }
    return null;
  };
  return solve(pool);
}

// Swiss pairing from live points. Deterministic: sort by (points desc, seed,
// name), then pair inside score groups without repeating an opponent. A rematch
// happens only when no other round exists. Byes go to the lowest-ranked player
// who has not yet had one.
export function swissPairings(
  ps: Participant[], matches: Match[], standings: Map<string, number>, round: number
): Match[] {
  const points = (id: string) => standings.get(id) ?? 0;
  const pairs = new Set<string>();
  const hadBye = new Set<string>();
  for (const m of matches) {
    if (m.result.status === 'bye' && (m.homeId ?? m.awayId)) hadBye.add((m.homeId ?? m.awayId)!);
    if (!m.homeId || !m.awayId || UNPLAYED.has(m.result.status)) continue;
    pairs.add(`${m.homeId}|${m.awayId}`).add(`${m.awayId}|${m.homeId}`);
  }
  const met = (a: string, b: string) => pairs.has(`${a}|${b}`);
  const sorted = ps.filter(p => p.active).sort((a, b) =>
    points(b.id) - points(a.id) || (a.seed ?? 9999) - (b.seed ?? 9999) || a.name.localeCompare(b.name));

  let bye: Participant | null = null;
  let paired: [Participant, Participant][] | null = null;
  if (sorted.length % 2 === 1) {
    const upward = [...sorted].reverse();
    const waiting = upward.filter(p => !hadBye.has(p.id));
    // The bye moves up one place when giving it to the last player would force a rematch.
    for (const candidate of waiting.length ? waiting : upward) {
      paired = pairWithoutRematch(sorted.filter(p => p !== candidate), points, met);
      if (paired) { bye = candidate; break; }
    }
    bye ??= waiting[0] ?? upward[0];
  }
  const pool = sorted.filter(p => p !== bye);
  paired ??= pairWithoutRematch(pool, points, met) ?? pairWithoutRematch(pool, points, () => false) ?? [];

  // Home advantage (or white) alternates instead of always going to the higher seed.
  const homeCount = (id: string) => matches.filter(m => m.homeId === id && m.awayId).length;
  const out = paired.map(([a, b]) => {
    const [home, away] = homeCount(a.id) > homeCount(b.id) ? [b, a] : [a, b];
    return mkMatch(round, t('round.swiss', { n: round }), home.id, away.id);
  });
  if (bye) out.push(mkMatch(round, t('round.swiss', { n: round }), bye.id, null));
  for (const m of out) m.bracket = { kind: 'swiss', manual: true };
  return out;
}

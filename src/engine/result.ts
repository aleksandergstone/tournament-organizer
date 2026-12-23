import { Match, MatchResult, MatchStatus, RuleSet } from './types';
import { t } from '../i18n';
import { validateMatch } from './validate';
import { recomputeBracket, stampVs } from './recompute';

// Single choke-point for ALL result edits (UI + tests + import).
// Returns { matches, issues } — never throws for user data.
// - validates (scores, walkover winner, draws allowed, elim draws rejected)
// - stamps occupant tag so recompute can detect stale downstream results
// - runs full deterministic bracket recompute (no stale links)
export interface EditSpec {
  homeScore?: number | null;
  awayScore?: number | null;
  status?: MatchStatus;
  walkoverWinnerId?: string | null;
  note?: string;
  clearScores?: boolean;
  /**
   * An explicit winner. Needed when the match is decided by periods rather than
   * by the aggregate score.
   */
  winnerId?: string | null;
  /** Per-set/period scores (used by live scoring). */
  sets?: { home: number; away: number }[];
}

export function recordResult(
  matches: Match[], matchId: string, spec: EditSpec, rules: RuleSet,
  opts?: { knockout?: boolean }
): { matches: Match[]; issues: string[] } {
  const m = matches.find(x => x.id === matchId);
  if (!m) return { matches, issues: [t('engine.matchNotFound')] };
  if (m.result.status === 'bye') {
    return { matches, issues: [t('engine.bye')] };
  }
  if (m.result.status === 'tbd' || !m.homeId || !m.awayId) {
    return { matches, issues: [t('engine.tbd')] };
  }
  let r: MatchResult = { ...m.result };
  if (spec.homeScore !== undefined) r.homeScore = spec.homeScore;
  if (spec.awayScore !== undefined) r.awayScore = spec.awayScore;
  if (spec.status !== undefined) r.status = spec.status;
  if (spec.walkoverWinnerId !== undefined) r.walkoverWinnerId = spec.walkoverWinnerId;
  if (spec.note !== undefined) r.note = spec.note;
  if (spec.clearScores || r.status === 'scheduled' || r.status === 'unfinished' || r.status === 'interrupted') {
    if (spec.homeScore === undefined) r.homeScore = null;
    if (spec.awayScore === undefined) r.awayScore = null;
    if (r.status === 'scheduled' || r.status === 'unfinished' || r.status === 'interrupted') r.winnerId = null;
    if (r.status === 'scheduled') { r.walkoverWinnerId = null; r.overtime = false; }
  }
  if (r.status === 'walkover') {
    const w = r.walkoverWinnerId ?? r.winnerId ?? m.homeId;
    r.walkoverWinnerId = w ?? null;
    r.winnerId = w ?? null;
  }
  if (r.status === 'played' || r.status === 'overtime' || r.status === 'draw') {
    const hs = r.homeScore ?? 0, as = r.awayScore ?? 0;
    const level = hs === as || r.status === 'draw';
    if (level && opts?.knockout) {
      // Somebody has to go through. A level score counts only together with the
      // side that won the shoot-out, the replay or the draw of lots.
      if (!spec.winnerId || (spec.winnerId !== m.homeId && spec.winnerId !== m.awayId)) {
        const rule = rules.allowDraws ? rules.drawResolution ?? 'none' : 'none';
        return { matches, issues: [rule === 'overtime' ? t('engine.drawOvertime') : rule === 'none' ? knockoutMsg(m.roundName) : t('engine.levelPick')] };
      }
      r.winnerId = spec.winnerId;
      if (r.status === 'draw') r.status = 'played';
    } else if (level) {
      if (!rules.allowDraws) return { matches, issues: [knockoutMsg(m.roundName)] };
      r.winnerId = null;
      r.status = 'draw';
    }
    else r.winnerId = spec.winnerId ?? (hs > as ? m.homeId : m.awayId);
    if (r.status === 'overtime') r.overtime = true;
  }
  if ((r.homeScore ?? 0) < 0 || (r.awayScore ?? 0) < 0)
    return { matches, issues: [t('engine.negativeScores')] };
  const probe: Match = { ...m, result: r };
  const v = validateMatch(probe);
  // knockout draws already handled above; surface remaining validation softly
  const hard = v.filter(i => i.field === 'score' || i.field === 'walkover');
  if (hard.length) return { matches, issues: hard.map(i => i.message) };
  r = stampVs(r, m.homeId, m.awayId);
  // Stamp the edit time: LAN sync resolves conflicting results by newest edit.
  const next = matches.map(x => (x.id === matchId
    ? { ...x, result: r, modifiedAt: new Date().toISOString() }
    : x));
  return { matches: recomputeBracket(next), issues: [] };
}

function knockoutMsg(roundName: string): string {
  return t('engine.noDraw', { round: roundName });
}

// Recompute helper for non-result structural changes (withdrawal, seeding,
// rules). Withdrawn occupants are ejected: any manual/unplayed match with a
// withdrawn side becomes walkover for the opponent; played history is kept.
export function applyWithdrawals(
  matches: Match[], withdrawnIds: Set<string>
): { matches: Match[]; changed: number } {
  let changed = 0;
  const next = matches.map(m => {
    if (withdrawnIds.size === 0 || !m.homeId || !m.awayId) return m;
    const w = m.homeId && withdrawnIds.has(m.homeId) ? m.homeId : m.awayId && withdrawnIds.has(m.awayId) ? m.awayId : null;
    if (!w) return m;
    if (m.result.status === 'bye' || m.result.status === 'played' || m.result.status === 'draw' || m.result.status === 'overtime' || m.result.status === 'walkover') return m; // automatic advances and history stand
    const survivor = m.homeId === w ? m.awayId : m.homeId;
    changed++;
    return {
      ...m,
      result: stampVs({
        homeScore: null, awayScore: null, winnerId: survivor,
        status: 'walkover', walkoverWinnerId: survivor,
        note: tagNote(m.result.note, 'withdrawal'),
      }, m.homeId, m.awayId),
    };
  });
  const result = recomputeBracket(next);
  // The walkover may have moved a withdrawn entrant into another match, such as
  // the losers' bracket, where the opponent goes through as well.
  if (changed === 0) return { matches: result, changed };
  const rest = applyWithdrawals(result, withdrawnIds);
  return { matches: rest.matches, changed: changed + rest.changed };
}

/** An entrant is back: the walkovers their withdrawal caused become matches to play again. */
export function undoWithdrawal(matches: Match[], id: string): Match[] {
  return recomputeBracket(matches.map(m => (
    m.result.status === 'walkover' && m.result.note?.includes('[withdrawal]')
      && (m.homeId === id || m.awayId === id) && m.result.winnerId !== id
      ? { ...m, result: { homeScore: null, awayScore: null, winnerId: null, status: 'scheduled' as const } }
      : m)));
}

function tagNote(note: string | undefined, tag: string): string {
  if (!note) return `[${tag}]`;
  return note.includes(tag) ? note : `${note} [${tag}]`;
}

import { t } from '../i18n';
import { Match, Participant, PlacesPlayed, RuleSet, SlotSource } from './types';
import { bracketPairs, mkMatch, nextPow2, orderParticipants, roundNameElim } from './pairings';
import { recomputeBracket } from './recompute';

export function genSingleElim(ps: Participant[], rules: RuleSet, opts?: { order?: 'given' }): { matches: Match[] } {
  // order:'given' keeps the caller's exact order (used by groups->knockout where
  // seedKnockout() already produced performance-based seeding).
  const active = ps.filter(p => p.active);
  const ordered = opts?.order === 'given' ? active : orderParticipants(active, rules);
  const n = ordered.length;
  if (n < 2) return { matches: [] };
  const size = nextPow2(n);
  const totalRounds = Math.log2(size);
  const matches: Match[] = [];
  const r1: Match[] = bracketPairs(ordered).map(([a, b]) => {
    const m = mkMatch(1, roundNameElim(1, totalRounds), a.id, b?.id ?? null);
    m.bracket = { kind: 'winners', manual: true, srcHome: { seed: a.id }, srcAway: { seed: b?.id ?? null }, eliminatedOnLoss: true };
    return m;
  });
  matches.push(...r1);
  let prev = r1;
  for (let r = 2; r <= totalRounds; r++) {
    const arr: Match[] = [];
    for (let i = 0; i < prev.length / 2; i++) {
      const m = mkMatch(r, roundNameElim(r, totalRounds), null, null);
      m.bracket = { kind: 'winners', eliminatedOnLoss: true, srcHome: { w: prev[i * 2].id }, srcAway: { w: prev[i * 2 + 1].id } };
      arr.push(m);
    }
    matches.push(...arr);
    prev = arr;
  }
  return { matches: setPlaceMatches(recomputeBracket(matches), rules.placesPlayed ?? 2) };
}

/**
 * Adds or removes the matches for third place and for places 5–8 of a single
 * elimination, also when it is already being played. Everything else, and the
 * matches for places that stay, keeps its results.
 */
export function setPlaceMatches(matches: Match[], played: PlacesPlayed): Match[] {
  const isPlace = (m: Match) => m.bracket?.kind === 'place';
  const tree = matches.filter(m => !m.groupId && !isPlace(m));
  const old = matches.filter(isPlace);
  const last = Math.max(...tree.map(m => m.round));
  // A free pass has no loser, so nobody comes from it.
  const losers = (round: number): SlotSource[] => tree.filter(m => m.round === round && m.result.status !== 'bye').map(m => ({ l: m.id }));
  const out: Match[] = [];
  const add = (round: number, name: string, srcHome: SlotSource, srcAway: SlotSource, place?: 3 | 5 | 7): Match => {
    const same = old.find(m => m.bracket!.place === place
      && JSON.stringify([m.bracket!.srcHome, m.bracket!.srcAway]) === JSON.stringify([srcHome, srcAway]));
    const m = same ?? mkMatch(round, name, null, null);
    if (!same) m.bracket = { kind: 'place', place, eliminatedOnLoss: true, srcHome, srcAway };
    out.push(m);
    return m;
  };
  if (played === 8) {
    const q = losers(last - 2);
    const semi = (a: SlotSource, b: SlotSource) => add(last - 1, t('round.places58'), a, b);
    const fifth = (a: SlotSource, b: SlotSource) => add(last, t('bracket.fifthPlace'), a, b, 5);
    if (q.length === 4) {
      const one = semi(q[0], q[1]), two = semi(q[2], q[3]);
      add(last, t('bracket.seventhPlace'), { l: one.id }, { l: two.id }, 7);
      fifth({ w: one.id }, { w: two.id });
    } else if (q.length === 3) fifth(q[0], { w: semi(q[1], q[2]).id }); // the loser of the other match is seventh
    else if (q.length === 2) fifth(q[0], q[1]);
  }
  const s = losers(last - 1);
  if (played >= 4 && s.length === 2) add(last, t('bracket.thirdPlace'), s[0], s[1], 3);
  const rest = matches.filter(m => !isPlace(m));
  const at = rest.findIndex(m => !m.groupId && m.round === last);
  return recomputeBracket([...rest.slice(0, at), ...out, ...rest.slice(at)]);
}

// Back-compat: full deterministic recompute from provenance links.
export function propagateSingleElim(matches: Match[]): Match[] {
  return recomputeBracket(matches);
}

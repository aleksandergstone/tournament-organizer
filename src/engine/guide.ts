// The first-tournament guide: which step the organizer is on, read from the
// project itself. Nothing is ticked off by hand, so the guide cannot claim a
// step that did not happen, and undoing one brings it back.
import type { Domain } from './model';
import type { Screen } from '../state/store';
import { matchCounts } from './display';
import { isFleetRegatta } from './sailing-modes';

export const GUIDE_STEPS = ['create', 'players', 'draw', 'result', 'done'] as const;
export type GuideStep = typeof GUIDE_STEPS[number];

/** Where each step happens. */
export const GUIDE_SCREEN: Record<Exclude<GuideStep, 'done'>, Screen> = {
  create: 'wizard', players: 'participants', draw: 'rules', result: 'matches',
};

/** `startedOn` is the project that was open when the guide began: the guide is about a new one. */
export function guideStep(d: Domain, startedOn: string, screen: Screen): GuideStep | null {
  if (screen === 'wizard' || d.tournament.id === startedOn) return screen === 'sailing-wizard' ? null : 'create';
  if (screen === 'sailing-wizard' || isFleetRegatta(d.tournament.format)) return null;
  if (d.matches.length) return matchCounts(d.matches).played ? 'done' : 'result';
  if (d.participants.filter(p => p.active).length < 2) return 'players';
  // With two in, the list is still open for more until the organizer moves on.
  return screen === 'participants' ? 'players' : 'draw';
}

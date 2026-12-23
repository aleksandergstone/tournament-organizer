// The kinds of regatta the app can run, and the rules each one starts with.
import type { Dict } from '../i18n';
import { DEFAULT_RULES, type CompetitionFormat, type RuleSet } from './types';

export interface SailingModeInfo {
  format: CompetitionFormat;
  /** What happens in it, in a sentence. */
  meaning: keyof Dict;
  /** The same with numbers. */
  example: keyof Dict;
}

export const SAILING_MODES: readonly SailingModeInfo[] = ([
  // The whole class on one start line, scored race by race.
  'fleet-racing', 'medal-race', 'flighted-racing', 'group-stage-finals', 'custom-regatta',
  // Two sides and one winner in every race.
  'match-racing', 'team-racing', 'round-robin', 'knockout',
] as const).map(format => ({
  format, meaning: `sailing.meaning.${format}` as keyof Dict, example: `sailing.example.${format}` as keyof Dict,
}));

/** A regatta of duels is an ordinary draw with two sides per race; this is the format that runs it. */
const DUELS: Partial<Record<string, CompetitionFormat>> = {
  'match-racing': 'individual-match', 'team-racing': 'team-match', 'round-robin': 'round-robin', knockout: 'single-elimination',
};
export function duelFormat(format: string): CompetitionFormat | null {
  return DUELS[format] ?? null;
}

/** Formats no other sport uses. Round robin is shared, so the format alone cannot tell. */
export function isSailingFormat(format: string): boolean {
  return format !== 'round-robin' && SAILING_MODES.some(m => m.format === format);
}
/** Scored race by race over boats, with its own screens. */
export function isFleetRegatta(format: string): boolean {
  return isSailingFormat(format) && !duelFormat(format);
}

export function regattaRules(format: CompetitionFormat): RuleSet {
  const base: RuleSet = {
    ...DEFAULT_RULES, allowDraws: false, drawResolution: 'none', winPoints: 1, drawPoints: 0, lossPoints: 0, walkoverWinnerPoints: 1, byePoints: 0,
  };
  if (duelFormat(format)) return base;
  const fleet: RuleSet = {
    ...base, scoringSystem: 'low-point', scheduledRaces: 6, minRacesForSeries: 1, useFlights: false, fixedGroups: false,
    discardProfile: { racesToQualify: 4, schedule: [[4, 1], [8, 2]] },
  };
  switch (format) {
    case 'medal-race': return { ...fleet, scheduledRaces: 8, medalRace: { enabled: true, qualifiedCount: 10, doublePoints: true, countsInSeries: true } };
    case 'flighted-racing': return { ...fleet, useFlights: true, groupCount: 2 };
    case 'group-stage-finals': return {
      ...fleet, scheduledRaces: 4, useFlights: true, fixedGroups: true, groupCount: 2, advancePerGroup: 4,
      medalRace: { enabled: true, qualifiedCount: 8, doublePoints: false, countsInSeries: false },
    };
    default: return fleet;
  }
}

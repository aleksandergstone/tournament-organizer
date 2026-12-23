import { AuditEntry, Group, Match, Participant, Tournament, VenueResource, nowIso, uid, BoatClass, Boat, Crew, RegattaOps, Flight, Race, SailingInstruction, NoticeOfRace, PublicDocument, SeriesStanding, SailingRegattaConfig, BoatHandicap, MatchRacePairing, TeamRaceMatch, TeamRacingTeam, GroupStageConfig, KnockoutConfig, GroupFinalsStanding } from './types';
// Optional `resources` (venue scheduling, added after v1.0) — old project files
// simply omit it; every consumer uses `resourcesOf(domain)`.
export interface Domain {
  tournament: Tournament;
  participants: Participant[];
  groups: Group[];
  matches: Match[];
  audit: AuditEntry[];
  resources?: VenueResource[];
  // Sailing-specific data (only present for sailing events)
  boatClasses?: BoatClass[];
  boats?: Boat[];
  crews?: Crew[];
  flights?: Flight[];
  races?: Race[];
  regatta?: RegattaOps;
  sailingConfig?: SailingRegattaConfig;
  sailingInstructions?: SailingInstruction[];
  noticeOfRace?: NoticeOfRace[];
  publicDocuments?: PublicDocument[];
  seriesStandings?: SeriesStanding[];
  // Extended sailing data for new formats
  boatHandicaps?: BoatHandicap[];
  matchRacePairings?: MatchRacePairing[];
  teamRaceMatches?: TeamRaceMatch[];
  teamRacingTeams?: TeamRacingTeam[];
  groupStageConfigs?: GroupStageConfig[];
  knockoutConfigs?: KnockoutConfig[];
  groupFinalsStandings?: GroupFinalsStanding[];
}
/** Everything a regatta adds to the project. One list, so no save path can forget a field. */
const SAILING_KEYS = [
  'boatClasses', 'boats', 'crews', 'flights', 'races', 'regatta', 'sailingConfig', 'sailingInstructions', 'noticeOfRace',
  'publicDocuments', 'seriesStandings', 'boatHandicaps', 'matchRacePairings', 'teamRaceMatches', 'teamRacingTeams',
  'groupStageConfigs', 'knockoutConfigs', 'groupFinalsStandings',
] as const satisfies readonly (keyof Domain)[];
export function sailingPart(d: Partial<Domain>): Partial<Domain> {
  return Object.fromEntries(SAILING_KEYS.filter(k => d[k] !== undefined).map(k => [k, d[k]]));
}
export function resourcesOf(d: { resources?: VenueResource[] }): VenueResource[] { return d.resources ?? []; }
export function blankTournament(): Tournament {
  return { id: uid('t'), name: '', sport: 'Football', individualOrTeam: 'team', format: 'single-elimination', participantCountExpected: null, dates: { start: null, end: null }, location: '', visibility: 'private',
  rules: { winPoints: 3, drawPoints: 1, lossPoints: 0, allowDraws: false, drawResolution: 'none', tiebreakOrder: ['points','wins','diff','scored','seed','name'], walkoverWinnerPoints: 3, overtimeAllowed: false, seeding: 'seeded', groupCount: 2, advancePerGroup: 2, homeAway: false, swissRounds: 5, byePoints: 3, customStage: 'pairings' },
  createdAt: nowIso(), updatedAt: nowIso(), archived: false };
}

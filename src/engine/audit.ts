// The history panel used to print the raw audit action, so a Polish or German
// organizer read `participant.add Anna` and `result.score-draft` in the middle of
// their own language. The action stays the machine key stored in the project
// file; this module is the one place that turns it into a sentence.
import { t, type Dict } from '../i18n';

/**
 * Every action the app writes, and the sentence that stands for it. A key that
 * is not here is still rendered — the raw action — so an old project file or a
 * new action can never leave a blank row.
 */
const ACTIONS: Record<string, keyof Dict> = {
  'project.created': 'audit.projectCreated',
  'project.opened-file': 'audit.projectOpened',
  'participant.add': 'audit.participantAdd',
  'participants.bulk': 'audit.participantBulk',
  'participant.bulk': 'audit.participantBulk',
  'participant.edit': 'audit.participantEdit',
  'participant.remove': 'audit.participantRemove',
  'rules.edit': 'audit.rulesEdit',
  'format.change': 'audit.formatChange',
  'bracket.places': 'audit.places',
  'structure.generate': 'audit.structureGenerate',
  'result.edit': 'audit.resultEdit',
  'result.score-draft': 'audit.resultDraft',
  'knockout.seeded': 'audit.knockoutSeeded',
  'knockout.seed': 'audit.knockoutSeeded',
  'resource.add': 'audit.placeAdd',
  'resource.remove': 'audit.placeRemove',
  'tournament.finished': 'audit.finished',
  'tournament.reopened': 'audit.reopened',
  'publicInfo.updated': 'audit.publicInfo',
  'event.updated': 'audit.event',
  'boat.add': 'audit.boatAdd',
  'boat.bulk': 'audit.boatBulk',
  'boat.edit': 'audit.boatEdit',
  'boat.remove': 'audit.boatRemove',
  'class.edit': 'audit.classEdit',
  'race.result': 'audit.raceResult',
  'race.clear': 'audit.raceClear',
  'race.add': 'audit.raceAdd',
  'race.cancel': 'audit.raceCancel',
  'race.restore': 'audit.raceRestore',
  'race.import': 'audit.raceImport',
  'race.finish': 'audit.raceFinish',
  'race.approve': 'audit.raceApprove',
  'race.official': 'audit.raceOfficial',
  'race.moved': 'audit.raceMoved',
  'protest.add': 'audit.protestAdd',
  'protest.received': 'audit.protestReceived',
  'protest.edit': 'audit.protestEdit',
  'protest.decided': 'audit.protestDecided',
  'notice.edit': 'audit.notice',
  'entry.received': 'audit.entryReceived',
  'entry.decided': 'audit.entryDecided',
  'desk.edit': 'audit.desk',
  'files.edit': 'audit.files',
  'lan.sync': 'audit.sync',
  'branding.updated': 'audit.branding',
};

export interface AuditLine {
  /** A sentence in the active language. */
  label: string;
  /** The argument, when the action had one — a name, a count, a pairing. */
  detail: string;
}

/**
 * `participant.add Anna` → { label: "Participant added: Anna", detail: "" }.
 * The action is split at the first space: the token is the machine key, the rest
 * is data, never prose.
 */
export function describeAudit(action: string, detail?: string): AuditLine {
  const space = action.indexOf(' ');
  const token = space > 0 ? action.slice(0, space) : action;
  const arg = space > 0 ? action.slice(space + 1).trim() : '';
  // What follows a schedule action is a match id, which says nothing to a reader.
  if (token.startsWith('schedule.')) return { label: t('sch.updated'), detail: '' };
  const key = ACTIONS[token];
  if (!key) return { label: action || detail || '', detail: detail ?? '' };
  // A leading number in the argument is a count, not a name.
  const looksLikeCount = /^\d+$/.test(arg);
  const named: Record<string, string> = looksLikeCount ? { n: arg } : { arg: arg || detail || '' };
  const label = t(key, named);
  const more = arg && !looksLikeCount ? arg : detail ?? '';
  // Said once: most sentences already carry the name.
  return { label, detail: label.includes(more) ? '' : more };
}

/** The action keys this module can explain — checked by the tests. */
export const KNOWN_AUDIT_ACTIONS: readonly string[] = Object.keys(ACTIONS);

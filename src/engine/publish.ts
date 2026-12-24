// Publishing a tournament to the public site.
//
// The snapshot built here is the *only* thing that leaves the device. Two rules
// shape it:
//
// 1. It carries finished numbers, not the model. Standings are computed by the
//    engine that owns the rules; the site is a renderer. That is why this file
//    calls computeStandings instead of re-deriving a table.
// 2. It carries only what a spectator may see. No tags, no audit log, nothing the
//    organizer does not already print on the match sheet.

import { computeStandings } from './standings';
import { describeEvent, hasBracket, hasPointTable } from './generate';
import { bracketParts, buildBracketTree } from './bracket-view';
import { matchCounts } from './display';
import type { BracketLink, PlacedNode } from './bracket-view';
import { brandingOf, DEFAULT_BRANDING, hasRegulation, isHexColor } from './branding';
import { safeHtml } from './html';
import type { Group, Match, Participant, Tournament, VenueResource } from './types';
import { disciplineOf, matchLabel, participantLabel, venueLabel } from './discipline';
import type { Domain } from './model';
import { boatLabel, raceName } from './regatta';
import { cellString, fmtDateFull, regattaSections, reportMeta, type ReportInput, type ReportKind } from './output';
import { approvedOnly, hourOf, isDuelRegatta, noticeNo, officePlan, opsOf, sideName } from './regatta-ops';
import type { NoticeKind, OfficePlan } from './committee';
import { getLocale, t } from '../i18n';

export type PublishVisibility = 'private' | 'unlisted' | 'public';

export interface PublicStanding {
  participantId: string; rank: number; played: number; wins: number;
  draws: number; losses: number; points: number; diff: number | null; scored: number | null;
}

export interface Snapshot {
  v: 1;
  slug: string;
  visibility: PublishVisibility;
  publishedAt: string;
  revision: number;
  event: {
    name: string;
    format: string;
    formatLabel: string;
    sport: string;
    discipline: string;
    disciplineLabel: string;
    dateStart: string | null;
    dateEnd: string | null;
    venue: string | null;
    description: string;
    organizer: string | null;
    /** A small, publishable logo. Omitted rather than invented — see buildSnapshot. */
    logoUrl?: string | null;
    /** The zone of this device: start times travel in UTC and mean the clock at the venue. */
    timeZone?: string;
    /** The organizer's own language, so the public page can speak it. */
    locale?: string;
    /** What the organizer put in Branding, published so the page looks like theirs. */
    branding?: {
      title?: string;
      subtitle?: string;
      edition?: string;
      note?: string;
      accent?: string;
      accent2?: string;
    } | null;
    /** The rules of the event, as safe HTML. */
    regulation?: { title: string; body: string } | null;
    files?: { id: string; title: string; size: number }[];
    /** The logo once more as a JPEG, which is what a PDF can hold. */
    logoJpeg?: string | null;
    /** How the organizer's own printouts look, so the PDFs of the page look the same. */
    sheet?: Sheet;
  };
  terms: { match: string; participant: string; place: string; score: string };
  counts: { participants: number; matches: number; played: number; open: number };
  participants: { id: string; name: string; seed: number | null; active: boolean }[];
  standings: PublicStanding[] | null;
  groups: { id: string; name: string }[];
  matches: {
    id: string; round: number; roundName: string; groupId: string | null;
    homeId: string | null; awayId: string | null; homeName: string; awayName: string;
    homeScore: number | null; awayScore: number | null; winnerId: string | null; status: string;
    scheduledAt: string | null; venue: string | null; durationMin: number | null;
  }[];
  /** The drawn bracket, in the parts it is read as. Empty when the format has none. */
  brackets: { title: string; nodes: PlacedNode[]; links: BracketLink[]; rounds: { round: number; name: string }[]; width: number; height: number }[];
  /** Fleet races: finished tables, because there are no matches to publish. */
  regatta: { standings: PublicTable[]; results: PublicTable[]; next: string | null; note: string;
    entries: PublicTable[]; plan: OfficePlan; protests: PublicTable | null; notices: PublicNotice[]; entryForm: EntryForm | null } | null;
  /** The committee's side of a regatta of duels, whose results are ordinary matches. */
  office: { plan: OfficePlan; protests: PublicTable | null; notices: PublicNotice[] } | null;
}
export interface PublicNotice { no: number; at: string; title: string; text: string; kind: NoticeKind }
/** Entries through the page. Absent = closed. */
export interface EntryForm { until: string; classes: { id: string; name: string; crew: number }[]; categories: string[] }

export interface Sheet {
  titles: { standings: string; matches: string; participants?: string };
  context: string; note: string; footer: string; placement: string;
  colors: { accent: string; accent2: string; ink: string; muted: string; line: string; surface: string; background: string };
}
function sheetOf(input: ReportInput): Sheet {
  const m = reportMeta(input, 'standings');
  return {
    titles: { standings: m.kindLabel, matches: reportMeta(input, 'matches').kindLabel, ...(input.regatta ? { participants: reportMeta(input, 'groups').kindLabel } : {}) },
    context: m.contextLine, note: m.headerNote, footer: [m.footer, m.generatedLine].filter(Boolean).join('  ·  '), placement: m.logoPlacement,
    colors: { accent: m.accent1, accent2: m.accent2, ink: m.ink, muted: m.muted, line: m.line, surface: m.surface, background: m.background },
  };
}

export interface PublicTable { title: string; group?: string; note?: string; columns: { label: string; right?: boolean; rank?: boolean; bold?: boolean }[]; rows: string[][] }


/**
 * The organizer's own wording, ready to travel.
 *
 * Only the fields a public page can show, and only when they are filled in: an
 * absent title is better than a page repeating the event's own name twice. The logo
 * is deliberately left out — it is a data URL, and it is handled (and shrunk) by
 * the caller instead.
 */
function publishableBranding(raw: Tournament['branding']): {
  title?: string; subtitle?: string; edition?: string; note?: string; accent?: string; accent2?: string;
} | null {
  const b = brandingOf({ name: '', branding: raw });
  const out: { title?: string; subtitle?: string; edition?: string; note?: string; accent?: string; accent2?: string } = {};
  const put = (key: 'title' | 'subtitle' | 'edition' | 'note', value: string) => {
    if (value.trim()) out[key] = value.trim();
  };
  put('title', b.eventTitle);
  put('subtitle', b.subtitle);
  put('edition', b.edition);
  put('note', b.headerNote || b.footerNote);
  // Only an accent the organizer actually chose. The default colour is the app's
  // own, and publishing it to everybody would put a mark on the page of an event
  // that never asked for one.
  if (isHexColor(b.accent1) && b.accent1 !== DEFAULT_BRANDING.accent1) out.accent = b.accent1;
  if (isHexColor(b.accent2) && b.accent2 !== DEFAULT_BRANDING.accent2) out.accent2 = b.accent2;
  return Object.keys(out).length > 0 ? out : null;
}

export interface BuildInput {
  tournament: Tournament;
  participants: Participant[];
  matches: Match[];
  groups?: Group[];
  resources?: VenueResource[];
  /** The whole project, for a fleet regatta only. */
  regatta?: Domain;
  /** The whole project of any event; read only when it is a regatta of duels. */
  office?: Domain;
  slug: string;
  visibility: PublishVisibility;
  revision: number;
  /** One line shown to the public. Empty is fine; nothing is invented. */
  description?: string;
  organizer?: string | null;
  /**
   * A logo small enough to travel with every publish.
   *
   * The Branding screen holds a full-size image; sending that on every update
   * would multiply the payload for a picture that is displayed at 64 pixels.
   * The caller shrinks it (see logoForPublish) and this only carries the result.
   */
  logoJpeg?: string | null;
  logoUrl?: string | null;
}

// Cuts the description to what a meta tag can hold, at a word boundary.
//
// The site would truncate it anyway; doing it here means what the organizer typed
// and what a visitor reads end up the same sentence, rather than the same text
// cut differently in two places.
function publicDescription(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= 400) return trimmed;
  // The ellipsis is part of the limit, not an addition to it: the site rejects a
  // longer description outright, so "400 plus a character" is a broken publish.
  const cut = trimmed.slice(0, 399);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 200 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Pictures are dropped from a very heavy text: the site stores a limited amount per event. */
function publicRegulation(raw: Tournament['branding']): { title: string; body: string } | null {
  const b = brandingOf({ name: '', branding: raw });
  if (!hasRegulation(b)) return null;
  const html = safeHtml(b.regulation.body);
  const body = html.length > 600_000 ? html.replace(/<img[^>]*>/gi, '') : html;
  return { title: b.regulation.title || t('doc.regulation'), body: body.slice(0, 600_000) };
}

const publicNotices = (d: Domain): PublicNotice[] => opsOf(d).notices.map(({ at, title, text, kind }, i, all) => ({ no: noticeNo(all, i), at, title, text, kind: kind ?? 'notice' }));
function entryForm(d: Domain): EntryForm | null {
  const ops = opsOf(d);
  if (!ops.entryOpen) return null;
  return { until: ops.entryUntil, classes: (d.boatClasses ?? []).map(c => ({ id: c.id, name: c.name, crew: Math.max(1, c.crewSize ?? 1) })), categories: ops.categories };
}

function regattaTables(d: Domain, kind: ReportKind): PublicTable[] {
  return regattaSections(d, kind).map(s => ({
    title: s.title,
    ...(s.group ? { group: s.group } : {}), ...(s.sub ? { note: s.sub } : {}),
    columns: (s.columns ?? []).map((c, i) => ({
      label: c.label, ...(c.align === 'right' ? { right: true } : {}), ...(i === 0 && c.label === t('sail.place') ? { rank: true } : {}),
      ...(c.label === t('sail.sailNumber') ? { bold: true } : {}),
    })),
    rows: (s.rows ?? []).map(r => r.map(cellString)),
  }));
}

/** Protests as anyone may read them: who, which race, when, and what was decided. Never the description or a contact. */
function publicProtests(d: Domain): PublicTable | null {
  const list = opsOf(d).protests;
  if (!list.length) return null;
  const boat = (id: string | null) => d.boats?.find(x => x.id === id)?.sailNumber || sideName(d, id);
  const races = new Map(officePlan(d).races.map(r => [r.id, r.name]));
  return {
    title: t('prot.title'),
    columns: ['#', t('prot.race'), t('prot.by'), t('prot.against'), t('prot.hearing'), t('common.status')].map(label => ({ label })),
    rows: list.map(p => {
      return [
        String(p.no), races.get(p.raceId ?? '') ?? '', boat(p.boatId) || t('prot.committee'), boat(p.againstId),
        p.hearingAt ? [fmtDateFull(p.hearingAt), hourOf(p.hearingAt), p.room].filter(Boolean).join(', ') : '',
        p.status === 'decided' && p.outcome ? t(`prot.outcome.${p.outcome}`) : t(`prot.status.${p.status}`),
      ];
    }),
  };
}

export function buildSnapshot(input: BuildInput): Snapshot {
  const { tournament, participants, matches, groups = [], resources = [] } = input;
  const names = new Map(participants.map(p => [p.id, p.name]));
  const resourceName = new Map(resources.map(r => [r.id, r.name]));
  const fleet = input.regatta && approvedOnly(input.regatta);
  const boats = fleet?.boats ?? [];
  const races = (fleet?.races ?? []).filter(r => r.status !== 'cancelled');
  const sailed = races.filter(r => r.status === 'finished').length;
  // A finish waiting for approval is sailed all the same.
  const nextRace = races.find(r => r.status !== 'finished' && r.committee?.state !== 'waiting');
  const counts = fleet
    ? { total: races.length, played: sailed, open: races.length - sailed }
    : matchCounts(matches);
  // Swiss rounds are paired one at a time. Without the rounds still to come, the
  // page would call the event finished after every round.
  if (tournament.format === 'swiss' && matches.length > 0) {
    const left = (tournament.rules.swissRounds ?? 5) - Math.max(...matches.map(m => m.round));
    const more = Math.max(0, left) * Math.floor(participants.filter(p => p.active).length / 2);
    counts.total += more;
    counts.open += more;
  }

  // A format with no table publishes `standings: null`, and the site then hides
  // the standings page entirely rather than showing an empty one.
  const table = hasPointTable(tournament.format)
    ? computeStandings(participants, matches, tournament.rules)
    : null;

  const venueOf = (m: Match) =>
    (m.resourceId ? resourceName.get(m.resourceId) : null) ?? m.venue ?? null;

  return {
    v: 1,
    slug: input.slug,
    visibility: input.visibility,
    publishedAt: new Date().toISOString(),
    revision: input.revision,
    event: {
      // The title from Branding is the event's name everywhere outside the app.
      name: brandingOf(tournament).eventTitle || t('app.untitled'),
      format: tournament.format,
      formatLabel: describeEvent(tournament),
      sport: tournament.sport,
      discipline: disciplineOf(tournament).id,
      disciplineLabel: (() => {
        const d = disciplineOf(tournament);
        return d.id === 'generic' ? '' : t(d.label);
      })(),
      dateStart: tournament.dates.start ?? null,
      dateEnd: tournament.dates.end ?? null,
      venue: tournament.location ?? null,
      description: publicDescription(input.description ?? ''),
      organizer: (input.organizer ?? '').trim() || null,
      // A logo the organizer already chose, shrunk by the caller. Publishing it
      // gives the public page something to show and the share card an image;
      // without one the page simply has neither, and invents neither.
      logoUrl: input.logoUrl ?? null,
      logoJpeg: input.logoJpeg ?? null,
      sheet: sheetOf({ tournament, participants, groups, matches, regatta: input.regatta, generatedAt: new Date().toISOString() }),
      // The language the organizer works in. The site writes its own sentences in
      // it, which is why a Polish organizer's page is not half-translated.
      locale: getLocale(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      branding: publishableBranding(tournament.branding),
      regulation: publicRegulation(tournament.branding),
      files: (tournament.files ?? []).map(({ id, title, size }) => ({ id, title, size })),
    },
    // The vocabulary is resolved here, in the organizer's language, and the site
    // renders it verbatim. That is what keeps a regatta page saying "Race".
    terms: {
      match: matchLabel(tournament),
      participant: participantLabel(tournament),
      place: venueLabel(tournament),
      score: t('common.score'),
    },
    counts: {
      participants: fleet ? boats.filter(b => b.active).length : participants.length,
      matches: counts.total,
      played: counts.played,
      open: counts.open,
    },
    participants: fleet ? boats.map(b => ({ id: b.id, name: boatLabel(b), seed: null, active: b.active })) : participants.map(p => ({
      id: p.id, name: p.name, seed: p.seed ?? null, active: p.active,
    })),
    standings: table
      ? table.map(r => ({
        participantId: r.participantId,
        rank: r.rank,
        played: r.played,
        wins: r.wins,
        draws: r.draws,
        losses: r.losses,
        points: r.points,
        diff: typeof r.diff === 'number' ? r.diff : null,
        scored: typeof r.scored === 'number' ? r.scored : null,
      }))
      : null,
    groups: groups.map(g => ({ id: g.id, name: g.name })),
    matches: matches.map(m => ({
      id: m.id,
      round: m.round,
      roundName: m.roundName,
      groupId: m.groupId ?? null,
      homeId: m.homeId ?? null,
      awayId: m.awayId ?? null,
      // Names resolved here so the site never joins tables itself.
      homeName: m.homeId ? names.get(m.homeId) ?? '' : '',
      awayName: m.awayId ? names.get(m.awayId) ?? '' : '',
      homeScore: m.result.homeScore,
      awayScore: m.result.awayScore,
      winnerId: m.result.walkoverWinnerId ?? m.result.winnerId,
      status: m.result.status,
      scheduledAt: m.scheduledAt ?? null,
      venue: venueOf(m),
      durationMin: m.durationMin ?? null,
    })),
    brackets: hasBracket(tournament.format) ? bracketParts(matches).map(p => {
      const { nodes, links, rounds, width, height } = buildBracketTree(p.matches, id => (id ? names.get(id) ?? '—' : '—'), {
        emptyLabel: '—', byeLabel: t('status.bye'), roundName: n => t('round.n', { n }),
      });
      return { title: t(`bracket.${p.key}`), nodes, links, rounds, width, height };
    }) : [],
    regatta: fleet ? {
      standings: regattaTables(fleet, 'standings'),
      results: regattaTables(fleet, 'matches'),
      entries: regattaTables(fleet, 'groups').filter(x => x.columns.length === 3),
      plan: officePlan(input.regatta!),
      protests: publicProtests(fleet),
      notices: publicNotices(fleet), entryForm: entryForm(fleet),
      next: nextRace ? raceName(fleet, nextRace) : null,
      note: t('sail.legend'),
    } : null,
    office: input.office && isDuelRegatta(input.office) ? { plan: officePlan(input.office), protests: publicProtests(input.office), notices: publicNotices(input.office) } : null,
  };
}

/** The public URL of a tournament, or '' when it is not published. */
export function publicUrl(endpoint: string, slug: string): string {
  const base = endpoint.trim().replace(/\/+$/, '');
  return slug ? `${base}/${slug}` : '';
}
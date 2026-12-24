// What the hall screen turns through: the same content as the event's public page,
// built from the same snapshot, so the two can never tell spectators different things.
// Pure: takes the current state, returns what to draw. No I/O, no timers.
import type { PublicTable, Snapshot } from './publish';
import { programme, protestTimes, upcomingRaces, type OfficePlan, type OfficeState, type RaceState } from './committee';
import { PLAYED } from './display';
import { fmtDateFull } from './output';
import { num, t } from '../i18n';

export interface Section { title?: string; note?: string; table?: PublicTable; text?: string; html?: string; bracket?: Snapshot['brackets'][number] }
export interface Slide {
  key: string;
  /** Slides with the same tab share one button. */
  tab: string;
  sections: Section[];
  /** Opened by hand only: too long to turn through on its own. */
  manual?: boolean;
}

const two = (n: number): string => String(n).padStart(2, '0');
export function clock(at: string | number, seconds = false): string {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`;
}
const dayName = (day: string): string => fmtDateFull(`${day}T12:00:00`);
const col = (label: string, right = false) => ({ label, ...(right ? { right } : {}) });

/** When a race begins: the hour of its warning signal, or what it waits for. */
export function whenText(plan: OfficePlan, s: RaceState): string {
  const start = s.startAt ?? s.start;
  if (start) return clock(Date.parse(start) - plan.signals[0] * 60_000);
  return t(!s.day ? 'sched.toCome' : s.race.after === 'start' ? 'sched.start' : 'sched.finish');
}

/** The next few starts, as the public page lists them. */
export function nextStarts(state: OfficeState, now: number, today: string): RaceState[] {
  return upcomingRaces(state).filter(s => s.stage === 'postponed' || (s.start ? Date.parse(s.start) > now - 3_600_000 : s.day >= today)).slice(0, 4);
}

/** A finish as it stands on the water. Boats after the time limit are DNF, whatever their place. */
export function finishRows(plan: OfficePlan, s: RaceState): string[][] {
  const row = (place: string, id: string | null, last: string) => {
    const b = plan.boats.find(x => x.id === id);
    return [place, b?.sail || '–', b?.crew ?? '', last];
  };
  const scored = (id: string | null) => !!s.codes[id ?? ''];
  return [
    ...s.finishes.filter(f => !f.late && !scored(f.boatId)).map((f, i) => row(String(i + 1), f.boatId, clock(f.at, true))),
    ...s.finishes.filter(f => f.late && !scored(f.boatId)).map(f => row('', f.boatId, 'DNF')),
    ...Object.entries(s.codes).map(([id, code]) => row('', id, code)),
  ];
}

const finishColumns = () => [{ label: '#' }, { label: t('sail.sailNumber'), bold: true }, { label: t('sail.crew') }, { label: t('common.time'), right: true }];
export const finishTable = (plan: OfficePlan, s: RaceState): PublicTable => ({ title: s.race.name, columns: finishColumns(), rows: finishRows(plan, s) });

/** Races of a class with boats already in that the organizer has not approved yet, newest first. */
function unofficial(plan: OfficePlan, state: OfficeState): (PublicTable & { group: string })[] {
  return state.races.filter(s => (s.stage === 'running' || s.stage === 'closed') && !s.race.done)
    .sort((a, b) => Date.parse(b.startAt ?? '') - Date.parse(a.startAt ?? '') || 0)
    .map(s => ({ ...finishTable(plan, s), // With one class the app leaves the group out of its tables.
      group: plan.classes.length < 2 ? '' : plan.classes.find(c => c.id === s.race.classId)?.name ?? '' }))
    .filter(x => x.rows.length);
}

function matchTable(s: Snapshot, list: Snapshot['matches']): PublicTable {
  return {
    title: '',
    columns: [col(t('common.round')), col(t('common.home')), col(s.terms.score), col(t('common.away')), col(t('common.status')), col(t('common.time')), col(s.terms.place)],
    rows: list.map(m => [m.roundName, m.homeName || '–', m.homeScore === null || m.awayScore === null ? '–' : `${num(m.homeScore)}:${num(m.awayScore)}`, m.awayName || '–',
      t(`status.${m.status}` as 'status.played'), m.scheduledAt ? `${fmtDateFull(m.scheduledAt)}, ${clock(m.scheduledAt)}` : '', m.venue ?? '']),
  };
}

const tables = (list: PublicTable[]): Section[] => list.map(x => ({ title: x.title, note: x.note, table: x }));

function scheduleSections(plan: OfficePlan, state: OfficeState): Section[] {
  const days = new Map<string, RaceState[]>();
  for (const s of programme(state)) { const d = s.day ? dayName(s.day) : t('sched.toCome'); days.set(d, [...(days.get(d) ?? []), s]); }
  return [...days].map(([title, races]) => ({ title, table: {
    title, columns: [col(t('sched.warning')), col(t('prot.race')), col(t('common.status'))],
    rows: races.flatMap(s => [
      ...(plan.breaks ?? []).filter(b => b.raceId === s.race.id).map(b => ['', b.label || t('sched.break'), '']),
      [whenText(plan, s), s.race.name, `${t(s.race.done ? 'stage.official' : `office.stage.${s.stage}`)}${s.startAt ? `, ${t('water.started', { time: clock(s.startAt) })}` : ''}`],
    ]),
  } }));
}

function boardSections(plan: OfficePlan, state: OfficeState, office: Pick<NonNullable<Snapshot['office']>, 'notices' | 'protests'>): Section[] {
  const taken = new Set(plan.taken ?? []);
  const notices = [...state.notices.filter(n => !taken.has(n.id)).map(n => ({ ...n, no: 0 })), ...office.notices].sort((a, b) => b.at.localeCompare(a.at));
  const times = protestTimes(plan, state).sort((a, b) => b.day.localeCompare(a.day));
  return [
    ...notices.map(n => ({ title: `${n.no ? `${t('board.no', { n: n.no })} ` : ''}${n.title}`, note: `${t(`board.kind.${n.kind ?? 'notice'}`)}, ${fmtDateFull(n.at)}, ${clock(n.at)}`, text: n.text })),
    ...(times.length ? [{ title: t('board.protestTime'), text: times.map(x => t('board.until', { cls: plan.classes.find(c => c.id === x.classId)?.name ?? '', day: dayName(x.day), time: clock(x.until) })).join('\n') }] : []),
    ...(office.protests ? [{ title: office.protests.title, table: office.protests }] : []),
  ];
}

/** Every page of the public site that has something to show, one slide per class where there are several. */
export function displaySlides(s: Snapshot, state: OfficeState | null, podium: { place: string; name: string }[] = []): Slide[] {
  const out: Slide[] = [];
  const add = (key: string, tab: string, sections: Section[], manual = false) => { if (sections.length) out.push({ key, tab, sections, ...(manual ? { manual } : {}) }); };
  const r = s.regatta, office = r ?? s.office;
  const groupOf = (x: PublicTable) => x.group ?? '';
  const perClass = (list: PublicTable[]) => [...new Set(list.map(groupOf))].map(g => [g, list.filter(x => groupOf(x) === g)] as const);

  if (r) {
    for (const [g, list] of perClass(r.standings.filter(x => x.columns.length))) add(`standings:${g}`, t('nav.standings'), [...tables(list), { note: r.note }]);
    const first = state ? unofficial(r.plan, state) : [];
    for (const g of new Set([...first, ...r.results].map(groupOf))) add(`last:${g}`, t('nav.results'), [
      ...first.filter(x => x.group === g).map(x => ({ title: `${x.title}: ${t('water.results')}`, note: t('water.unofficial'), table: x })),
      ...tables(r.results.filter(x => groupOf(x) === g).slice(-1)),
    ]);
  } else {
    const name = new Map(s.participants.map(p => [p.id, p.name]));
    if (s.standings?.length) {
      const scored = s.standings.some(x => x.scored !== null);
      add('standings', t('nav.standings'), [{ table: {
        title: '', columns: [col(t('common.place')), col(t('st.colWho')), col(t('st.colPlayed'), true), col(t('st.colWins'), true), col(t('st.colDraws'), true), col(t('st.colLosses'), true), col(t('st.colPts'), true), col(t('st.colDiff'), true), ...(scored ? [col(t('st.colScored'), true)] : [])],
        rows: s.standings.map(x => [String(x.rank), name.get(x.participantId) ?? '–', ...[x.played, x.wins, x.draws, x.losses, x.points].map(num), x.diff === null ? '' : `${x.diff > 0 ? '+' : ''}${num(x.diff)}`, ...(scored ? [x.scored === null ? '' : num(x.scored)] : [])]),
      } }]);
    }
    if (podium.length) add('podium', t('st.finalTitle'), [{ table: { title: '', columns: [col(t('common.place')), col(t('st.colWho'))], rows: podium.map(p => [p.place, p.name]) } }]);
    s.brackets.forEach((b, i) => add(`bracket:${i}`, t('nav.bracket'), [{ title: s.brackets.length > 1 ? b.title : '', bracket: b }]));
    const played = s.matches.filter(m => PLAYED.has(m.status as 'played')).reverse();
    add('results', t('nav.results'), played.length ? [{ table: matchTable(s, played.slice(0, 10)) }] : []);
    const planned = s.matches.filter(m => m.scheduledAt).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
    add('schedule', t('nav.schedule'), planned.length ? [{ table: matchTable(s, planned) }] : []);
  }
  if (office && state) {
    if (r) add('schedule', t('nav.raceSchedule'), scheduleSections(office.plan, state));
    add('board', t('board.title'), boardSections(office.plan, state, office));
  }
  if (r) {
    for (const [g, list] of perClass(r.entries)) add(`entries:${g}`, t('sail.boats'), tables(list));
    for (const [g, list] of perClass(r.results)) if (list.length > 1) add(`results:${g}`, t('disp.allRaces'), tables([...list].reverse()), true);
  } else {
    const who = s.participants.filter(p => p.active).sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999));
    add('participants', t('nav.participants'), who.length ? [{ text: who.map(p => (p.seed ? `${p.seed}. ${p.name}` : p.name)).join('\n') }] : []);
    const rounds = [...new Set(s.matches.map(m => m.roundName))];
    if (s.matches.length > 10) add('all', t('disp.allMatches'), rounds.map(name => ({ title: name, table: matchTable(s, s.matches.filter(m => m.roundName === name)) })), true);
  }
  const rules = s.event.regulation;
  const files = s.event.files ?? [];
  add('regulation', t('nav.regulation'), [
    ...(files.length ? [{ title: t('board.files'), text: files.map(f => f.title).join('\n') }] : []),
    ...(rules ? [{ title: rules.title, html: rules.body }] : []),
  ], true);
  return out;
}

/** The slide that comes on by itself after this one. */
export function nextSlide(slides: Slide[], key: string): string {
  const turning = slides.filter(x => !x.manual);
  if (!turning.length) return slides[0]?.key ?? '';
  const from = slides.findIndex(x => x.key === key);
  return (slides.slice(from + 1).find(x => !x.manual) ?? turning[0]!).key;
}

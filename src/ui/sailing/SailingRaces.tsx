import { useState } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { nowIso, type Boat, type Race, type RaceResult, type RaceResultStatus } from '../../engine/types';
import { boatLabel, crewAt, groupMode, raceName, rankByTime, seriesDone, syncRaces, racePlaces, untimed } from '../../engine/regatta';
import { dayKey, hourOf, withHistory } from '../../engine/regatta-ops';
import { clock, fmtDateFull } from '../../engine/output';
import { scoreRaceResults } from '../../engine/sailing-scoring';
import { Alert, Collapse, Empty, Field, Page, Panel, Segmented } from '../kit';
import { useT, type Dict } from '../../i18n';

/** Codes a boat may carry with a finishing place, and those it carries instead of one. */
const WITH_PLACE: RaceResultStatus[] = ['FINISHED', 'SCP', 'ZFP', 'DPI', 'RDG'];
const NO_PLACE: RaceResultStatus[] = ['DNC', 'DNS', 'DNF', 'RET', 'DSQ', 'OCS', 'UFD', 'BFD', 'DNE', 'NSC'];
const HAS_POINTS: RaceResultStatus[] = ['SCP', 'ZFP', 'DPI', 'RDG'];
const plain = (s: string) => s.replace(/[^0-9a-z]/gi, '').toLowerCase();

type Line = { place: string; code: RaceResultStatus; adj: string; time: string };
interface Saved { results: RaceResult[]; actualStart?: string | null; distanceNm?: number | null; why: string; author: string }
const secondsOf = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-GB') : '');

function ResultEntry({ d, race, author: known, onSave, onClose }: {
  d: Domain; race: Race; author: string; onSave: (saved: Saved) => void; onClose: () => void;
}) {
  const t = useT();
  const [lines, setLines] = useState<Record<string, Line>>(() => Object.fromEntries(race.results.map(r => [r.boatId, {
    place: r.position ? String(r.position) : '', code: r.status, adj: r.adjustment != null ? String(r.adjustment) : '', time: secondsOf(r.finishTime),
  }])));
  const boats = d.boats ?? [];
  // On corrected time the order comes from the clock, so times are entered instead of places.
  const system = d.boatClasses?.find(c => c.id === race.classId)?.handicap;
  const [start, setStart] = useState(() => secondsOf(race.actualStart ?? race.scheduledStart));
  const [miles, setMiles] = useState(race.distanceNm ? String(race.distanceNm) : '');
  const [author, setAuthor] = useState(known);
  const [why, setWhy] = useState('');
  const correcting = race.status === 'finished';
  const [quick, setQuick] = useState('');
  const [err, setErr] = useState('');
  const shown = race.results.map(r => boats.find(b => b.id === r.boatId)).filter((b): b is Boat => !!b)
    .sort((a, b) => boatLabel(a).localeCompare(boatLabel(b), undefined, { numeric: true }));

  const setLine = (id: string, patch: Partial<Line>) => setLines(all => ({ ...all, [id]: { ...all[id], ...patch } }));
  const setPlace = (id: string, place: string) => setLine(id, {
    place, code: place
      ? (WITH_PLACE.includes(lines[id].code) ? lines[id].code : 'FINISHED')
      : (lines[id].code === 'RDG' ? 'RDG' : 'DNC'),
  });
  const setCode = (id: string, code: RaceResultStatus) =>
    setLine(id, { code, ...(NO_PLACE.includes(code) ? { place: '' } : {}), ...(HAS_POINTS.includes(code) ? {} : { adj: '' }) });
  const setTime = (id: string, time: string) => setLine(id, { time, code: time ? (WITH_PLACE.includes(lines[id].code) ? lines[id].code : 'FINISHED') : 'DNC' });
  const distanceNm = miles ? Number(miles.replace(',', '.')) : null;
  const startIso = start ? new Date(`${dayKey(race.actualStart ?? race.scheduledStart ?? nowIso())}T${start}`).toISOString() : null;
  const draft = (): RaceResult[] => {
    const out = race.results.map(x => {
      const l = lines[x.boatId];
      if (!l) return x;
      const base = { ...x, status: l.code, adjustment: l.adj ? Number(l.adj.replace(',', '.')) : null };
      if (!system) return { ...base, position: l.place ? Number(l.place) : null };
      if (!l.time || !startIso || !WITH_PLACE.includes(l.code)) return { ...base, position: null, finishTime: null, elapsedSeconds: null };
      let end = Date.parse(`${dayKey(startIso)}T${l.time}`);
      if (end <= Date.parse(startIso)) end += 86_400_000; // finished after midnight
      return { ...base, position: null, finishTime: new Date(end).toISOString(), elapsedSeconds: Math.round((end - Date.parse(startIso)) / 1000) };
    });
    if (!system) return out;
    const line = out.map(x => (x.elapsedSeconds ? { ...x, position: 1 + out.filter(y => y.elapsedSeconds && y.elapsedSeconds < x.elapsedSeconds!).length } : x));
    return rankByTime(d, { ...race, distanceNm }, line);
  };
  const preview = system ? new Map(draft().map(x => [x.boatId, x])) : null;
  const nextPlace = () => String(Math.max(0, ...Object.values(lines).map(l => Number(l.place) || 0)) + 1);

  const finishNext = () => {
    const q = plain(quick);
    if (!q) return;
    const hits = shown.filter(b => plain(b.sailNumber) === q);
    const found = hits.length ? hits : shown.filter(b => plain(b.sailNumber).replace(/^[a-z]+/, '') === q);
    if (found.length !== 1) { setErr(t(found.length ? 'sail.errAmbiguous' : 'sail.errUnknownSail', { sail: quick })); return; }
    if (lines[found[0].id].place) { setErr(t('sail.errAlreadyIn', { sail: quick })); return; }
    setErr(''); setPlace(found[0].id, nextPlace()); setQuick('');
  };

  const used = new Map<string, number>();
  for (const l of Object.values(lines)) if (l.place) used.set(l.place, (used.get(l.place) ?? 0) + 1);
  const shared = [...used].filter(([, n]) => n > 1).map(([p]) => p);

  const save = () => {
    const all = Object.values(lines);
    if (correcting && (!author.trim() || !why.trim())) { setErr(t('hist.errWho')); return; }
    if (system) {
      if (!start) { setErr(t('sail.errStart')); return; }
      if (system === 'tod' && !(distanceNm && distanceNm > 0)) { setErr(t('sail.errMiles')); return; }
      if (!all.some(l => l.time)) { setErr(t('sail.errNobody')); return; }
      const late = shown.find(b => WITH_PLACE.includes(lines[b.id].code) && lines[b.id].code !== 'RDG' && !lines[b.id].time);
      if (late) { setErr(t('sail.errTime', { name: boatLabel(late) })); return; }
    } else if (!all.some(l => l.place)) { setErr(t('sail.errNobody')); return; }
    if (all.some(l => l.place && !(Number.isInteger(Number(l.place)) && Number(l.place) >= 1))) { setErr(t('sail.errPlace')); return; }
    const missing = !system && shown.find(b => WITH_PLACE.includes(lines[b.id].code) && lines[b.id].code !== 'RDG' && !lines[b.id].place);
    if (missing) { setErr(t('sail.errCodePlace', { name: boatLabel(missing), code: lines[missing.id].code })); return; }
    const bad = shown.find(b => lines[b.id].adj && !(Number(lines[b.id].adj.replace(',', '.')) >= 0));
    if (bad) { setErr(t('sail.errAdjust', { name: boatLabel(bad) })); return; }
    onSave({ results: draft(), author: author.trim(), why: why.trim(), ...(system ? { actualStart: startIso, distanceNm } : {}) });
  };

  return (
    <div className="race-entry">
      {err && <Alert tone="err">{err}</Alert>}
      {system ? (
        <div className="row">
          <Field label={t('sail.startTime')}><input type="time" step={1} value={start} onChange={e => setStart(e.target.value)} /></Field>
          {system === 'tod' && <Field label={t('sail.miles')}><input inputMode="decimal" value={miles} style={{ width: 110 }} onChange={e => setMiles(e.target.value)} /></Field>}
          <p className="f-hint">{t('sail.timedHint')}</p>
        </div>
      ) : <form className="row" onSubmit={e => { e.preventDefault(); finishNext(); }}>
        <Field label={t('sail.quick')} hint={t('sail.quickHint')}>
          <input autoFocus value={quick} onChange={e => setQuick(e.target.value)} />
        </Field>
        <button className="btn" type="submit">{t('sail.quickAdd', { n: nextPlace() })}</button>
      </form>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('sail.boat')}</th>{system && <><th>{t('sail.finishTime')}</th><th className="num">{t('sail.corrected')}</th></>}<th style={{ width: 90 }}>{t('common.place')}</th><th>{t('sail.code')}</th><th style={{ width: 130 }}>{t('common.points')}</th></tr></thead>
          <tbody>{shown.map(b => {
            const l = lines[b.id];
            return (
              <tr key={b.id}>
                <td className="name">{boatLabel(b)}</td>
                {system && <>
                  <td><input type="time" step={1} value={l.time} aria-label={t('sail.timeOf', { name: boatLabel(b) })} onChange={e => setTime(b.id, e.target.value)} /></td>
                  <td className="num">{b.rating ? clock(preview?.get(b.id)?.correctedSeconds) : <span className="warn-text">{t('sail.noRating')}</span>}</td>
                </>}
                <td>{system ? preview?.get(b.id)?.position ?? '–' : <input inputMode="numeric" style={{ width: 70 }} value={l.place} aria-label={t('sail.placeOf', { name: boatLabel(b) })}
                  onChange={e => setPlace(b.id, e.target.value.trim())} />}</td>
                <td><select value={l.code} aria-label={t('sail.codeOf', { name: boatLabel(b) })} onChange={e => setCode(b.id, e.target.value as RaceResultStatus)}>
                  {[...WITH_PLACE, ...NO_PLACE].map(c => <option key={c} value={c}>{t(`sail.code.${c}` as keyof Dict)}</option>)}
                </select></td>
                <td>{HAS_POINTS.includes(l.code) && (
                  <input inputMode="decimal" style={{ width: 110 }} value={l.adj} aria-label={t('sail.pointsOf', { name: boatLabel(b) })}
                    placeholder={t(l.code === 'RDG' ? 'sail.adjAverage' : l.code === 'DPI' ? 'sail.adjAdd' : 'sail.adjTwenty')}
                    onChange={e => setLine(b.id, { adj: e.target.value.trim() })} />
                )}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {!system && shared.length > 0 && <p className="table-note">{t('sail.shared', { places: shared.join(', ') })}</p>}
      {correcting && (
        <div className="grid2" style={{ marginTop: 12 }}>
          <Field label={t('hist.who')}><input value={author} maxLength={80} onChange={e => setAuthor(e.target.value)} /></Field>
          <Field label={t('hist.why')}><input value={why} maxLength={200} onChange={e => setWhy(e.target.value)} /></Field>
        </div>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={save}>{t('sail.saveResults')}</button>
        <button className="btn quiet" onClick={onClose}>{t('common.cancel')}</button>
        <span className="muted">{t('sail.restDnc')}</span>
      </div>
    </div>
  );
}

/** What was changed in the results of a race after they were first entered. */
function History({ race, boats }: { race: Race; boats: Map<string, Boat> }) {
  const t = useT();
  if (!race.corrections.length) return null;
  const read = (s: string): Record<string, string> => { try { return JSON.parse(s) as Record<string, string>; } catch { return {}; } };
  return (
    <Collapse title={t('hist.title', { n: race.corrections.length })}>
      <ul className="plain">{[...race.corrections].reverse().map(c => {
        const now = read(c.newValue);
        return (
          <li key={c.id} style={{ marginBottom: 8 }}>
            <b>{fmtDateFull(c.at)}, {hourOf(c.at)}</b> {c.author}. {c.description}
            <div className="muted">{Object.entries(read(c.previousValue)).map(([b, was]) => t('hist.change', { name: boatLabel(boats.get(b)), was, now: now[b] ?? '–' })).join('; ')}</div>
          </li>
        );
      })}</ul>
    </Collapse>
  );
}

function RaceResultList({ d, race }: { d: Domain; race: Race }) {
  const t = useT();
  const rules = d.tournament.rules;
  const boats = new Map((d.boats ?? []).map(b => [b.id, b]));
  if (race.status !== 'finished') {
    return <><p className="race-start">{race.results.map(r => boatLabel(boats.get(r.boatId))).join(', ')}</p><History race={race} boats={boats} /></>;
  }
  const places = racePlaces(race.results);
  const timed = race.results.some(r => r.correctedSeconds != null);
  const open = untimed(d, race);
  // The people who sailed this race, even when the crew changed later.
  const label = (id: string) => { const b = boats.get(id); return boatLabel(b && { ...b, ...crewAt(b, race) }); };
  const scored = scoreRaceResults(race.results, rules.scoringSystem, { customPoints: rules.customPoints, nonFinisherPoints: rules.nonFinisherPoints })
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.status.localeCompare(b.status));
  return (
    <div className="table-wrap">
      {open.length > 0 && <Alert tone="warn">{t('sail.untimed', { list: open.map(id => boatLabel(boats.get(id))).join(', ') })}</Alert>}
      <table>
        <thead><tr><th className="num">{t('common.place')}</th><th>{t('sail.boat')}</th>{timed && <><th className="num">{t('sail.elapsed')}</th><th className="num">{t('sail.corrected')}</th></>}</tr></thead>
        <tbody>{scored.map(r => (
          <tr key={r.boatId}>
            <td className="num">{places.get(r.boatId) ?? '–'}</td>
            <td className="name">{label(r.boatId)}{r.status !== 'FINISHED' && <span className="muted"> {t(`sail.code.${r.status}` as keyof Dict)}</span>}</td>
            {timed && <><td className="num">{clock(r.elapsedSeconds)}</td><td className="num">{clock(r.correctedSeconds)}</td></>}
          </tr>
        ))}</tbody>
      </table>
      {race.committee && (
        <Collapse title={t('office.original')}>
          <ol className="place-list">{race.committee.finishes.map(f => <li key={f.boatId}><b>{new Date(f.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b> {boatLabel(boats.get(f.boatId))}</li>)}</ol>
          <p className="muted">{Object.entries(race.committee.codes).map(([b, c]) => `${boatLabel(boats.get(b))}: ${c}`).join(', ')}</p>
        </Collapse>
      )}
      <History race={race} boats={boats} />
    </div>
  );
}

export default function SailingRaces() {
  const { domain, update, go, settings, setSettings } = useApp();
  const t = useT();
  const classes = domain.boatClasses ?? [];
  const boats = domain.boats ?? [];
  const [cls, setCls] = useState(classes[0]?.id ?? '');
  const [open, setOpen] = useState<{ id: string; edit: boolean } | null>(null);

  const all = (domain.races ?? []).filter(r => r.classId === cls);
  const series = all.filter(r => !r.medalRace);
  const final = all.find(r => r.medalRace);
  const mode = groupMode(domain.tournament.rules);
  const change = (fn: (d: Domain) => Domain, action: string) => update(d => syncRaces(fn(d)), action);
  const patch = (match: (r: Race) => boolean, p: (r: Race) => Partial<Race>, action: string) =>
    change(d => ({ ...d, races: d.races!.map(r => (match(r) ? { ...r, ...p(r) } : r)) }), action);

  const save = (race: Race, { why, author, ...saved }: Saved) => {
    if (author && author !== settings.officialName) setSettings({ ...settings, officialName: author });
    change(d => withHistory(d, syncRaces({ ...d, races: d.races!.map(r => (r.id !== race.id ? r : {
      ...r, ...saved, status: 'finished' as const, publishedAt: nowIso(),
      // Corrected results have to be approved again.
      publicationStatus: 'provisional' as const,
    })) }), { author, why, source: 'race-committee' }), `race.result ${raceName(domain, race)}`);
    setOpen(null);
  };
  const clear = (race: Race) => {
    if (settings.confirmDestructive && !window.confirm(t('sail.clearConfirm', { name: raceName(domain, race) }))) return;
    change(d => withHistory(d, { ...d, races: d.races!.map(r => (r.id !== race.id ? r : {
      ...r, status: 'scheduled' as const, results: r.results.map(x => ({ ...x, position: null, status: 'DNC' as const, adjustment: null, finishTime: null, elapsedSeconds: null, correctedSeconds: null })),
      publicationStatus: 'draft' as const,
    })) }, { author: settings.officialName || t('hist.organizer'), why: t('hist.cleared'), source: 'organizer' }), `race.clear ${raceName(domain, race)}`);
    setOpen(null);
  };
  const addRace = () => change(d => ({
    ...d, tournament: { ...d.tournament, rules: { ...d.tournament.rules, scheduledRaces: Math.max(0, ...series.map(r => r.number), d.tournament.rules.scheduledRaces ?? 0) + 1 } },
  }), 'race.add');

  const sailedRaces = series.filter(r => r.status === 'finished').length;
  const winner = (r: Race) => boatLabel(boats.find(b => b.id === [...r.results].filter(x => x.position).sort((a, b) => a.position! - b.position!)[0]?.boatId));

  const row = (r: Race) => {
    const isOpen = open?.id === r.id;
    const off = r.status === 'cancelled';
    return (
      <li key={r.id} className={'race' + (r.status === 'finished' ? ' done' : '') + (off ? ' off' : '')}>
        <div className="race-head">
          <button className="race-name" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : { id: r.id, edit: false })}>{raceName({ ...domain, boatClasses: [] }, r)}</button>
          <span className="muted race-info">{off ? t('sail.cancelled') : r.status === 'finished' ? `${t('sail.wonBy', { name: winner(r) })}. ${t(r.publicationStatus === 'official' ? 'sail.official' : 'sail.provisional')}` : t('sail.starters', { n: r.results.length })}</span>
          {!off && !(isOpen && open?.edit) && (
            <button className={'btn sm' + (r.status === 'finished' ? ' quiet' : ' primary')} onClick={() => setOpen({ id: r.id, edit: true })}>
              {t(r.status === 'finished' ? 'sail.correct' : 'sail.enter')}
            </button>
          )}
          {r.status === 'finished' && (
            <button className="btn sm quiet" onClick={() => patch(x => x.id === r.id, x => ({ publicationStatus: x.publicationStatus === 'official' ? 'provisional' : 'official', publishedAt: nowIso() }), `race.official ${raceName(domain, r)}`)}>
              {t(r.publicationStatus === 'official' ? 'office.unapprove' : 'office.approve')}
            </button>
          )}
          {r.status === 'finished' && <button className="btn sm quiet" onClick={() => clear(r)}>{t('sail.clear')}</button>}
          {!r.medalRace && !all.some(x => x.number === r.number && !x.medalRace && x.status === 'finished') && (
            // The whole round is called off: groups that raced and groups that did not cannot share a table.
            <button className="btn sm quiet" onClick={() => patch(x => x.classId === r.classId && !x.medalRace && x.number === r.number, () => ({ status: off ? 'scheduled' : 'cancelled' }), off ? 'race.restore' : 'race.cancel')}>
              {t(off ? 'sail.restoreRace' : 'sail.cancelRace')}
            </button>
          )}
        </div>
        {isOpen && (open?.edit
          ? <ResultEntry d={domain} race={r} author={settings.officialName ?? ''} onClose={() => setOpen(null)} onSave={saved => save(r, saved)} />
          : <RaceResultList d={domain} race={r} />)}
      </li>
    );
  };

  return (
    <Page title={t('sail.races')} sub={t('sail.racesSub')}>
      {classes.length > 1 && (
        <Segmented value={cls} onChange={v => { setCls(v); setOpen(null); }} label={t('sail.className')} options={classes.map(c => ({ id: c.id, label: c.name }))} />
      )}
      {all.length === 0 ? (
        <Empty title={t('sail.noRaces')} hint={t('sail.noRacesHint')}
          action={<button className="btn primary" onClick={() => go('sailing-boats')}>{t('sail.toBoats')}</button>} />
      ) : (
        <>
          <Panel title={t('sail.series', { sailed: sailedRaces, total: series.filter(r => r.status !== 'cancelled').length })}
            sub={mode === 'none' ? undefined : t(`sail.groupMode.${mode}Hint`)}
            actions={final?.status === 'finished' ? undefined : <button className="btn" onClick={addRace}>{t('sail.addRace')}</button>}>
            <ul className="race-list">{series.map(row)}</ul>
          </Panel>
          {domain.tournament.rules.medalRace?.enabled && (
            <Panel title={t(mode === 'fixed' ? 'sail.final' : 'sail.medalRace')}>
              {final ? <ul className="race-list">{row(final)}</ul>
                : <p className="muted">{t(seriesDone(all) ? 'sail.finalTooFew' : 'sail.finalWaits')}</p>}
            </Panel>
          )}
          {sailedRaces > 0 && <div className="footbar"><span className="sp" /><button className="btn primary" onClick={() => go('sailing-standings')}>{t('sail.toStandings')}</button></div>}
        </>
      )}
    </Page>
  );
}

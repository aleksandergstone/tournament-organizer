import { useState } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import type { Boat, Race, RaceResultStatus } from '../../engine/types';
import { boatLabel, groupMode, raceName, seriesDone, syncRaces } from '../../engine/regatta';
import { scoreRaceResults } from '../../engine/sailing-scoring';
import { Alert, Empty, Field, Page, Panel, Segmented } from '../kit';
import { useT, type Dict } from '../../i18n';

/** Codes a boat may carry with a finishing place, and those it carries instead of one. */
const WITH_PLACE: RaceResultStatus[] = ['FINISHED', 'SCP', 'ZFP', 'DPI', 'RDG'];
const NO_PLACE: RaceResultStatus[] = ['DNC', 'DNS', 'DNF', 'RET', 'DSQ', 'OCS', 'UFD', 'BFD', 'DNE', 'NSC'];
const HAS_POINTS: RaceResultStatus[] = ['SCP', 'ZFP', 'DPI', 'RDG'];
const plain = (s: string) => s.replace(/[^0-9a-z]/gi, '').toLowerCase();

type Line = { place: string; code: RaceResultStatus; adj: string };

function ResultEntry({ race, boats, onSave, onClose }: {
  race: Race; boats: Boat[]; onSave: (lines: Record<string, Line>) => void; onClose: () => void;
}) {
  const t = useT();
  const [lines, setLines] = useState<Record<string, Line>>(() => Object.fromEntries(race.results.map(r => [r.boatId, {
    place: r.position ? String(r.position) : '', code: r.status, adj: r.adjustment != null ? String(r.adjustment) : '',
  }])));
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
    if (!all.some(l => l.place)) { setErr(t('sail.errNobody')); return; }
    if (all.some(l => l.place && !(Number.isInteger(Number(l.place)) && Number(l.place) >= 1))) { setErr(t('sail.errPlace')); return; }
    const missing = shown.find(b => WITH_PLACE.includes(lines[b.id].code) && lines[b.id].code !== 'RDG' && !lines[b.id].place);
    if (missing) { setErr(t('sail.errCodePlace', { name: boatLabel(missing), code: lines[missing.id].code })); return; }
    const bad = shown.find(b => lines[b.id].adj && !(Number(lines[b.id].adj.replace(',', '.')) >= 0));
    if (bad) { setErr(t('sail.errAdjust', { name: boatLabel(bad) })); return; }
    onSave(lines);
  };

  return (
    <div className="race-entry">
      {err && <Alert tone="err">{err}</Alert>}
      <form className="row" onSubmit={e => { e.preventDefault(); finishNext(); }}>
        <Field label={t('sail.quick')} hint={t('sail.quickHint')}>
          <input autoFocus value={quick} onChange={e => setQuick(e.target.value)} />
        </Field>
        <button className="btn" type="submit">{t('sail.quickAdd', { n: nextPlace() })}</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('sail.boat')}</th><th style={{ width: 90 }}>{t('common.place')}</th><th>{t('sail.code')}</th><th style={{ width: 130 }}>{t('common.points')}</th></tr></thead>
          <tbody>{shown.map(b => {
            const l = lines[b.id];
            return (
              <tr key={b.id}>
                <td className="name">{boatLabel(b)}</td>
                <td><input inputMode="numeric" style={{ width: 70 }} value={l.place} aria-label={t('sail.placeOf', { name: boatLabel(b) })}
                  onChange={e => setPlace(b.id, e.target.value.trim())} /></td>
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
      {shared.length > 0 && <p className="table-note">{t('sail.shared', { places: shared.join(', ') })}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={save}>{t('sail.saveResults')}</button>
        <button className="btn quiet" onClick={onClose}>{t('common.cancel')}</button>
        <span className="muted">{t('sail.restDnc')}</span>
      </div>
    </div>
  );
}

function RaceResultList({ d, race }: { d: Domain; race: Race }) {
  const t = useT();
  const rules = d.tournament.rules;
  const boats = new Map((d.boats ?? []).map(b => [b.id, b]));
  if (race.status !== 'finished') {
    return <p className="race-start">{race.results.map(r => boatLabel(boats.get(r.boatId))).join(', ')}</p>;
  }
  const scored = scoreRaceResults(race.results, rules.scoringSystem, { customPoints: rules.customPoints, nonFinisherPoints: rules.nonFinisherPoints })
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.status.localeCompare(b.status));
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th className="num">{t('common.place')}</th><th>{t('sail.boat')}</th></tr></thead>
        <tbody>{scored.map(r => (
          <tr key={r.boatId}>
            <td className="num">{r.position ?? '–'}</td>
            <td className="name">{boatLabel(boats.get(r.boatId))}{r.status !== 'FINISHED' && <span className="muted"> {t(`sail.code.${r.status}` as keyof Dict)}</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function SailingRaces() {
  const { domain, update, go, settings } = useApp();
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

  const save = (race: Race, lines: Record<string, Line>) => {
    patch(r => r.id === race.id, r => ({
      status: 'finished',
      results: r.results.map(x => {
        const l = lines[x.boatId];
        if (!l) return x;
        return { ...x, position: l.place ? Number(l.place) : null, status: l.code, adjustment: l.adj ? Number(l.adj.replace(',', '.')) : null };
      }),
    }), `race.result ${raceName(domain, race)}`);
    setOpen(null);
  };
  const clear = (race: Race) => {
    if (settings.confirmDestructive && !window.confirm(t('sail.clearConfirm', { name: raceName(domain, race) }))) return;
    patch(r => r.id === race.id, r => ({
      status: 'scheduled', results: r.results.map(x => ({ ...x, position: null, status: 'DNC' as const, adjustment: null })),
    }), `race.clear ${raceName(domain, race)}`);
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
          <span className="muted race-info">{off ? t('sail.cancelled') : r.status === 'finished' ? t('sail.wonBy', { name: winner(r) }) : t('sail.starters', { n: r.results.length })}</span>
          {!off && !(isOpen && open?.edit) && (
            <button className={'btn sm' + (r.status === 'finished' ? ' quiet' : ' primary')} onClick={() => setOpen({ id: r.id, edit: true })}>
              {t(r.status === 'finished' ? 'sail.correct' : 'sail.enter')}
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
          ? <ResultEntry race={r} boats={boats} onClose={() => setOpen(null)} onSave={lines => save(r, lines)} />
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

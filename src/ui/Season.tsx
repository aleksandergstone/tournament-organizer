// The series of several regattas. Not a separate store: it is worked out from the
// projects saved on this device that carry the same series tag.
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { ProjectFile, uid } from '../engine/types';
import { disk } from '../engine/storage';
import { seasonsIn, seasonOf } from '../engine/season';
import { regattaSeries, type SeriesEntry } from '../engine/regatta-tables';
import { isFleetRegatta } from '../engine/sailing-modes';
import { fmtDateFull } from '../engine/output';
import { Alert, Empty, Field, NumberInput, Page, Panel } from './kit';
import { useT, num } from '../i18n';

function Table({ rows, club }: { rows: SeriesEntry[]; club?: boolean }) {
  const t = useT();
  return (
    <div className="table-wrap"><table>
      <thead><tr>
        <th className="rank">{t('common.place')}</th><th>{t(club ? 'sail.club' : 'sail.helmName')}</th>{!club && <th>{t('sail.club')}</th>}
        <th className="num">{t('season.events')}</th><th>{t('season.scores')}</th><th className="num">{t('season.pointsTotal')}</th>
      </tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.name}>
          <td className="rank">{r.place}</td><td className="name">{r.name}</td>{!club && <td className="muted">{r.club}</td>}
          <td className="num">{r.events}</td><td className="muted">{r.counted.join(' + ')}</td><td className="num"><b>{num(r.points)}</b></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export default function Season() {
  const t = useT();
  const { domain, update } = useApp();
  const [saved, setSaved] = useState<ProjectFile[]>([]);
  const [err, setErr] = useState('');
  const current = seasonOf({ tournament: domain.tournament } as ProjectFile);
  const [name, setName] = useState(current?.name ?? '');

  useEffect(() => {
    let alive = true;
    Promise.resolve(disk.loadAll()).then(all => { if (alive) setSaved(Object.values(all)); }).catch(() => { if (alive) setErr(t('err.actionFailed')); });
    return () => { alive = false; };
  }, [t]);

  // The open regatta counts as it is on the screen, not as it was last saved.
  const files = useMemo(() => [...saved.filter(f => f.tournament.id !== domain.tournament.id), domain as unknown as ProjectFile]
    .filter(f => isFleetRegatta(f.tournament.format)), [saved, domain]);
  const known = useMemo(() => seasonsIn(files), [files]);
  const series = useMemo(() => (current ? regattaSeries(files, current.id, current.best) : null), [files, current?.id, current?.best]); // eslint-disable-line react-hooks/exhaustive-deps

  const assign = () => {
    const trimmed = name.trim();
    if (!trimmed) { setErr(t('season.empty')); return; }
    // The same name means the same series, whichever regatta it is typed in.
    const same = known.find(s => s.name.toLowerCase() === trimmed.toLowerCase());
    const twin = same && files.map(seasonOf).find(s => s?.id === same.id && s.best);
    update(d => ({ ...d, tournament: { ...d.tournament, season: { id: same?.id ?? uid('season'), name: same?.name ?? trimmed, best: twin?.best ?? 0 } } }), 'season.assign');
    setErr('');
  };

  return (
    <Page title={t('series.title')} sub={t('series.sub')}>
      {err && <Alert tone="err">{err}</Alert>}
      <Panel title={t('series.this')}>
        <form className="row" onSubmit={e => { e.preventDefault(); assign(); }}>
          <Field label={t('series.name')} hint={t('series.nameHint')}>
            <input value={name} list="series-known" onChange={e => setName(e.target.value)} />
            <datalist id="series-known">{known.map(s => <option key={s.id} value={s.name} />)}</datalist>
          </Field>
          <button className="btn primary" type="submit" disabled={!name.trim() || name.trim() === current?.name}>{t('series.join')}</button>
          {current && <button className="btn quiet" type="button" onClick={() => { setName(''); update(d => ({ ...d, tournament: { ...d.tournament, season: null } }), 'season.assign'); }}>{t('series.leave')}</button>}
        </form>
        {current && (
          <Field label={t('series.best')} hint={t('series.bestHint')}>
            <NumberInput value={current.best ?? 0} min={0} max={50} onChange={n => update(d => ({ ...d, tournament: { ...d.tournament, season: { ...current, best: n } } }), 'season.assign')} />
          </Field>
        )}
      </Panel>
      {!series || series.counted === 0 ? <Empty title={t('series.none')} hint={t('series.noneHint')} /> : <>
        {series.classes.map(c => <Panel key={c.name} title={c.name}><Table rows={c.rows} /></Panel>)}
        {series.clubs.length > 0 && <Panel title={t('sail.clubTable')}><Table rows={series.clubs} club /></Panel>}
        <p className="table-note">{t('series.note')}</p>
      </>}
      {series && (
        <Panel title={t('series.regattas', { n: series.events.length })}>
          <ul className="plain">{series.events.map(e => <li key={e.tournament.id}>{[e.tournament.name, e.tournament.dates?.start && fmtDateFull(e.tournament.dates.start)].filter(Boolean).join(', ')}</li>)}</ul>
        </Panel>
      )}
    </Page>
  );
}

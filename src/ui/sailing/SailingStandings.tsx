import { useState } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { higherIsBetter } from '../../engine/sailing-scoring';
import { boatLabel, regattaResults, tableCells, type RegattaTable } from '../../engine/regatta';
import { categoryTables, clubTable } from '../../engine/regatta-tables';
import { crewNames } from '../../engine/regatta';
import { Alert, Empty, Page, Panel, Segmented } from '../kit';
import { useT } from '../../i18n';

export function SeriesTable({ d, table }: { d: Domain; table: RegattaTable }) {
  const { columns, rows, firstScore } = tableCells(d, table);
  const last = columns.length - 1;
  return (
    <div className="table-wrap keep-last">
      <table>
        <thead><tr>{columns.map((c, i) => <th key={i} className={i === 0 ? 'rank' : i >= firstScore ? 'num' : ''}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, k) => (
          <tr key={table.rows[k].boatId}>{r.map((v, i) => (
            <td key={i} className={i === 0 ? 'rank' : i === 1 ? 'name nowrap' : i === 2 ? '' : i < firstScore ? 'muted' : 'num nowrap' + (String(v).startsWith('(') || i === last - 1 ? ' muted' : '')}>
              {i === last ? <b>{v}</b> : v}
            </td>
          ))}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function SailingStandings() {
  const { domain, go } = useApp();
  const t = useT();
  const boats = new Map((domain.boats ?? []).map(b => [b.id, b]));
  const all = regattaResults(domain).filter(r => (domain.boats ?? []).some(b => b.classId === r.cls.id));
  const rules = domain.tournament.rules;
  const min = rules.minRacesForSeries ?? 1;
  const [picked, setPicked] = useState('');
  const results = all.length > 1 ? [all.find(r => r.cls.id === picked) ?? all[0]] : all;
  const categories = categoryTables(domain).filter(c => results.some(r => r.cls.id === c.cls.id));
  const clubs = clubTable(domain);
  const any = all.some(r => r.tables.some(x => x.columns.length > 0));

  return (
    <Page title={t('nav.standings')} sub={t(higherIsBetter(rules) ? 'sail.standingsSubHigh' : 'sail.standingsSub')}>
      {any && all.length > 1 && <Segmented value={results[0].cls.id} onChange={setPicked} label={t('sail.className')} options={all.map(r => ({ id: r.cls.id, label: r.cls.name }))} />}
      {!any ? (
        <Empty title={t('sail.noResults')} hint={t('sail.noResultsHint')}
          action={<button className="btn primary" onClick={() => go('sailing-races')}>{t('sail.toRaces')}</button>} />
      ) : results.map(r => {
        const sailed = Math.max(0, ...r.tables.map(x => x.columns.filter(c => !c.final).length));
        const title = (x: RegattaTable) => [all.length > 1 ? r.cls.name : '', x.title].filter(Boolean).join(', ') || t('sail.seriesTable');
        return (
          <section key={r.cls.id} className="class-block">
            {sailed > 0 && sailed < min && <Alert tone="warn">{t('sail.belowMin', { sailed, min })}</Alert>}
            {r.places && r.tables.length > 1 && (
              <Panel title={[all.length > 1 ? r.cls.name : '', t('st.finalTitle')].filter(Boolean).join(', ')}>
                <ol className="place-list">{r.places.map(p => <li key={p.boatId}><b>{p.place}</b> {boatLabel(boats.get(p.boatId))}</li>)}</ol>
              </Panel>
            )}
            {r.tables.map(x => (
              <Panel key={x.key} title={title(x)} sub={r.finished && r.tables.length === 1 ? t('sail.finishedSeries') : undefined}>
                {x.columns.length ? <SeriesTable d={domain} table={x} /> : <p className="muted">{t('sail.noResults')}</p>}
              </Panel>
            ))}
          </section>
        );
      })}
      {any && categories.map(c => (
        <Panel key={c.cls.id + c.category} title={[all.length > 1 ? c.cls.name : '', c.category].filter(Boolean).join(', ')} sub={t('sail.categoryNote')}>
          <div className="table-wrap"><table>
            <thead><tr><th className="rank">{t('common.place')}</th><th>{t('sail.sailNumber')}</th><th>{t('sail.crew')}</th><th>{t('sail.club')}</th><th className="num">{t('sail.net')}</th></tr></thead>
            <tbody>{c.rows.map(x => <tr key={x.boat.id}><td className="rank">{x.place}</td><td className="name nowrap">{x.boat.sailNumber || '–'}</td><td>{crewNames(x.boat)}</td><td className="muted">{x.boat.club}</td><td className="num"><b>{x.net ?? '–'}</b></td></tr>)}</tbody>
          </table></div>
        </Panel>
      ))}
      {clubs.length > 0 && (
        <Panel title={t('sail.clubTable')} sub={t('sail.clubNote', { n: domain.regatta?.clubTop ?? 0 })}>
          <div className="table-wrap"><table>
            <thead><tr><th className="rank">{t('common.place')}</th><th>{t('sail.club')}</th><th>{t('sail.clubScores')}</th><th className="num">{t('common.points')}</th></tr></thead>
            <tbody>{clubs.map(c => <tr key={c.club}><td className="rank">{c.place}</td><td className="name">{c.club}</td><td className="muted">{c.counted.join(' + ')}</td><td className="num"><b>{c.points}</b></td></tr>)}</tbody>
          </table></div>
        </Panel>
      )}
      {any && <p className="table-note">{t('sail.legend')}</p>}
    </Page>
  );
}

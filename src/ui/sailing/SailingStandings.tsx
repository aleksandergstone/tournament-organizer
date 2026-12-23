import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { higherIsBetter } from '../../engine/sailing-scoring';
import { boatLabel, regattaResults, tableCells, type RegattaTable } from '../../engine/regatta';
import { Alert, Empty, Page, Panel } from '../kit';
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
            <td key={i} className={i === 0 ? 'rank' : i === 1 ? 'name' : i < firstScore ? 'muted' : 'num nowrap' + (String(v).startsWith('(') || i === last - 1 ? ' muted' : '')}>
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
  const results = regattaResults(domain).filter(r => (domain.boats ?? []).some(b => b.classId === r.cls.id));
  const rules = domain.tournament.rules;
  const min = rules.minRacesForSeries ?? 1;
  const any = results.some(r => r.tables.some(x => x.columns.length > 0));

  return (
    <Page title={t('nav.standings')} sub={t(higherIsBetter(rules) ? 'sail.standingsSubHigh' : 'sail.standingsSub')}>
      {!any ? (
        <Empty title={t('sail.noResults')} hint={t('sail.noResultsHint')}
          action={<button className="btn primary" onClick={() => go('sailing-races')}>{t('sail.toRaces')}</button>} />
      ) : results.map(r => {
        const sailed = Math.max(0, ...r.tables.map(x => x.columns.filter(c => !c.final).length));
        const title = (x: RegattaTable) => [results.length > 1 ? r.cls.name : '', x.title].filter(Boolean).join(', ') || t('sail.seriesTable');
        return (
          <section key={r.cls.id} className="class-block">
            {sailed > 0 && sailed < min && <Alert tone="warn">{t('sail.belowMin', { sailed, min })}</Alert>}
            {r.places && r.tables.length > 1 && (
              <Panel title={[results.length > 1 ? r.cls.name : '', t('st.finalTitle')].filter(Boolean).join(', ')}>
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
      {any && <p className="table-note">{t('sail.legend')}</p>}
    </Page>
  );
}

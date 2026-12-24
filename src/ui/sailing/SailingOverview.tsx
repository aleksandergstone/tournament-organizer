import { useApp } from '../../state/store';
import { boatLabel, raceName, regattaResults } from '../../engine/regatta';
import { describeFormat } from '../../engine/generate';
import { Meta, Page, Panel } from '../kit';
import { Way } from '../brand';
import { useT } from '../../i18n';

export default function SailingOverview() {
  const { domain, go } = useApp();
  const t = useT();
  const { tournament } = domain;
  const active = (domain.boats ?? []).filter(b => b.active);
  const boats = new Map((domain.boats ?? []).map(b => [b.id, b]));
  const races = (domain.races ?? []).filter(r => r.status !== 'cancelled');
  const sailed = races.filter(r => r.status === 'finished').length;
  const nextRace = races.find(r => r.status !== 'finished');
  const results = regattaResults(domain).filter(r => r.tables.some(x => x.columns.length > 0));

  const next = races.length === 0
    ? { label: t('sail.toBoats'), to: 'sailing-boats' as const, why: t('sail.nextBoats') }
    : nextRace
      ? { label: t('sail.enter'), to: 'sailing-races' as const, why: t('sail.nextRace', { name: raceName(domain, nextRace) }) }
      : { label: t('sail.toStandings'), to: 'sailing-standings' as const, why: t('sail.nextDone') };

  return (
    <Page title={tournament.name || t('app.untitled')}
      sub={[describeFormat(tournament.format), tournament.location, tournament.dates.start].filter(Boolean).join(', ')}>
      <Panel>
        <Meta items={[
          { label: t('sail.boats'), value: active.length },
          { label: t('sail.sailedRaces'), value: `${sailed}/${races.length}` },
          ...((domain.boatClasses ?? []).length > 1 ? [{ label: t('sail.classes'), value: domain.boatClasses!.length }] : []),
        ]} />
        <Way done={sailed} total={races.length} />
        <div className="next-step">
          <p>{next.why}</p>
          <button className="btn primary" onClick={() => go(next.to)}>{next.label}</button>
        </div>
      </Panel>
      {results.map(r => (r.places
        ? [{ key: r.cls.id, title: '', rows: r.places.map(p => ({ boatId: p.boatId, rank: p.place, netPoints: null as number | null })) }]
        : r.tables).map(x => (
        <Panel key={x.key} title={[results.length > 1 ? r.cls.name : '', x.title].filter(Boolean).join(', ') || t(r.finished ? 'st.finalTitle' : 'sail.leaders')}>
          <ol className="place-list">{x.rows.slice(0, 5).map(p => <li key={p.boatId}><b>{p.rank}</b> {boatLabel(boats.get(p.boatId))}</li>)}</ol>
        </Panel>
      )))}
    </Page>
  );
}

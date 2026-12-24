// Overview — one screen that says where the tournament stands and what to do next.
import { useApp } from '../state/store';
import { describeFormat, hasPointTable } from '../engine/generate';
import { knockoutPlaces, podium } from '../engine/bracket-view';
import { matchCounts } from '../engine/display';
import { describeAudit } from '../engine/audit';
import { Collapse, Empty, Meta, Page, Panel } from './kit';
import { Way } from './brand';
import { useT, num } from '../i18n';

export default function Overview() {
  const { domain, standings, go } = useApp();
  // "tr" not "t": the tournament object already owns the letter t in this file.
  const tr = useT();
  const t = domain.tournament;
  const names = new Map(domain.participants.map(p => [p.id, p.name]));
  const { played, open, total } = matchCounts(domain.matches);
  const hasBracket = domain.matches.length > 0;
  // Points only rank a league, a Swiss run or a group stage.
  const points = hasPointTable(domain.tournament.format);
  const places = podium(knockoutPlaces(
    domain.matches.filter(m => !m.groupId),
    id => (id ? names.get(id) ?? tr('common.unknown') : '')));

  // One clear next step, in the order an organizer actually works in.
  const next = !domain.participants.length
    ? { label: tr('overview.nextParticipants'), to: 'participants' as const, why: tr('overview.nextParticipantsWhy') }
    : !hasBracket
      ? { label: tr('overview.nextGenerate'), to: 'rules' as const, why: tr('overview.nextBracketWhy') }
      : open > 0
        ? { label: tr('overview.nextResults'), to: 'matches' as const, why: open === 1 ? tr('overview.nextResultsWhyOne') : tr('overview.nextResultsWhy', { n: open }) }
        : { label: tr('overview.nextStandings'), to: 'standings' as const, why: tr('overview.nextStandingsWhy') };

  return (
    <Page
      title={t.name || tr('app.untitled')}
      sub={[t.sport, t.discipline === 'sailing' ? '' : describeFormat(t.format), t.location].filter(Boolean).join(', ')}
    >
      <Panel>
        <Meta items={[
          { label: tr('common.players'), value: domain.participants.length },
          { label: tr('common.played'), value: `${played}/${total}` },
          { label: tr('overview.open'), value: open },
        ]} />
        <Way done={played} total={total} />
        <div className="next-step">
          <p>{next.why}</p>
          <button className="btn primary" onClick={() => go(next.to)}>{next.label}</button>
        </div>
      </Panel>

        <Panel title={tr(points ? 'overview.ranking' : 'st.finalTitle')}
          sub={tr(points ? 'overview.rankingSub' : 'st.finalSub')}>
          {!points ? (
            places.length === 0 ? (
              <Empty
                title={tr('st.noChampionYet')}
                hint={tr('st.enterResultsFirst')}
              />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th className="num">{tr('doc.place')}</th><th>{tr('st.colWho')}</th></tr></thead>
                  <tbody>{places.map(p => (
                    <tr key={p.id} className={p.place === 1 ? 'champion' : ''}>
                      <td className="rank num">{p.place}</td>
                      <td className="name">{p.name}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )
          ) : standings.length === 0 ? (
            <Empty
              title={tr('overview.noResults')}
              hint={tr('overview.noResultsHint')}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th className="rank">#</th><th>{tr('st.colWho')}</th><th className="num">{tr('common.points')}</th></tr></thead>
                <tbody>{standings.slice(0, 5).map(s => (
                  <tr key={s.participantId}>
                    <td className="rank">{s.rank}</td>
                    <td className="name">{names.get(s.participantId)}</td>
                    <td className="num"><b>{num(s.points)}</b></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel>

      {/* The log is a record to check afterwards, not the thing to act on. It was the
          longest block on the screen and sat below the one thing that mattered,
          so it folds away and the next step stays the last thing read. */}
      <Collapse title={tr('overview.history')} sub={tr('overview.historySub', { shown: Math.min(20, domain.audit.length), total: domain.audit.length })}>
        {domain.audit.length === 0 ? (
          <p className="f-hint">{tr('overview.historyEmpty')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <tbody>{[...domain.audit].reverse().slice(0, 20).map(a => {
                const line = describeAudit(a.action, a.detail);
                return (
                  <tr key={a.id}>
                    <td className="muted nowrap" style={{ width: 170 }}>{new Date(a.at).toLocaleString()}</td>
                    <td>{line.label}</td>
                    <td className="muted">{line.detail}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Collapse>
    </Page>
  );
}

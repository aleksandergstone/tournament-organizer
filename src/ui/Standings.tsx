// Standings, the group → knockout preview, and the final ranking.
import { useApp } from '../state/store';
import { useMemo, useState } from 'react';
import { computeStandings } from '../engine/standings';
import { pickQualifiers, describeEvent, hasPointTable } from '../engine/generate';
import { knockoutPlaces } from '../engine/bracket-view';
import { matchCounts } from '../engine/display';
import { planKnockout, applyPlan, KnockoutPlan } from '../engine/ko-plan';
import { uid } from '../engine/types';
import { Alert, Empty, Field, Page, Panel, StatusPill } from './kit';
import { useT, num } from '../i18n';

const FINISHED = new Set(['played', 'draw', 'walkover', 'overtime']);

export default function Standings() {
  const t = useT();
  const { domain, standings, update, go, settings } = useApp();
  const names = new Map(domain.participants.map(p => [p.id, p.name]));
  const isGroups = domain.tournament.format === 'groups-knockout' && domain.groups.length > 0;
  const [perGroup, setPerGroup] = useState(domain.tournament.rules.advancePerGroup ?? 2);
  const [wildcards, setWildcards] = useState(0);
  const [err, setErr] = useState('');
  const [plan, setPlan] = useState<KnockoutPlan | null>(null);

  const groupTables = useMemo(() => {
    const m = new Map<string, ReturnType<typeof computeStandings>>();
    if (!isGroups) return m;
    const byId = new Map(domain.participants.map(p => [p.id, p]));
    for (const g of domain.groups) {
      const members = g.participantIds.map(id => byId.get(id)!).filter(Boolean);
      const ms = domain.matches.filter(x => x.groupId === g.id);
      m.set(g.id, computeStandings(members, ms, domain.tournament.rules));
    }
    return m;
  }, [domain, isGroups]);
  const preview = useMemo(() => {
    if (!isGroups) return [];
    return pickQualifiers(domain.groups, groupTables, { perGroup, wildcards });
  }, [domain.groups, groupTables, isGroups, perGroup, wildcards]);
  const groupDone = (gid: string) =>
    domain.matches.filter(m => m.groupId === gid && FINISHED.has(m.result.status)).length;
  const groupTotal = (gid: string) => domain.matches.filter(m => m.groupId === gid && m.result.status !== 'bye').length;

  // Step 1 — build the plan and show it. Nothing in the project changes yet.
  const buildPlan = () => {
    setErr('');
    const p = planKnockout({
      groups: domain.groups,
      standingsByGroup: groupTables,
      participants: domain.participants,
      rules: domain.tournament.rules,
      options: { perGroup, wildcards },
      existingMatches: domain.matches,
    });
    if (p.reason) { setPlan(null); setErr(p.reason); return; }
    setPlan(p);
  };
  // Step 2 — the organizer confirms; cancelling simply closes the plan.
  const confirmPlan = () => {
    if (!plan) return;
    const next = applyPlan(domain, plan, domain.tournament.rules);
    update(() => ({
      tournament: { ...next.tournament, updatedAt: new Date().toISOString() },
      participants: next.participants, groups: next.groups, matches: next.matches,
      audit: [...domain.audit, { id: uid('a'), at: new Date().toISOString(), action: 'knockout.seeded', detail: String(plan.qualifiers.length) }],
      resources: domain.resources ?? [],
    }), `knockout.seed ${plan.qualifiers.length}`);
    setPlan(null);
    go('bracket');
  };

  const finish = () => {
    if (settings.confirmDestructive && !window.confirm(t('st.confirmFinish'))) return;
    update(d => ({ ...d, tournament: { ...d.tournament, archived: true } }), 'tournament.finished');
  };
  // Points decide a league, a Swiss run or a group stage — never a knockout.
  const points = hasPointTable(domain.tournament.format);
  const koMs = domain.matches.filter(m => !m.groupId);
  const places = knockoutPlaces(koMs, id => (id ? names.get(id) ?? t('common.unknown') : ''));
  const rounds = plan ? [...new Set(plan.matches.map(m => m.round))].sort((a, b) => a - b) : [];
  const counts = matchCounts(domain.matches);
  const groupsOpen = domain.groups.reduce((n, g) => n + groupTotal(g.id) - groupDone(g.id), 0);
  // Shown only where it decides something: a tie-break nobody can see looks like a mistake.
  const buchholz = domain.tournament.format === 'swiss' && domain.tournament.rules.tiebreakOrder.includes('buchholz');

  const finalPanel = (
    <Panel title={t('st.finalTitle')} sub={t('st.finalSub')}>
      {places.length === 0 ? (
        <Empty
          title={t('st.noChampionYet')}
          hint={t('st.enterResultsFirst')}
          action={<button className="btn primary" onClick={() => go('matches')}>{t('st.entry')}</button>}
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th className="num">{t('doc.place')}</th><th>{t('st.colWho')}</th></tr></thead>
            <tbody>{places.map(p => (
              <tr key={p.id} className={p.place === 1 ? 'champion' : ''}>
                <td className="rank num">{p.place}</td>
                <td className="name">{p.name}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );

  return (
    <Page
      title={t(points ? 'nav.standings' : 'st.finalTitle')}
      sub={t('bracket.subPlayed', { format: describeEvent(domain.tournament), played: counts.played, total: counts.total })}
      actions={domain.tournament.archived ? <span className="pill pill-info">{t('st.archivedPill')}</span> : undefined}
    >
      {err && <Alert tone="err" title={t('st.koNotCreated')}>{err}</Alert>}

      {places.length > 0 && finalPanel}

      {isGroups && (
        <Panel title={t('st.groupsTitle')} sub={t('st.groupsSub')}>
          <div className="group-grid">
            {domain.groups.map(g => (
              <section key={g.id}>
                <h4>{g.name} <span className="muted">{t('home.progress', { played: groupDone(g.id), total: groupTotal(g.id) })}</span></h4>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th className="rank">#</th><th>{t('st.colWho')}</th><th className="num" title={t('st.colPlayed')}>{t('st.abbrPlayed')}</th>
                      <th className="num">{t('st.abbrWins')}-{t('st.abbrDraws')}-{t('st.abbrLosses')}</th><th className="num">±</th><th className="num">{t('st.colPts')}</th></tr></thead>
                    <tbody>{(groupTables.get(g.id) ?? []).map(s => {
                      const through = preview.some(q => q.participantId === s.participantId);
                      return (
                        <tr key={s.participantId} className={through ? 'selected' : ''} title={through ? t('st.advances') : undefined}>
                          <td className="rank">{s.rank}</td>
                          <td className="name">{names.get(s.participantId)}</td>
                          <td className="num">{s.played}</td>
                          <td className="num">{s.wins}-{s.draws}-{s.losses}</td>
                          <td className="num">{s.diff}</td>
                          <td className="num"><b>{num(s.points)}</b></td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        </Panel>
      )}

      {isGroups && !plan && (
        <Panel title={t(koMs.length > 0 ? 'st.koRebuild' : 'st.groupsKo')} sub={t('st.planSub')}
          actions={<button className={'btn' + (koMs.length > 0 ? '' : ' primary')} onClick={buildPlan} disabled={preview.length < 2 || groupsOpen > 0}>{t('st.createKo')}</button>}>
          {groupsOpen > 0 && <p className="table-note">{t('st.groupsOpen', { n: groupsOpen })}</p>}
          <div className="grid2">
            <Field label={t('st.perGroup')} hint={t('st.perGroupHint')}>
              <input type="number" min={0} max={8} value={perGroup} onChange={e => setPerGroup(Number(e.target.value))} />
            </Field>
            <Field label={t('st.wildcards')} hint={t('st.wildcardsHint')}>
              <input type="number" min={0} max={8} value={wildcards} onChange={e => setWildcards(Number(e.target.value))} />
            </Field>
          </div>
          <p className="table-note">
            {preview.length === 0 ? t('st.needQualifiers')
              : <><b>{t('st.qualifiers')} ({preview.length}):</b> {preview.map(q => names.get(q.participantId)).join(', ')}</>}
          </p>
        </Panel>
      )}

      {plan && (
        <Panel
          title={t('st.koTitle')}
          sub={t('st.koSub')}
          actions={<div className="row">
            <button className="btn" onClick={() => setPlan(null)}>{t('common.cancel')}</button>
            <button className="btn primary" onClick={confirmPlan}>{t('st.confirmKo')}</button>
          </div>}
        >
          {plan.droppedKoMatches > 0 && (
            <Alert tone="warn" title={t('st.replacesKo')}>
              {t('st.replacesKoBody', { n: plan.droppedKoMatches })}
            </Alert>
          )}
          <div className="grid2">
            <div>
              <h4>{t('st.qualifiers')} ({plan.qualifiers.length})</h4>
              <div className="table-wrap">
                <table>
                  <thead><tr><th className="num">{t('common.seed')}</th><th>{t('st.colWho')}</th><th>{t('st.from')}</th><th className="num">{t('st.colPts')}</th></tr></thead>
                  <tbody>{plan.qualifiers.map(q => (
                    <tr key={q.participantId}>
                      <td className="num">#{q.seed}</td>
                      <td className="name">{q.name}</td>
                      <td className="muted">{q.fromGroup}{q.groupRank ? ` (${q.groupRank})` : ''}</td>
                      <td className="num">{num(q.points)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="table-note">
                {t('st.seedNote')}
              </p>
            </div>
            <div>
              <h4>{t('st.bracketToCreate')}</h4>
              {rounds.length === 0 && <p className="f-hint">{t('st.noRounds')}</p>}
              {rounds.map(r => (
                <div key={r} style={{ marginBottom: 12 }}>
                  <b>{plan.matches.find(m => m.round === r)?.roundName ?? t('bracket.koRoundN', { n: r })}</b>
                  {plan.matches.filter(m => m.round === r).map(m => (
                    <div className="bmatch" key={m.id}>
                      <div className="nm">
                        <span>{m.homeId ? names.get(m.homeId) ?? t('common.unknown') : t('common.tbd')}</span>
                        <span>{m.awayId ? names.get(m.awayId) ?? t('common.unknown') : t('common.tbd')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Panel>
      )}

      {points && !isGroups ? (
      <Panel title={t('st.ranking')} sub={t('st.rankingSub')}>
        {standings.length === 0 ? (
          <Empty
            title={t('st.emptyTitle')}
            hint={t('st.emptyHint')}
            action={<button className="btn primary" onClick={() => go('matches')}>{t('st.goResults')}</button>}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th className="rank">#</th><th>{t('st.colWho')}</th>
                <th className="num" title={t('st.colPlayed')}>{t('st.abbrPlayed')}</th><th className="num" title={t('st.colWins')}>{t('st.abbrWins')}</th>
                <th className="num" title={t('st.colDraws')}>{t('st.abbrDraws')}</th><th className="num" title={t('st.colLosses')}>{t('st.abbrLosses')}</th>
                <th className="num" title={t('st.colScored')}>+</th><th className="num" title={t('st.colConceded')}>−</th>
                <th className="num" title={t('st.colDiff')}>±</th>
                {buchholz && <th className="num" title={t('st.colBuchholz')}>{t('st.abbrBuchholz')}</th>}<th className="num">{t('st.colPts')}</th>
              </tr></thead>
              <tbody>{standings.map(s => (
                <tr key={s.participantId}>
                  <td className="rank">{s.rank}</td>
                  <td className="name">{names.get(s.participantId) ?? '?'}</td>
                  <td className="num">{s.played}</td><td className="num">{s.wins}</td>
                  <td className="num">{s.draws}</td><td className="num">{s.losses}</td>
                  <td className="num">{s.scored}</td><td className="num">{s.conceded}</td>
                  <td className="num">{s.diff}</td>{buchholz && <td className="num">{s.buchholz}</td>}<td className="num"><b>{num(s.points)}</b></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      ) : !isGroups && places.length === 0 ? finalPanel : null}

      <div className="footbar">
        <span className="muted">
          {domain.tournament.archived
            ? t('st.archivedNote')
            : t('st.finishedNote')}
        </span>
        <span className="sp" />
        {domain.tournament.archived
          ? <button className="btn" onClick={() => update(d => ({ ...d, tournament: { ...d.tournament, archived: false } }), 'tournament.reopened')}>{t('st.reopen')}</button>
          : <button className="btn" onClick={finish}>{t('st.finish')}</button>}
        <button className="btn primary" onClick={() => go('export')}>{t('st.exportPrint')}</button>
      </div>
    </Page>
  );
}

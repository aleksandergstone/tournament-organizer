// Result entry — the screen an organizer uses most during an event.
//
// One match per card: the score is the only thing that must be obvious. Rare
// outcomes (draw, extra time, walkover, interrupted, reset) live behind a
// disclosure so the list stays scannable. Corrections are announced, because a
// changed result re-computes the downstream bracket.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { Match } from '../engine/types';
import { applyWithdrawals, recordResult, EditSpec } from '../engine/result';
import { swissPairings } from '../engine/swiss';
import { computeStandings } from '../engine/standings';
import { isDormantReset } from '../engine/double';
import { matchCounts } from '../engine/display';
import { Alert, Empty, KeyHint, Page, Segmented, StatusPill, Toolbar } from './kit';
import { useT } from '../i18n';

const KNOCKOUT = new Set(['single-elimination', 'double-elimination']);
const FINISHED = new Set(['played', 'draw', 'walkover', 'overtime']);

export default function Matches() {
  const t = useT();
  const { domain, update, go, focusMatch, setFocusMatch } = useApp();
  const [q, setQ] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);
  const [corrected, setCorrected] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const names = useMemo(() => new Map(domain.participants.map(p => [p.id, p.name])), [domain.participants]);
  const pn = (id: string | null) => (id ? names.get(id) ?? t('common.unknown') : t('common.tbd'));
  const knockout = KNOCKOUT.has(domain.tournament.format);
  const isKoMatch = (m: Match) => knockout || m.bracket?.eliminatedOnLoss === true;
  let list = domain.matches.filter(m => !isDormantReset(m));
  // Files from older versions may hold a drawn cup match nobody won: still open.
  const isDone = (m: Match) => FINISHED.has(m.result.status) && !(isKoMatch(m) && !m.result.winnerId);
  if (onlyOpen) list = list.filter(m => m.result.status !== 'bye' && !isDone(m));
  if (q) list = list.filter(m => (pn(m.homeId) + ' ' + pn(m.awayId) + ' ' + m.roundName).toLowerCase().includes(q.toLowerCase()));
  const visible = list.slice(0, 200);
  // A QR code may point at a match hidden by the current filter — always show it.
  const focusM = focusMatch ? domain.matches.find(m => m.id === focusMatch) ?? null : null;
  const shown = focusM && !visible.includes(focusM) ? [focusM, ...visible] : visible;

  const apply = (m: Match, spec: EditSpec) => {
    const wasFinished = FINISHED.has(m.result.status);
    const r = recordResult(domain.matches, m.id, spec, domain.tournament.rules, { knockout: isKoMatch(m) });
    if (r.issues.length) { setErr({ id: m.id, text: r.issues[0] }); return; }
    setErr(null);
    setCorrected(wasFinished ? m.id : null);
    const out = new Set(domain.participants.filter(p => !p.active).map(p => p.id));
    update(d => ({ ...d, matches: applyWithdrawals(r.matches, out).matches }), `result.edit ${pn(m.homeId)}-${pn(m.awayId)}`);
  };
  const nextSwiss = () => {
    update(d => {
      const st = computeStandings(d.participants, d.matches, d.tournament.rules);
      const pts = new Map(st.map(s => [s.participantId, s.points]));
      const pr = Math.max(0, ...d.matches.map(x => x.round));
      return { ...d, matches: [...d.matches, ...swissPairings(d.participants, d.matches, pts, pr + 1)] };
    }, 'swiss.next-round');
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, shown.length - 1)); }
    else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); }
    else if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
  };
  const counts = matchCounts(domain.matches);
  const swiss = domain.tournament.format === 'swiss';
  const round = Math.max(0, ...domain.matches.map(m => m.round));
  const rounds = domain.tournament.rules.swissRounds ?? 5;
  // The next pairing is made from the standings, so it has to wait for them.
  const canPair = swiss && domain.matches.length > 0 && counts.open === 0 && round < rounds;

  return (
    <Page
      title={t('res.title')}
      sub={t('res.openOf', { open: counts.open, total: counts.total })}
      actions={canPair
        ? <button className="btn primary" onClick={nextSwiss}>{t('res.pairRound', { n: round + 1, total: rounds })}</button>
        : undefined}
    >
      <div onKeyDown={onKey}>
      {swiss && !canPair && domain.matches.length > 0 && (
        <p className="table-note">{t(counts.open > 0 ? 'res.swissWait' : 'res.swissDone', { n: round, total: rounds })}</p>
      )}
      {corrected && (
        <Alert tone="ok" title={t('res.corrected')}
          actions={<button className="btn sm quiet" onClick={() => setCorrected(null)}>{t('common.dismiss')}</button>}>
          {(() => { const m = domain.matches.find(x => x.id === corrected);
            return m ? t('res.correctedBody', { home: pn(m.homeId), away: pn(m.awayId) }) : t('res.correctedOne'); })()}
        </Alert>
      )}
      {focusM && (
        <Alert tone="ok" title={t('res.fromCode')}
          actions={<button className="btn sm quiet" onClick={() => setFocusMatch(null)}>{t('common.clear')}</button>}>
          {t('res.pinned', { home: pn(focusM.homeId), away: pn(focusM.awayId) })}
        </Alert>
      )}

      {domain.matches.length === 0 ? (
        <Empty
          title={t('res.emptyFill')}
          hint={t('res.emptyFillHint')}
          action={<button className="btn primary" onClick={() => go('rules')}>{t('bracket.goRules')}</button>}
        />
      ) : (
        <>
          <Toolbar>
            <input className="search" ref={searchRef} type="search" value={q} onChange={e => setQ(e.target.value)}
              placeholder={t('res.filter')} aria-label={t('res.filterLabel')} />
            <Segmented
              value={onlyOpen ? 'open' : 'all'}
              onChange={v => setOnlyOpen(v === 'open')}
              options={[{ id: 'open', label: t('res.onlyOpen') }, { id: 'all', label: t('res.allMatches') }]}
              label={t('common.matchFilter')}
            />
            <span className="sp" />
            <span className="count">{t('res.shownCount', { n: shown.length })}</span>
          </Toolbar>

          {shown.length === 0 && (
            <Empty
              title={q ? t('res.nothingFound', { q }) : t('res.allDone')}
              hint={q ? t('res.tryShorter') : t('res.allDoneHint')}
              action={<button className="btn" onClick={() => { setQ(''); setOnlyOpen(false); }}>{t('res.showAll')}</button>}
            />
          )}


          {shown.map((m, i) => (
            <Fragment key={m.id}>
            {m.roundName !== shown[i - 1]?.roundName && <h2 className="round-head">{m.roundName}</h2>}
            <MatchCard m={m} home={pn(m.homeId)} away={pn(m.awayId)} current={i === sel}
              pinned={m.id === focusM?.id} error={err?.id === m.id ? err.text : undefined}
              knockout={isKoMatch(m)} canDraw={!isKoMatch(m) && domain.tournament.rules.allowDraws}
              canOvertime={!!domain.tournament.rules.overtimeAllowed}
              onSelect={() => setSel(i)} onApply={spec => apply(m, spec)} />
            </Fragment>
          ))}
          <KeyHint>
            {t('res.keyhint', { down: 'j', up: 'k', enter: 'Enter', slash: '/' })}
          </KeyHint>
        </>
      )}
      </div>
    </Page>
  );
}

/**
 * One match. The score being typed belongs to the card until it is saved, so a
 * half-entered or half-corrected result never reaches the table or the bracket.
 */
function MatchCard({ m, home, away, current, pinned, error, knockout, canDraw, canOvertime, onSelect, onApply }: {
  m: Match; home: string; away: string; current: boolean; pinned: boolean; error?: string;
  knockout: boolean; canDraw: boolean; canOvertime: boolean; onSelect(): void; onApply(spec: EditSpec): void;
}) {
  const t = useT();
  const stored = m.result;
  const text = (n: number | null) => (n === null ? '' : String(n));
  const [hs, setHs] = useState(text(stored.homeScore));
  const [as, setAs] = useState(text(stored.awayScore));
  useEffect(() => { setHs(text(stored.homeScore)); setAs(text(stored.awayScore)); }, [stored.homeScore, stored.awayScore, stored.status]);
  const done = FINISHED.has(stored.status);
  const playable = stored.status !== 'bye' && stored.status !== 'tbd' && !!m.homeId && !!m.awayId;
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const save = (status: 'played' | 'draw' | 'overtime' = 'played', winnerId?: string | null) =>
    onApply({ homeScore: num(hs), awayScore: num(as), status, winnerId });
  const level = knockout && hs !== '' && num(hs) === num(as);
  const other = (status: Match['result']['status'], walkoverWinnerId?: string | null) =>
    onApply(status === 'walkover' ? { status, walkoverWinnerId, clearScores: true } : { status, clearScores: true });
  const box = (value: string, set: (v: string) => void, name: string) => (
    <input type="number" min={0} step="any" inputMode="decimal" value={value} aria-label={t('res.scoreOf', { name })}
      onChange={e => set(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(); } e.stopPropagation(); }} />
  );
  const [more, setMore] = useState(false);
  const cls = (id: string | null) => 'side' + (stored.winnerId && stored.winnerId === id ? ' win' : '');
  const quiet = stored.status === 'scheduled' || stored.status === 'played' || stored.status === 'draw' || stored.status === 'tbd';
  if (stored.status === 'bye') {
    return <p className="mcard-bye"><b>{m.homeId ? home : away}</b> {t('res.rests')}</p>;
  }
  return (
    <div className={'card mcard' + (current && !done ? ' current' : '') + (done ? ' done' : '') + (pinned ? ' from-code' : '')} onClick={onSelect}>
      <div className="mcard-body">
        <span className={cls(m.homeId) + ' home'}>{home}</span>
        {playable ? (
          <span className="mcard-score" data-guide={current && !done ? '' : undefined}>{box(hs, setHs, home)}<span className="sep">:</span>{box(as, setAs, away)}</span>
        ) : <span className="mcard-score muted">–</span>}
        <span className={cls(m.awayId)}>{away}</span>
        <span className="mcard-acts">
          {playable && <>
            <button className={'btn' + (current && !done ? ' primary' : '')} onClick={() => save()}>
              {done ? t('res.correct') : t('res.save')}
            </button>
            <button className="btn quiet" aria-expanded={more} onClick={() => setMore(v => !v)}>{t('res.other')}</button>
          </>}
        </span>
      </div>
      {(m.venue || !quiet) && (
        <p className="mcard-note">
          {!quiet && <StatusPill status={stored.status} />}
          {m.venue ? <span>{m.venue}</span> : null}
        </p>
      )}
      {error && <p className="f-err mcard-err" role="alert">{t('res.notSaved')}: {error}</p>}
      {playable && level && (error || !done) && (
        <div className="mcard-extra">
          <button className="btn sm" onClick={() => save('played', m.homeId)}>{t('res.goesThrough', { name: home })}</button>
          <button className="btn sm" onClick={() => save('played', m.awayId)}>{t('res.goesThrough', { name: away })}</button>
        </div>
      )}
      {done && stored.winnerId && level && stored.homeScore === num(hs) && (
        <p className="mcard-note"><span>{t('doc.wentThrough', { name: stored.winnerId === m.homeId ? home : away })}</span></p>
      )}
      {playable && more && (
        <div className="mcard-extra">
          {canDraw && <button className="btn sm" onClick={() => save('draw')}>{t('status.draw')}</button>}
          {canOvertime && <button className="btn sm" onClick={() => save('overtime')}>{t('status.overtime')}</button>}
          <button className="btn sm" onClick={() => other('walkover', m.homeId)}>{t('res.walkoverFor', { name: home })}</button>
          <button className="btn sm" onClick={() => other('walkover', m.awayId)}>{t('res.walkoverFor', { name: away })}</button>
          <button className="btn sm" onClick={() => other('interrupted')}>{t('res.interrupted')}</button>
          <button className="btn sm" onClick={() => other('unfinished')}>{t('res.notFinished')}</button>
          {done && <button className="btn sm quiet" onClick={() => other('scheduled')}>{t('res.reset')}</button>}
        </div>
      )}
    </div>
  );
}

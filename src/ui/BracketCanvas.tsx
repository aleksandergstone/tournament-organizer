// One bracket drawn side by side: rounds as columns, lines from each match to the
// one its winner plays next. Positions come from the engine, so the screen, the
// documents and the online page all draw the same tree.
import { useApp } from '../state/store';
import { Match } from '../engine/types';
import { buildBracketTree, NODE_W, NODE_H, COL_GAP, PAD } from '../engine/bracket-view';
import { StatusPill } from './kit';
import { useT } from '../i18n';

export function BracketCanvas({ matches, pn }: { matches: Match[]; pn: (id: string | null | undefined) => string }) {
  const t = useT();
  const { go, setFocusMatch } = useApp();
  const tree = buildBracketTree(matches, pn, {
    emptyLabel: t('common.tbd'), byeLabel: t('status.bye'), roundName: n => t('round.n', { n }),
  });
  const side = (name: string, score: string, won: boolean, known: boolean) => (
    <span className={'side' + (won ? ' win' : '') + (known ? '' : ' muted')}>
      <span className="who" title={name}>{name}</span><b>{score === '–' ? '' : score}</b>
    </span>
  );
  return (
    <div className="bracket-scroll">
      <div className="bracket-wrap" style={{ width: tree.width, height: tree.height }}>
        <svg className="bracket-lines" width={tree.width} height={tree.height} aria-hidden="true">
          {tree.links.map(l => {
            const from = tree.byId.get(l.from)!, to = tree.byId.get(l.to)!;
            const x0 = from.x + NODE_W, x1 = to.x;
            return <path key={l.from + l.to} d={`M ${x0} ${from.y + NODE_H / 2} H ${(x0 + x1) / 2} V ${to.y + NODE_H / 2} H ${x1}`} />;
          })}
        </svg>
        {tree.rounds.map((r, i) => (
          <span key={r.round} className="bracket-round" style={{ left: PAD + i * (NODE_W + COL_GAP), width: NODE_W }}>{r.name}</span>
        ))}
        {tree.nodes.map(n => {
          const m = matches.find(x => x.id === n.id)!;
          const ready = !!m.homeId && !!m.awayId && m.result.status !== 'bye';
          const show = m.result.status !== 'played' && m.result.status !== 'scheduled' && m.result.status !== 'tbd';
          return (
            <button key={n.id} type="button" className={'bracket-node' + (n.decided ? ' decided' : '')}
              style={{ left: n.x, top: n.y, width: NODE_W, height: NODE_H }} disabled={!ready}
              onClick={() => { setFocusMatch(n.id); go('matches'); }}>
              {side(n.home, n.homeScore, n.homeWon, !!m.homeId)}
              {side(n.away, n.awayScore, n.awayWon, !!m.awayId)}
              {show ? <StatusPill status={m.result.status} />
                : ready && !n.decided ? <span className="bracket-enter">{t('bracket.enterOne')}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

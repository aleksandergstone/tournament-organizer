// The bracket as HTML for the documents and the public page: the same cards and
// lines as BracketCanvas.tsx draws in the app. No React and no DOM.
// The app and the site each keep a copy of this file; change both.

import { COL_GAP, NODE_H, NODE_W, PAD, type BracketLink, type PlacedNode } from './bracket-view';

const esc = (s: string): string => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

export function renderBracketHtml({ nodes, links, rounds, width, height, statusLabel, branding }: {
  nodes: PlacedNode[];
  links: BracketLink[];
  rounds: { round: number; name: string }[];
  width: number;
  height: number;
  /** A word for an outcome the score does not show, such as a walkover. */
  statusLabel: (status: string) => string;
  /** `win` paints the way of the winners; without it every line is alike. */
  branding: { line: string; surface: string; ink: string; muted: string; win?: string };
}): string {
  const { line, surface, ink, muted, win } = branding;
  const byId = new Map(nodes.map(n => [n.id, n]));

  // Decided ones last, so the winner's line lies on top.
  const won = (l: BracketLink) => !!win && !!byId.get(l.from)?.decided;
  const paths = [...links].sort((a, b) => Number(won(a)) - Number(won(b))).map(l => {
    const from = byId.get(l.from), to = byId.get(l.to);
    if (!from || !to) return '';
    const x0 = from.x + NODE_W;
    return `<path d="M ${x0} ${from.y + NODE_H / 2} H ${(x0 + to.x) / 2} V ${to.y + NODE_H / 2} H ${to.x}" fill="none" stroke="${won(l) ? win : line}" stroke-width="${won(l) ? 4 : 1.5}"/>`;
  }).join('');

  const heads = rounds.map((r, i) =>
    `<div style="position:absolute;left:${PAD + i * (NODE_W + COL_GAP)}px;top:4px;font-size:12px;font-weight:600">${esc(r.name)}</div>`).join('');

  const side = (name: string, score: string, won: boolean, decided: boolean) =>
    `<div style="display:flex;justify-content:space-between;gap:8px;color:${decided && !won ? muted : ink};font-weight:${won ? 700 : 400}">`
    + `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span><span>${score === '–' ? '' : esc(score)}</span></div>`;

  const cards = nodes.map(n => {
    const note = ['played', 'scheduled', 'tbd', 'bye'].includes(n.resultStatus) ? '' : statusLabel(n.resultStatus);
    return `<div class="bracket-node" style="position:absolute;left:${n.x}px;top:${n.y}px;width:${NODE_W}px;height:${NODE_H}px;box-sizing:border-box;`
      + `padding:6px 10px;border:1px solid ${line};border-radius:6px;background:${surface};color:${ink};font-size:13px;line-height:1.5;display:flex;flex-direction:column;justify-content:center">`
      + side(n.home, n.homeScore, n.homeWon, n.decided) + side(n.away, n.awayScore, n.awayWon, n.decided)
      + (note ? `<div style="font-size:10.5px;color:${muted}">${esc(note)}</div>` : '') + '</div>';
  }).join('');

  return `<div class="bracket-wrap" style="position:relative;width:${width}px;height:${height}px">`
    + `<svg style="position:absolute;inset:0" width="${width}" height="${height}" aria-hidden="true">${paths}</svg>${heads}${cards}</div>`;
}

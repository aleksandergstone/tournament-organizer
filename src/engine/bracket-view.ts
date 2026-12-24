// The bracket as a picture: a spread-out "spider" of rounds and connector lines.
//
// The engine already knows the real structure of a bracket — every slot records
// which match feeds it (`bracket.srcHome/srcAway`) — so the drawing is derived
// from the same links that keep results correct. One layout serves the screen
// and the printed document, so a bracket looks the same in the app, in the PDF
// and on paper.
//
import { Match } from './types';
import { GF_RESET_ROUND, GF_ROUND, THIRD_PLACE_ROUND, isDormantReset } from './double';

// These constants MUST match the ones used by BracketCanvas.tsx (UI rendering).
export const NODE_W = 160;
export const NODE_H = 72;
export const COL_GAP = 60;
export const ROW_GAP = 14;
export const HEAD_H = 26;
export const PAD = 14;

export interface BracketNode {
  id: string;
  round: number;
  roundName: string;
  home: string;
  away: string;
  /** Each side's own goals — printed next to that side, not as a pair. */
  homeScore: string;
  awayScore: string;
  homeWon: boolean;
  awayWon: boolean;
  decided: boolean;
  /** Match result status (scheduled, played, draw, walkover, bye, tbd, …). */
  resultStatus: string;
  /** ids of the matches feeding this one, in slot order (home, away). */
  feeders: (string | null)[];
}

export interface PlacedNode extends BracketNode { col: number; x: number; y: number; }

export interface BracketLink { from: string; to: string; slot: 0 | 1; }

export interface BracketTree {
  nodes: PlacedNode[];
  byId: Map<string, PlacedNode>;
  links: BracketLink[];
  rounds: { round: number; name: string }[];
  width: number;
  height: number;
  champion: { matchId: string; name: string } | null;
}

export type BracketPart = 'winners' | 'losers' | 'grandFinal' | 'thirdPlace' | 'fifthPlace' | 'seventhPlace' | 'koTree';

/** One knockout as the separate drawings it is read as. Double elimination has up to four. */
export function bracketParts(matches: Match[]): { key: BracketPart; matches: Match[] }[] {
  const ko = matches.filter(m => !m.groupId && !isDormantReset(m));
  const kind = (k: string) => ko.filter(m => m.bracket?.kind === k);
  const losers = kind('losers');
  const places = kind('place');
  const place = (n?: number) => places.filter(m => m.bracket!.place === n);
  const all: { key: BracketPart; matches: Match[] }[] = losers.length === 0 && kind('final').length === 0
    ? [
      { key: 'koTree', matches: ko.filter(m => !places.includes(m)) },
      { key: 'thirdPlace', matches: place(3) },
      { key: 'fifthPlace', matches: [...place(), ...place(5)] },
      { key: 'seventhPlace', matches: place(7) },
    ]
    : [
      { key: 'winners', matches: kind('winners') },
      { key: 'losers', matches: losers },
      { key: 'grandFinal', matches: kind('final').filter(m => m.round === GF_ROUND || m.round === GF_RESET_ROUND) },
      { key: 'thirdPlace', matches: kind('final').filter(m => m.round === THIRD_PLACE_ROUND) },
    ];
  return all.filter(p => p.matches.length > 0);
}

const FINISHED = new Set(['played', 'draw', 'walkover', 'overtime']);

function feederId(src: { w?: string; l?: string } | null | undefined): string | null {
  if (!src) return null;
  return src.w ?? src.l ?? null;
}

function clip(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function scoreOf(m: Match): [string, string] {
  if (m.result.status === 'bye') return ['–', '–'];
  const { homeScore, awayScore } = m.result;
  if (homeScore === null && awayScore === null) return ['–', '–'];
  return [String(homeScore ?? 0), String(awayScore ?? 0)];
}

/**
 * Lays knockout matches out as columns of rounds, spreading each match
 * vertically between the two that feed it — the classic bracket "spider".
 * Pure: the caller supplies the names, so this works in the UI and in the PDF.
 */
export function buildBracketTree(
  matches: Match[],
  nameOf: (id: string | null | undefined) => string,
  opts: { emptyLabel: string; byeLabel?: string; roundName: (round: number) => string },
): BracketTree {
  const byRound = new Map<number, Match[]>();
  for (const m of matches) {
    const list = byRound.get(m.round);
    if (list) list.push(m); else byRound.set(m.round, [m]);
  }
  const roundNumbers = [...byRound.keys()].sort((a, b) => a - b);
  const colOf = new Map(roundNumbers.map((n, i) => [n, i]));

  const nodes: PlacedNode[] = matches.map(m => ({
    id: m.id,
    round: m.round,
    roundName: m.roundName,
    home: m.homeId ? nameOf(m.homeId) : opts.emptyLabel,
    away: m.awayId ? nameOf(m.awayId) : m.result.status === 'bye' ? (opts.byeLabel ?? opts.emptyLabel) : opts.emptyLabel,
    ...(() => { const [h, a] = scoreOf(m); return { homeScore: h, awayScore: a }; })(),
    homeWon: !!m.result.winnerId && m.result.winnerId === m.homeId,
    awayWon: !!m.result.winnerId && m.result.winnerId === m.awayId,
    decided: FINISHED.has(m.result.status) && !!m.result.winnerId,
    resultStatus: m.result.status,
    feeders: [feederId(m.bracket?.srcHome), feederId(m.bracket?.srcAway)],
    col: colOf.get(m.round) ?? 0,
    x: 0,
    y: 0,
  }));
  const byId = new Map(nodes.map(n => [n.id, n]));
  const step = NODE_H + ROW_GAP;
  const top = PAD + HEAD_H;

  // Column 1 is an evenly spaced list — matches are in slot order (0, 1, 2, …).
  const firstRound = roundNumbers[0];
  const firstCol = (byRound.get(firstRound) ?? []).map(m => byId.get(m.id)!);
  for (let i = 0; i < firstCol.length; i++) {
    firstCol[i].y = top + i * step;
    firstCol[i].x = PAD;
  }
  // prevCol holds the previous round's placed nodes in slot order.
  let prevCol = firstCol;

  // Later columns: a match sits level with the matches its players come from. In a
  // losers' bracket half of them arrive from the winners' side, so a round may
  // follow one of the same size: the links are read from the match, and position
  // decides only for files that never stored them.
  const links: BracketLink[] = [];
  for (let r = 1; r < roundNumbers.length; r++) {
    const col = (byRound.get(roundNumbers[r]) ?? []).map(m => byId.get(m.id)!);
    let free = top;
    col.forEach((n, i) => {
      const stored = n.feeders.map(id => (id ? byId.get(id) : undefined));
      const slots = stored.some(Boolean) ? stored
        : col.length === prevCol.length ? [prevCol[i]] : [prevCol[2 * i], prevCol[2 * i + 1]];
      const from = slots.filter((x): x is PlacedNode => !!x);
      slots.forEach((x, slot) => { if (x) links.push({ from: x.id, to: n.id, slot: slot as 0 | 1 }); });
      const y = from.length ? from.reduce((sum, x) => sum + x.y, 0) / from.length : top;
      n.y = Math.max(y, free);
      free = n.y + step;
      n.x = PAD + n.col * (NODE_W + COL_GAP);
    });
    prevCol = col;
  }

  const lastRound = roundNumbers[roundNumbers.length - 1];
  const decidedFinal = (byRound.get(lastRound) ?? []).filter(m => byId.get(m.id)!.decided);
  const champ = decidedFinal[decidedFinal.length - 1];
  const champNode = champ ? byId.get(champ.id)! : null;

  return {
    nodes,
    byId,
    links,
    rounds: roundNumbers.map(n => ({
      round: n,
      name: byRound.get(n)?.[0]?.roundName || opts.roundName(n),
    })),
    width: Math.max(...nodes.map(n => n.x + NODE_W), NODE_W) + PAD,
    height: Math.max(...nodes.map(n => n.y + NODE_H), top + NODE_H) + PAD,
    champion: champNode
      ? { matchId: champNode.id, name: champNode.homeWon ? champNode.home : champNode.away }
      : null,
  };
}

export interface BracketSvgOptions {
  tree: BracketTree;
  /** Accessible description of the whole drawing. */
  title: string;
  /** Small caption over the champion's box, e.g. "Champion". */
  championLabel: string;
  /** Primary brand colour (hex, with or without #). */
  accent1?: string;
  /** Secondary brand colour (hex, with or without #). */
  accent2?: string;
  /** Panel / surface background colour (hex, with or without #). */
  background?: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));

// Colours come from CSS variables, so the same drawing follows the app theme
// and the document's branding accent.
const DEFAULT_COLORS = {
  acc: '#0b5563',
  ink: '#161c24',
  muted: '#697386',
  line: '#c8ced8',
  card: '#ffffff',
};

/** Renders the tree as one self-contained, printable SVG. */
export function bracketSvg(o: BracketSvgOptions): string {
  const { tree, title, championLabel, accent1, accent2, background } = o;
  const acc = accent1 ?? DEFAULT_COLORS.acc;
  const ink = DEFAULT_COLORS.ink;
  const muted = DEFAULT_COLORS.muted;
  const line = DEFAULT_COLORS.line;
  const card = background ?? DEFAULT_COLORS.card;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tree.width} ${tree.height}" `
    + `width="100%" height="auto" preserveAspectRatio="xMinYMin meet" role="img" `
    + `aria-label="${esc(title)}" font-family="Segoe UI, Inter, Roboto, Arial, sans-serif">`);

  for (const r of tree.rounds) {
    const col = tree.nodes.find(n => n.round === r.round)?.col ?? 0;
    parts.push(`<text x="${PAD + col * (NODE_W + COL_GAP)}" y="${PAD + 16}" font-size="12" `
      + `font-weight="600" fill="${acc}">${esc(clip(r.name, 24))}</text>`);
  }
  // Connectors: out of a match, one elbow, into the match it feeds.
  for (const l of tree.links) {
    const from = tree.byId.get(l.from)!, to = tree.byId.get(l.to)!;
    const x0 = from.x + NODE_W, y0 = from.y + NODE_H / 2;
    const x1 = to.x, y1 = to.y + NODE_H / 2;
    const mid = (x0 + x1) / 2;
    parts.push(`<path d="M ${x0} ${y0} H ${mid} V ${y1} H ${x1}" fill="none" stroke="${line}" `
      + `stroke-width="1.4" />`);
  }
  for (const n of tree.nodes) {
    const isChamp = tree.champion?.matchId === n.id;
    parts.push(`<rect x="${n.x}" y="${n.y}" width="${NODE_W}" height="${NODE_H}" rx="6" `
      + `fill="${card}" stroke="${isChamp ? acc : line}" stroke-width="${isChamp ? 2 : 1}"/>`);
    parts.push(`<line x1="${n.x}" y1="${n.y + NODE_H / 2}" x2="${n.x + NODE_W}" `
      + `y2="${n.y + NODE_H / 2}" stroke="${line}" stroke-width="1"/>`);
    const side = (s: string, won: boolean, y: number, goals: string) =>
      `<text x="${n.x + 8}" y="${y}" font-size="11" fill="${won ? acc : ink}" `
      + `font-weight="${won ? 700 : 400}">${esc(clip(s, 19))}</text>`
      + `<text x="${n.x + NODE_W - 8}" y="${y}" font-size="11" text-anchor="end" `
      + `fill="${muted}" font-variant-numeric="tabular-nums">${esc(goals)}</text>`;
    parts.push(side(n.home, n.homeWon, n.y + 16, n.homeScore));
    parts.push(side(n.away, n.awayWon, n.y + NODE_H - 8, n.awayScore));
    if (isChamp && championLabel) {
      parts.push(`<text x="${n.x + NODE_W / 2}" y="${n.y - 6}" font-size="10" text-anchor="middle" `
        + `fill="${acc}" font-weight="700" letter-spacing="0.5">${esc(championLabel.toUpperCase())}</text>`);
    }
  }
  parts.push('</svg>');
  return parts.join('');
}

export interface KnockoutPlace { place: number; name: string; id: string; }

/**
 * The final order of a decided bracket, best first; empty until the last match
 * is settled. Everyone knocked out in the same round shares a place, unless
 * a match separates them; those still to play it are left out until it is decided.
 */
export function knockoutPlaces(
  all: Match[],
  nameOf: (id: string | null | undefined) => string,
): KnockoutPlace[] {
  const matches = all.filter(m => m.bracket?.kind !== 'place');
  const playoffs = all.filter(m => m.bracket?.kind === 'place' && m.result.status !== 'bye');
  const settled = (m?: Match) => !!m && FINISHED.has(m.result.status) && !!m.result.winnerId;
  const loserOf = (m: Match) => (m.result.winnerId === m.homeId ? m.awayId : m.homeId);
  const gf = matches.find(m => m.round === GF_ROUND && m.bracket?.kind === 'final');
  const reset = matches.find(m => m.round === GF_RESET_ROUND && m.bracket?.kind === 'final');
  const third = matches.find(m => m.round === THIRD_PLACE_ROUND && m.bracket?.kind === 'final');

  let last: Match | undefined;
  let knockedOut: Match[];
  if (gf) {
    last = reset && !isDormantReset(reset) ? reset : gf;
    knockedOut = matches.filter(m => m.bracket?.kind === 'losers');
  } else {
    const top = Math.max(...matches.map(m => m.round));
    const finals = matches.filter(m => m.round === top);
    last = finals.length === 1 ? finals[0] : undefined;
    knockedOut = matches.filter(m => m !== last);
  }
  if (!last || !settled(last)) return [];

  const out: KnockoutPlace[] = [];
  const add = (place: number, id: string | null) => { if (id) out.push({ place, id, name: nameOf(id) }); };
  add(1, last.result.winnerId);
  add(2, loserOf(last));
  if (settled(third)) { add(3, third!.result.winnerId); add(4, loserOf(third!)); }
  const placed = new Set(out.map(p => p.id));
  let place = out.length + 1;
  for (const round of [...new Set(knockedOut.map(m => m.round))].sort((a, b) => b - a)) {
    const losers = knockedOut.filter(m => m.round === round && settled(m)).map(loserOf)
      .filter((id): id is string => !!id && !placed.has(id));
    const start = place;
    place += losers.length;
    let apart = 0;
    for (const m of playoffs) {
      if (settled(m) && !m.bracket!.place) continue; // it only leads to the match that decides
      for (const id of [m.result.winnerId, loserOf(m)]) {
        if (!settled(m) || !id || !losers.includes(id)) continue;
        placed.add(id); add(m.bracket!.place! + (id === m.result.winnerId ? 0 : 1), id); apart++;
      }
      if (!settled(m)) for (const id of [m.homeId, m.awayId]) if (id && losers.includes(id)) { placed.add(id); apart++; }
    }
    for (const id of losers) if (!placed.has(id)) { placed.add(id); add(start + apart, id); }
  }
  return out.sort((a, b) => a.place - b.place);
}

/** The places worth a mention on a screen: the podium, shared third included. */
export const podium = (places: KnockoutPlace[]): KnockoutPlace[] => places.filter(p => p.place <= 3);

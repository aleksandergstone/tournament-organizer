// Print/PDF rendering: a Report → one self-contained HTML document.
//
// Self-contained on purpose — no external fonts, stylesheets or images, because
// the same string is (a) shown in the in-app preview, (b) printed by Electron's
// printToPDF in an offscreen window, and (c) printed from a browser. What the
// organizer previews is exactly what comes out of the printer.
import { safeHtml } from './html';
import { Report, Section, cellString } from './output';
import { slugify } from './publish-slug';
import { getLocale, INTL_LOCALES, t } from '../i18n';

export function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

/** Only safe inline images reach the document (branding normalizes the rest). */
function safeImage(src: string | undefined | null): string {
  if (!src) return '';
  return /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/.test(src.trim()) ? src.trim() : '';
}

/** #rrggbb → rgba() so the accent can tint backgrounds without a colour lib. */
function tint(hex: string | undefined | null, alpha: number): string {
  if (!hex) return `rgba(31, 94, 255, ${alpha})`;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return `rgba(31, 94, 255, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/** Black or white, whichever reads better on a colour. */
function onColor(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return '#ffffff';
  const [r, g, b] = m.slice(1).map(x => { const v = parseInt(x, 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111111' : '#ffffff';
}

/** Suggested file name, e.g. `winter-league-table.pdf`. */
export function reportFileName(report: Report, ext: string): string {
  const base = slugify(report.meta.fileNameBase || report.meta.title).slice(0, 60) || 'tournament';
  return `${base}-${slugify(report.meta.kindLabel) || report.kind}${ext}`;
}

const CSS = `
  @page { size: A4 portrait; margin: 14mm 12mm 18mm; }
  /* A drawn bracket gets its own landscape page where the engine supports it,
     so the spider stays readable instead of being squeezed onto A4 portrait. */
  @page wide { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; font-family: "Segoe UI", Inter, Roboto, Arial, sans-serif;
    font-size: 10.5pt; line-height: 1.45; color: var(--ink); background: var(--bg);
  }
  /* The preview has no page margins of its own. */
  @media screen { body { padding: 18px 20px; } }
  .head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
          border-top: 7px solid var(--accent1); border-bottom: 1px solid var(--line); padding: 14px 0 12px; margin-bottom: 20px; }
  .head.head-top-left { justify-content: flex-start; }
  .head.head-top-right { justify-content: space-between; align-items: center; }
  .head.head-center { justify-content: center; flex-direction: column; align-items: center; }
  .head.head-none { justify-content: center; }
  .head.head-center .titles { text-align: center; }
  .head.head-center .titles .logo { display: block; margin: 0 auto 8px; }
  .head.head-top-right .titles { flex: 1; min-width: 0; }
  .head.head-top-right .logo { margin-left: auto; }
  .head img.logo { max-height: 64px; max-width: 170px; object-fit: contain; }
  .head .sponsor { margin-left: auto; max-height: 30px; max-width: 120px; object-fit: contain; }
  .head .titles { flex: 1; min-width: 0; }
  h1 { font-size: 20pt; line-height: 1.15; margin: 0; letter-spacing: -0.3px; }
  .kind { font-size: 11.5pt; font-weight: 600; color: var(--accent1); margin: 3px 0 0; }
  .subtitle { font-size: 11.5pt; margin: 2px 0 0; color: var(--ink); }
  .edition { font-size: 9.5pt; margin: 3px 0 0; color: var(--accent2); font-weight: 600; }
  .ctx, .hint, .generated { font-size: 9pt; color: var(--muted); margin: 4px 0 0; }
  .hint { font-style: italic; }
  section { margin-bottom: 24px; }
  section.break { break-before: page; page-break-before: always; }
  section.wide { page: wide; }
  .spider { margin: 4px 0 0; }
  h2 { font-size: 13pt; margin: 0 0 6px;
       break-after: avoid; page-break-after: avoid; }
  .sub { font-size: 9pt; color: var(--muted); margin: 0 0 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { text-align: left; background: var(--accent1); color: var(--on-accent); font-weight: 600;
       padding: 6px 8px; white-space: nowrap; }
  th:first-child { border-radius: 4px 0 0 0; } th:last-child { border-radius: 0 4px 0 0; }
  td { padding: 5.5px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  td.place { font-weight: 700; white-space: nowrap; } td.nowrap { white-space: nowrap; font-weight: 600; }
  tr.podium td.place { color: var(--accent1); font-size: 11pt; }
  td.net { font-weight: 700; }
  tbody tr:nth-child(even) td { background: var(--surface); }
  th.r, td.r { text-align: right; font-variant-numeric: tabular-nums; }
  th.c, td.c { text-align: center; }
  th.day-row, tr.day-row th { background: var(--accent2-soft); color: var(--accent2);
       font-size: 9.5pt;  }
  td.name { font-weight: 600; }
  .round { margin-top: 10px; break-inside: avoid; }
  .round h3 { font-size: 10.5pt; margin: 0 0 4px; color: var(--accent2); }
  .note { font-size: 8.5pt; color: var(--muted); margin: 6px 0 0; }
  .notes { border-left: 3px solid var(--accent2); padding: 4px 0 4px 10px; white-space: pre-wrap; }
  .regulation { margin: 10px 0; padding: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: 6px; }
  .regulation h1, .regulation h2, .regulation h3, .regulation h4 { color: var(--accent1); margin-top: 12px; }
  .regulation h1 { font-size: 14pt; }
  .regulation h2 { font-size: 12pt; }
  .regulation h3 { font-size: 11pt; }
  .regulation p { margin: 6px 0; }
  .regulation ul, .regulation ol { margin: 6px 0 6px 20px; }
  .regulation li { margin: 3px 0; }
  .regulation img { max-width: 100%; height: auto; border-radius: 4px; }
  .empty { font-size: 10pt; color: var(--muted); font-style: italic; }
  /* In the flow: pinned to the page it would cover the last lines of a full one. */
  /* One diploma is one landscape page: place, name and event, centred between two bars of colour. */
  .diploma { page: wide; height: 186mm; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 5mm;
             border-top: 9mm solid var(--accent1); border-bottom: 4mm solid var(--accent2); padding: 8mm 16mm; margin: 0; break-inside: avoid; }
  .diploma + .diploma { break-before: page; page-break-before: always; }
  .diploma .logo { max-height: 24mm; max-width: 70mm; object-fit: contain; }
  .diploma .word { font-size: 17pt; margin: 0; color: var(--muted); }
  .diploma .place { font-size: 34pt; font-weight: 700; line-height: 1.1; margin: 0; color: var(--accent1); }
  .diploma .who { font-size: 27pt; line-height: 1.2; margin: 0; max-width: 220mm; }
  .diploma .boat, .diploma .line { font-size: 13pt; margin: 0; }
  .diploma .line + .line { margin-top: -3mm; }
  .diploma .signs { display: flex; gap: 40mm; margin-top: 12mm; }
  .diploma .signs span { width: 62mm; border-top: 1px solid var(--ink); padding-top: 2mm; font-size: 9.5pt; color: var(--muted); }
  .foot { margin-top: 18px; padding-top: 4px;
          border-top: 1px solid var(--line); font-size: 8pt; color: var(--muted); }
`;

function tableHtml(s: Section): string {
  if (!s.columns || !s.rows) return '';
  const head = s.columns
    .map(c => `<th class="${c.align === 'right' ? 'r' : c.align === 'center' ? 'c' : ''}">${escapeHtml(c.label)}</th>`)
    .join('');
  // A repeating day banner: `thead` is re-printed by the browser on every page.
  const dayRow = s.headerRow
    ? `<tr class="day-row"><th colspan="${s.columns.length}">${escapeHtml(s.headerRow)}</th></tr>`
    : '';
  const ranked = [t('common.place'), t('sail.place')].includes(s.columns[0]?.key ?? '');
  const total = s.columns.length - 1;
  const body = s.rows.map(r => `<tr${ranked && Number(r[0]) <= 3 ? ' class="podium"' : ''}>` + r.map((v, i) => {
    const c = s.columns?.[i];
    const cls = c?.align === 'right' ? 'r' : c?.align === 'center' ? 'c' : (c?.key === 'name' || c?.key === 'home' || c?.key === 'away' ? 'name'
        : i === 0 && ranked ? 'place' : c?.key === t('sail.sailNumber') ? 'nowrap' : '')
        + (i === total && c?.key === t('sail.net') ? ' net' : '');
    return `<td class="${cls}">${escapeHtml(cellString(v))}</td>`;
  }).join('') + '</tr>').join('');
  return `<table><thead>${dayRow}<tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function roundsHtml(s: Section): string {
  return (s.rounds ?? []).map(r => `
    <div class="round">
      <h3>${escapeHtml(r.label || r.name)}</h3>
      <table><thead><tr><th class="r">${escapeHtml(t('doc.no'))}</th><th>${escapeHtml(t('common.home'))}</th><th class="c">${escapeHtml(t('common.score'))}</th><th>${escapeHtml(t('common.away'))}</th><th>${escapeHtml(t('common.status'))}</th></tr></thead>
      <tbody>${r.rows.map(m => `<tr><td class="r">${escapeHtml(m.no)}</td><td class="name">${escapeHtml(m.home)}</td>` +
        `<td class="c">${escapeHtml(m.score)}</td><td class="name">${escapeHtml(m.away)}</td>` +
        `<td>${escapeHtml(m.status)}</td></tr>`).join('')}</tbody></table>
      ${r.note ? `<p class="note">${escapeHtml(r.note)}</p>` : ''}
    </div>`).join('');
}

/** Renders a report to a complete, standalone HTML document. */
export function renderReportHtml(report: Report): string {
  const m = report.meta;
  const logo = safeImage(m.logoDataUrl), sponsor = safeImage(m.sponsorDataUrl);
  // The document carries the app's variable names so the drawn bracket is painted
  // in the event's colours too.
  const style = `:root { --accent1: ${m.accent1}; --on-accent: ${onColor(m.accent1)}; --accent-soft: ${tint(m.accent1, 0.1)}; --accent2: ${m.accent2}; --accent2-soft: ${tint(m.accent2, 0.1)};
    --acc: ${m.accent1}; --bg: ${m.background}; --panel: ${m.background}; --ink: ${m.ink}; --muted: ${m.muted}; --line: ${m.line}; --surface: ${m.surface}; }${m.background.toLowerCase() === '#ffffff' ? '' : `
  /* Print leaves the page margin white, so text needs its own distance from the coloured edge. */
  @media print { body { padding: 5mm; -webkit-box-decoration-break: clone; box-decoration-break: clone; } }`}`;
  const body = report.sections.map(s => (s.diploma ? `
    <section class="diploma">
      ${logo ? `<img class="logo" src="${logo}" alt="" />` : ''}
      <p class="word">${escapeHtml(t('dip.title'))}</p>
      <p class="place">${escapeHtml(s.diploma.place)}</p>
      <h1 class="who">${escapeHtml(s.diploma.name)}</h1>
      ${s.diploma.boat ? `<p class="boat">${escapeHtml(s.diploma.boat)}</p>` : ''}
      ${s.diploma.lines.map(x => `<p class="line">${escapeHtml(x)}</p>`).join('')}
      <div class="signs">${s.diploma.signatures.map(x => `<span>${escapeHtml(x)}</span>`).join('')}</div>
    </section>` : `
    <section class="${s.pageBreakBefore ? 'break' : ''}${s.bracket ? ' wide' : ''}">
      <h2>${escapeHtml(s.title)}</h2>
      ${s.sub ? `<p class="sub">${escapeHtml(s.sub)}</p>` : ''}
      ${s.columns && s.rows ? tableHtml(s) : ''}
      ${s.prose ? `<div class="regulation">${safeHtml(s.prose)}</div>` : ''}
      ${s.bracket ? `<div class="spider">${s.bracket}</div>` : ''}
      ${s.rounds && !s.bracket ? roundsHtml(s) : ''}
      ${s.note ? `<p class="note">${escapeHtml(s.note)}</p>` : ''}
    </section>`)).join('');
  const notes = m.notes ? `
    <section>
      <h2>${escapeHtml(t('doc.notes'))}</h2>
      <p class="notes">${escapeHtml(m.notes)}</p>
    </section>` : '';
  const foot = [m.footer, m.generatedLine].filter(Boolean).map(escapeHtml).join('  ·  ');
  const lang = INTL_LOCALES[getLocale()];
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8" />
<title>${escapeHtml(m.docTitle || m.title)} — ${escapeHtml(m.kindLabel)}</title>
<style>${style}${CSS}</style></head>
<body>${report.sections.some(s => s.diploma) ? body : `
  <div class="head head-${m.logoPlacement}">
    ${m.logoPlacement === 'top-left' && logo ? `<img class="logo" src="${logo}" alt="" />` : ''}
    <div class="titles${m.logoPlacement === 'center' ? ' centered' : ''}">
      ${m.logoPlacement === 'center' && logo ? `<img class="logo" src="${logo}" alt="" />` : ''}
      <h1>${escapeHtml(m.title)}</h1>
      <p class="kind">${escapeHtml(m.kindLabel)}</p>
      ${m.subtitle ? `<p class="subtitle">${escapeHtml(m.subtitle)}</p>` : ''}
      ${m.edition ? `<p class="edition">${escapeHtml(m.edition)}</p>` : ''}
      ${m.contextLine ? `<p class="ctx">${escapeHtml(m.contextLine)}</p>` : ''}
      ${m.headerNote ? `<p class="hint">${escapeHtml(m.headerNote)}</p>` : ''}
    </div>
    ${m.logoPlacement === 'top-right' && logo ? `<img class="logo" src="${logo}" alt="" />` : ''}
    ${sponsor ? `<img class="sponsor" src="${sponsor}" alt="" />` : ''}
  </div>
  ${body || '<p class="empty">' + t('doc.empty') + '</p>'}
  ${notes}
  ${foot ? `<div class="foot">${foot}</div>` : ''}`}
</body></html>`;
}

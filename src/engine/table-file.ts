// Entries from a spreadsheet: a CSV file or the first sheet of an .xlsx, read here on
// the device. Columns are found by their headings, in any of the app's languages.
import type { Domain } from './model';
import type { Boat, BoatClass, Sailor } from './types';
import { uid } from './types';
import { boatLabel, syncRaces } from './regatta';
import { opsOf, sameSail } from './regatta-ops';

export const TABLE_LIMIT = 5_000_000;

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  // The separator is the one the heading uses most outside quotes.
  const head = src.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  const sep = [';', '\t', ','].map(c => ({ c, n: head.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

/** The named files of a zip archive that `want` asks for, as text. */
async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const v = new DataView(buf), out = new Map<string, string>();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLen)).replace(/^\//, '');
    if (want(name)) {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = new Blob([new Uint8Array(buf, from, size)]);
      out.set(name, await (method === 0 ? new Response(data) : new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw')))).text());
    }
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  (hex || dec ? String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)) : NAMED[name] ?? all));
const tags = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))].map(m => ({ attrs: m[1] ?? '', body: m[2] ?? '' }));
const attr = (attrs: string, name: string) => unescape(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1] ?? '');
/** The text of a cell, without the phonetic hints Excel may store beside it. */
const textOf = (xml: string) => tags(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(x => unescape(x.body)).join('');

export async function parseXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const first = tags(files.get('xl/workbook.xml') ?? '', 'sheet')[0];
  const rel = tags(files.get('xl/_rels/workbook.xml.rels') ?? '', 'Relationship').find(r => first && attr(r.attrs, 'Id') === attr(first.attrs, 'r:id'));
  const path = rel ? attr(rel.attrs, 'Target').replace(/^\/?(xl\/)?/, 'xl/') : 'xl/worksheets/sheet1.xml';
  const sheet = files.get(path);
  if (sheet === undefined) throw new Error('no sheet');
  const shared = tags(files.get('xl/sharedStrings.xml') ?? '', 'si').map(x => textOf(x.body));
  return tags(sheet, 'row').map(r => {
    const row: string[] = [];
    for (const c of tags(r.body, 'c')) {
      const letters = /^[A-Z]+/.exec(attr(c.attrs, 'r'))?.[0];
      const col = letters ? [...letters].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length;
      const type = attr(c.attrs, 't'), value = unescape(tags(c.body, 'v')[0]?.body ?? '');
      if (col < 200) row[col] = (type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? textOf(c.body) : value).trim();
    }
    return Array.from(row, x => x ?? '');
  }).filter(r => r.some(Boolean));
}

export async function readTable(file: Blob): Promise<string[][]> {
  if (file.size > TABLE_LIMIT) throw new Error('too large');
  const buf = await file.arrayBuffer();
  if (buf.byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50) return parseXlsx(buf);
  // Excel on Windows still saves CSV in the old Central European code page.
  try { return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { return parseCsv(new TextDecoder('windows-1250').decode(buf)); }
}

// ---- columns ------------------------------------------------------------------

const HEADINGS = {
  cls: ['klasa', 'class', 'klasse', 'clase', 'boatclass', 'bootsklasse'],
  sail: ['nrzagla', 'numerzagla', 'nrnazaglu', 'numernazaglu', 'zagiel', 'sail', 'sailno', 'sailnumber', 'segelnummer', 'segelnr', 'vela', 'nvela', 'numerodevela'],
  helm: ['sternik', 'helm', 'skipper', 'helmsman', 'steuermann', 'steuerfrau', 'patron', 'timonel', 'zawodnik', 'imieinazwisko', 'nazwiskoiimie', 'name', 'nombre', 'sailor'],
  first: ['imie', 'firstname', 'givenname', 'vorname'], last: ['nazwisko', 'lastname', 'surname', 'familyname', 'nachname', 'apellido', 'apellidos'],
  crew: ['zaloga', 'zalogant', 'zaloganci', 'crew', 'crewname', 'mannschaft', 'vorschoter', 'tripulacion', 'tripulante', 'tripulantes'],
  club: ['klub', 'club', 'verein'],
  category: ['kategoria', 'kategorie', 'category', 'categories', 'categoria', 'grupawiekowa', 'agegroup', 'altersklasse'],
  rating: ['przelicznik', 'wspolczynnik', 'handicap', 'rating', 'tcf', 'py', 'gph', 'yardstick', 'coeficiente'],
  contact: ['kontakt', 'contact', 'contacto', 'email', 'mail', 'telefon', 'phone', 'telefono', 'tel'],
} as const;
type Column = keyof typeof HEADINGS;
const plainHead = (s: string) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[^a-z]/g, '');
const columnOf = (s: string) => (Object.keys(HEADINGS) as Column[]).find(k => (HEADINGS[k] as readonly string[]).includes(plainHead(s)));

export interface EntryRow { cls: string; sail: string; names: string[]; club: string; categories: string[]; rating: number | null; contact: string }
/** Rows as entries, or null when the first row has no headings we know. */
export function entryRows(table: string[][]): EntryRow[] | null {
  const head = (table[0] ?? []).map(columnOf);
  if (!head.includes('sail') && !head.includes('helm') && !head.includes('last')) return null;
  const several = (s: string) => s.split(/[,;/\n]/).map(x => x.trim()).filter(Boolean);
  return table.slice(1).map(r => {
    const all = (k: Column) => r.filter((x, i) => head[i] === k && x);
    const one = (k: Column) => all(k)[0] ?? '';
    const helm = one('helm') || [one('first'), one('last')].filter(Boolean).join(' ');
    // A single "helm" cell may already hold the whole crew.
    const names = [...several(helm), ...all('crew').flatMap(several)];
    const rating = Number(one('rating').replace(',', '.'));
    return {
      cls: one('cls'), sail: one('sail'), names, club: one('club'), categories: all('category').flatMap(several),
      rating: one('rating') && rating > 0 ? rating : null, contact: all('contact').join(', '),
    };
  }).filter(r => r.sail || r.names.length);
}

/** Adds the entries as boats. Classes and categories the event does not know yet are made on the way. */
export function addRows(d: Domain, rows: EntryRow[], classId: string): { domain: Domain; added: number; skipped: string[]; classes: string[] } {
  const classes: BoatClass[] = [...d.boatClasses ?? []], boats: Boat[] = [...d.boats ?? []];
  const made: string[] = [], skipped: string[] = [];
  const categories = [...opsOf(d).categories];
  for (const r of rows) {
    let cls = r.cls ? classes.find(c => sameSail(c.name, r.cls)) : classes.find(c => c.id === classId);
    if (!cls) {
      const size = Math.max(1, ...rows.filter(x => sameSail(x.cls, r.cls)).map(x => x.names.length));
      cls = { id: uid('class'), name: r.cls, crewSize: size };
      classes.push(cls); made.push(r.cls);
    }
    const [helm = '', ...rest] = r.names;
    const crew: Sailor[] = rest.map(name => ({ name, role: 'crew' }));
    const cats = r.categories.map(c => categories.find(x => sameSail(x, c)) ?? (categories.push(c), c));
    const boat: Boat = {
      id: uid('boat'), crewIds: [], active: true, classId: cls.id, sailNumber: r.sail, name: helm, crew, club: r.club || null,
      rating: r.rating, contact: r.contact || null, categories: cats,
    };
    const twin = boats.some(b => b.classId === boat.classId && (r.sail ? sameSail(b.sailNumber, r.sail) : !b.sailNumber && b.name.toLowerCase() === helm.toLowerCase()));
    if (twin) skipped.push(`${boatLabel(boat)} (${cls.name})`); else boats.push(boat);
  }
  const added = boats.length - (d.boats ?? []).length;
  return { domain: syncRaces({ ...d, boatClasses: classes, boats, regatta: { ...opsOf(d), categories } }), added, skipped, classes: made };
}

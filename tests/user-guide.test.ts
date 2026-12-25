// The guides name real buttons: a renamed button must not leave them behind.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { pl } from '../src/i18n/pl';

const bare = (s: string) => s.replace(/\s*\(\{n\}\)$/, '').replace(/\.$/, '');
// Bold words that are plain headings, not something on the screen.
const headings = /^(Zły wynik|Pomyłka przed|Ktoś |Na (telewizorze|telefonach|papierze)|Odinstalowanie|Wrong score|A slip|Somebody |On (a TV|phones|paper)|Uninstalling)/;

it.each([['USER_GUIDE.md', en], ['INSTRUKCJA.md', pl]] as const)('%s names only what is on the screen', (file, dict) => {
  const labels = new Set(Object.values(dict as Record<string, string>).map(bare));
  const bold = [...readFileSync(`docs/${file}`, 'utf8').matchAll(/\*\*(.+?)\*\*/g)].map(m => bare(m[1]!));
  expect(bold.length).toBeGreaterThan(30);
  expect(bold.filter(b => !headings.test(b) && !labels.has(b))).toEqual([]);
});

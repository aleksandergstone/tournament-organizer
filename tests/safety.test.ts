// What must never happen: results lost quietly, one event sent to another's link,
// or a project file from someone else running code.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { safeHtml } from '../src/engine/html';
import { DEFAULT_SETTINGS } from '../src/engine/types';
import { blankTournament } from '../src/engine/model';
import { parseProject, serializeProject, store } from '../src/engine/storage';
import { makePayload } from '../src/engine/sync';
import { resolveTarget } from '../src/engine/publisher';

describe('formatted text from a project file', () => {
  it('keeps what the editor makes and drops what could run', () => {
    expect(safeHtml('<h2>Rule 1</h2><p>Be <b>fair</b></p>')).toBe('<h2>Rule 1</h2><p>Be <b>fair</b></p>');
    expect(safeHtml('<p onclick="x()">a</p><script>alert(1)</script>')).toBe('<p>a</p>');
    expect(safeHtml('<img src=x onerror=alert(1)>')).toBe('<img>');
    expect(safeHtml('<a href="javascript:x()">a</a>')).toBe('<a>a</a>');
    expect(safeHtml('<svg onload=x()>')).not.toContain('<');
    expect(safeHtml('<img src="https://track.example/x.png">')).toBe('<img>');
  });
  it('keeps the line breaks of text typed without the editor', () => {
    expect(safeHtml('1. One\n2. a < b')).toBe('1. One<br>2. a &lt; b');
  });
});

const project = () => ({
  tournament: { ...blankTournament(), name: 'Cup' }, participants: [], groups: [], matches: [], audit: [], resources: [],
  settings: { ...DEFAULT_SETTINGS, publishToken: 'secret-token', publishOwnerKey: 'secret-key' },
});

describe('saving', () => {
  const real = globalThis.localStorage;
  beforeEach(() => { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('quota'); } } }); });
  afterEach(() => { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: real }); });
  it('reports a full storage instead of saying "saved"', () => {
    expect(() => store.saveProject({ v: 1, ...project() } as never)).toThrow('quota');
  });
});

it('a regatta survives being written to a file and read back', () => {
  const p = { ...project(), crews: [{ id: 'c1', name: 'A' }], races: [], sailingConfig: { x: 1 } };
  const { file } = parseProject(serializeProject(p as never));
  expect(file.crews).toEqual(p.crews);
  expect(file.sailingConfig).toEqual(p.sailingConfig);
});

it('the network copy carries no keys', () => {
  const text = JSON.stringify(makePayload(project() as never, '2026-01-01T00:00:00Z'));
  expect(text).not.toContain('secret-');
});

it('a deleted link does not leave an empty address behind', () => {
  expect(resolveTarget({ ...DEFAULT_SETTINGS, publishSlug: '' }, 'Club Final').slug).toBe('club-final');
});

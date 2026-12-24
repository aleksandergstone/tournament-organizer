// The app's side of the judges' panel: sets the password, and keeps fetching what the
// committee has recorded. Mounted once, so every screen reads the same record.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from './store';
import { isFleetRegatta } from '../engine/sailing-modes';
import { resolveTarget } from '../engine/publisher';
import { pullOffice, sendFile, setUpOffice, type SiteEntry, type SiteProtest } from '../engine/publish-client';
import { officeState, type Entry, type OfficeState } from '../engine/committee';
import { addProtest, deskOf, isDuelRegatta, movedStarts, officePlan, opsOf, setStarts, takeDesk, takeFinishes } from '../engine/regatta-ops';
import { getFile } from '../engine/file-store';
import type { BoatEntry, Protest } from '../engine/types';

export const POLL_MS = 12_000;
interface Feed { state: OfficeState; log: Entry[]; at: number | null; failed: boolean; on: boolean }
const C = createContext<Feed | null>(null);

const toProtest = (p: SiteProtest): Omit<Protest, 'no'> => ({
  id: p.id, at: p.at, kind: p.kind === 'redress' || p.kind === 'reopen' || p.kind === 'score' ? p.kind : 'protest', raceId: p.raceId, boatId: p.boatId, againstId: p.againstId,
  rule: p.rule, text: p.text, contact: p.contact, source: 'site', late: p.late, status: 'new', hearingAt: null, room: '', witnesses: p.witnesses ?? '', outcome: null, decision: '',
});
const toEntry = ({ names, ...e }: SiteEntry): BoatEntry => ({ ...e, sailors: names.map(name => ({ name, role: 'crew' as const })), status: 'new' });

/** `watch` only reads: the projector window must not write beside the main one. */
export function OfficeFeed({ children, watch = false }: { children: ReactNode; watch?: boolean }) {
  const { domain, settings, hasProject, update, setSettings } = useApp();
  const [log, setLog] = useState<Entry[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const fleet = hasProject && (isFleetRegatta(domain.tournament.format) || isDuelRegatta(domain));
  const shared = fleet && settings.publishEnabled === true && !!settings.publishSentAt;
  const codes = domain.regatta?.codes;
  const passwords = { race: settings.officePassword ?? '', jury: settings.juryPassword ?? '', desk: settings.deskPassword ?? '' };
  const setup = shared ? JSON.stringify({ passwords, codes: codes ?? {}, desk: deskOf(domain) }) : '';
  const on = shared && (Object.values(passwords).some(Boolean) || Object.keys(codes ?? {}).length > 0 || opsOf(domain).entryOpen);
  const latest = useRef({ domain, settings, setup }); latest.current = { domain, settings, setup };
  const told = useRef('');
  const id = domain.tournament.id;

  useEffect(() => { setLog([]); setAt(null); setFailed(false); told.current = ''; }, [id]);
  useEffect(() => {
    // A page that never had a panel has nothing to set up; one whose password was cleared must be told.
    if (!shared || (!on && !told.current)) return;
    let stopped = false;
    let timer = 0;
    const round = async () => {
      const now = latest.current;
      const target = resolveTarget(now.settings, now.domain.tournament.name);
      try {
        const key = `${target.slug}|${now.setup}`;
        if (!watch && told.current !== key) { await setUpOffice(target, JSON.parse(now.setup)); told.current = key; }
        const got = await pullOffice(target, watch ? [] : opsOf(now.domain).entries.filter(e => e.status !== 'new').map(e => e.id));
        if (stopped) return;
        setLog(old => (old.length === got.log.length ? old : got.log)); setAt(Date.now()); setFailed(false);
        if (watch) { timer = window.setTimeout(round, POLL_MS); return; }
        const d = latest.current.domain;
        const known = new Set(opsOf(d).protests.map(p => p.id));
        const fresh = got.protests.filter(p => !known.has(p.id));
        if (fresh.length) update(x => fresh.reduce((y, p) => addProtest(y, toProtest(p)), x), 'protest.received');
        const seen = new Set(opsOf(d).entries.map(e => e.id));
        const entered = got.entries.filter(e => !seen.has(e.id));
        if (entered.length) update(x => ({ ...x, regatta: { ...opsOf(x), entries: [...opsOf(x).entries, ...entered.map(toEntry)] } }), 'entry.received');
        if (takeDesk(d, got.log) !== d) update(x => takeDesk(x, got.log), 'desk.edit');
        const seenNow = (x: typeof d) => officeState(officePlan(x), got.log, Date.now());
        const moved = movedStarts(d, seenNow(d));
        if (Object.keys(moved).length) update(x => setStarts(x, moved), 'race.moved');
        if (takeFinishes(d, seenNow(d)) !== d) update(x => takeFinishes(x, seenNow(x)), 'race.finish');
      } catch { if (!stopped) setFailed(true); }
      if (!stopped) timer = window.setTimeout(round, POLL_MS);
    };
    void round();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [id, shared, on, setup, settings.publishSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // PDFs travel on their own, once: they are far too heavy for every publish.
  const files = domain.tournament.files;
  useEffect(() => {
    if (watch || !hasProject || !settings.publishEnabled || !settings.publishSentAt || !settings.publishSlug) return;
    const slug = settings.publishSlug;
    const want = (files ?? []).map(f => `${slug}/${f.id}`), have = (settings.publishFiles ?? []).filter(k => k.startsWith(`${slug}/`));
    const step = want.find(k => !have.includes(k)) ?? have.find(k => !want.includes(k));
    if (!step) return;
    let stopped = false;
    void (async () => {
      const fileId = step.slice(slug.length + 1), adding = want.includes(step);
      const blob = adding ? await getFile(fileId).catch(() => null) : null;
      if (adding && !blob) return;
      try { await sendFile(resolveTarget(settings, domain.tournament.name), fileId, blob); } catch { return; }
      if (!stopped) setSettings({ ...latest.current.settings, publishFiles: adding ? [...have, step] : have.filter(k => k !== step) });
    })();
    return () => { stopped = true; };
  }, [hasProject, files, settings.publishEnabled, settings.publishSentAt, settings.publishSlug, settings.publishFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const feed = useMemo(() => ({ state: officeState(officePlan(domain), fleet ? log : [], Date.now()), log, at, failed, on }), [domain, fleet, log, at, failed, on]);
  return <C.Provider value={feed}>{children}</C.Provider>;
}
export function useOffice(): Feed { const v = useContext(C); if (!v) throw new Error('no office feed'); return v; }

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, AuditEntry, DEFAULT_SETTINGS, nowIso, uid} from '../engine/types';
import { resolveTarget, sendSnapshot, snapshotFor, publishLogo } from '../engine/publisher';
import { Domain, blankTournament, sailingPart } from '../engine/model';
import { duelFormat, isSailingFormat } from '../engine/sailing-modes';
import { disk, log, preferencesOf } from '../engine/storage';
import { initHistory, commit, undo, redo, canUndo, canRedo, Snapshot } from '../engine/history';
import { computeStandings } from '../engine/standings';
import { StandingRow } from '../engine/types';
import { parseProject } from '../engine/storage';
import { ProjectFile } from '../engine/types';
import { t, resolveLocale, setLocale } from '../i18n';
export type Screen = 'home'|'wizard'|'overview'|'participants'|'rules'|'bracket'|'matches'|'standings'|'export'|'personalize'|'settings'|'import'|'schedule'|'codes'|'regulation'|'publish'|'display'|'sailing-wizard'|'sailing-overview'|'sailing-boats'|'sailing-races'|'sailing-standings'|'sailing-settings'|'sailing-schedule'|'sailing-office'|'sailing-protests'|'sailing-desk'|'sailing-board'|'season'|'tournament-type';
/** Landing screen for a persisted project, based on the data model it uses. */
export function overviewScreenForFormat(format: string): Screen {
  return isSailingFormat(format) ? 'sailing-overview' : 'overview';
}
/**
 * The settings for a project that has just been opened. How the app looks and
 * behaves stays as the organizer set it; only the publishing state is the
 * project's own, so one tournament can never be sent to another one's link.
 */
function settingsFor(current: AppSettings, file?: AppSettings): AppSettings {
  return { ...DEFAULT_SETTINGS, ...file, ...preferencesOf(current) };
}
interface Ctx { domain: Domain; settings: AppSettings; screen: Screen; go(s: Screen): void;
  /** Steps back through the screens the organizer opened (Android's back button). */
  back(): boolean;
update(fn: (d: Domain) => Domain, msg?: string): void; setSettings(s: AppSettings): void;
undo_(): void; redo_(): void; canUndo: boolean; canRedo: boolean; standings: StandingRow[];
save(): void; dirty: boolean; lastSaved: string|null; saveError: string|null;
newProject(t: Domain['tournament'], initial?: Partial<Domain>, firstScreen?: Screen): void;
openProject(id: string): boolean; closeProject(): void; deleteProject(id: string): void;
importJson(j: string): string[]; importFile(text: string, path: string): string[]; hasProject: boolean;
projectFile(): ProjectFile; applyMerged(f: ProjectFile, msg: string): void;
focusMatch: string | null; setFocusMatch(id: string | null): void; }
const C = createContext<Ctx|null>(null);

// One place that turns the in-memory project into the portable file format —
// used by autosave, .top.json export and LAN sync.
export function fileOf(d: Domain, s: AppSettings): ProjectFile {
  return {
    version: 1, app: 'tournament-organizer',
    tournament: d.tournament, participants: d.participants, groups: d.groups,
    matches: d.matches, audit: d.audit, settings: s, resources: d.resources ?? [],
    ...sailingPart(d),
  };
}
function fromFile(f: ProjectFile): Domain {
  return {
    // Match racing and the like used to have formats of their own; the ordinary draw runs them now.
    tournament: { ...f.tournament, format: duelFormat(f.tournament.format) ?? f.tournament.format }, participants: f.participants, groups: f.groups,
    matches: f.matches, audit: f.audit, resources: f.resources ?? [],
    ...sailingPart(f),
  };
}
export function Provider({ children }: { children: React.ReactNode }) {
  const [hist, setHist] = useState<Snapshot<Domain>>(() => initHistory({ tournament: blankTournament(), participants: [], groups: [], matches: [], audit: [], resources: [] }));
  const [settings, setS] = useState<AppSettings>(() => ({ ...DEFAULT_SETTINGS, ...disk.loadPrefs() }));
  const [screen, setScreen] = useState<Screen>('home');
  const [dirty, setDirty] = useState(false);
  const [lastSaved, setLast] = useState<string|null>(null);
  const [saveError, setSaveError] = useState<string|null>(null);
  const [hasProject, setHas] = useState(false);
  const [focusMatch, setFocusMatch] = useState<string | null>(null); // QR deep link target
  const [listTick, setListTick] = useState(0); // bumps to refresh recent-projects lists
  // Where the organizer has been, so the phone's back button walks out of a
  // screen instead of closing the app. Refs, not state: a tap must not wait for
  // a re-render, and React may call an updater twice in development.
  const navStack = useRef<Screen[]>([]);
  const screenRef = useRef<Screen>('home');
  const go = useCallback((s: Screen) => {
    const from = screenRef.current;
    if (from === s) return;
    if (from !== 'home') navStack.current = [...navStack.current, from].slice(-25);
    screenRef.current = s;
    setScreen(s);
  }, []);
  const back = useCallback((): boolean => {
    const stack = navStack.current;
    const previous = stack[stack.length - 1];
    if (!previous) return false;
    navStack.current = stack.slice(0, -1);
    screenRef.current = previous;
    setScreen(previous);
    return true;
  }, []);
  /** Opening or closing a project starts a fresh trail — nothing to go back to. */
  const jump = useCallback((s: Screen) => {
    navStack.current = [];
    screenRef.current = s;
    setScreen(s);
  }, []);
  const hr = useRef(hist); hr.current = hist;
  const sr = useRef(settings); sr.current = settings;
  // Theme preference takes effect immediately (data-theme on <html>).
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  // Language does the same: the active locale is module state in src/i18n, so
  // every `useT()` re-renders at once — no reload, and "system" is re-checked
  // whenever the preference changes.
  useEffect(() => {
    setLocale(resolveLocale(settings.locale));
  }, [settings.locale]);
  const persist = useCallback((d: Domain, s: AppSettings) => {
    if (!d.tournament.name) return;
    try {
      const f: ProjectFile = { ...fileOf(d, s), tournament: { ...d.tournament, updatedAt: nowIso() } };
      disk.saveProject(f); setLast(nowIso()); setDirty(false); setSaveError(null);
    } catch (e) {
      // Never lose the in-memory project silently: keep it dirty, tell the user.
      setSaveError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    if (!settings.autosave || !hasProject || !dirty) return;
    const t = window.setTimeout(() => persist(hr.current.present, sr.current), 800);
    return () => window.clearTimeout(t);
  }, [dirty, hasProject, hist.present, settings.autosave, persist]);
  /** The last edits are less than a second old and not on disk yet: write them before leaving. */
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const flush = useCallback(() => {
    if (dirtyRef.current && hr.current.present.tournament.name) persist(hr.current.present, sr.current);
  }, [persist]);
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [flush]);
  /**
   * Automatic publishing.
   *
   * Sharing used to mean pressing a button after every result, which is exactly the
   * moment an organizer is busiest. While sharing is on, a change to the project is
   * sent to the public page by itself — four seconds after the last edit, so a burst
   * of typing or a set of results costs one publish rather than twenty.
   *
   * Three things keep it quiet:
   *   * the timer is cancelled and restarted on every change, so only the settled
   *     state is ever sent;
   *   * the state that was last sent is remembered, so nothing is sent twice;
   *   * the latest project and settings are read from refs at send time, so a
   *     publish can never carry a stale revision — which the site would refuse as
   *     an older snapshot and leave the page quietly out of date.
   *
   * A failure is not reported here: the page keeps showing the last good results,
   * and a lost connection is tried again until it works. An organizer who is offline sees nothing
   * happen, which is the honest outcome.
   */
  const autoSent = useRef('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!settings.publishEnabled || !hasProject) return;
    // The revision is a result of sending, so it must not be a reason to send again.
    const key = `${hist.present.tournament.id}|${hist.present.tournament.updatedAt}|${settings.publishVisibility ?? ''}`;
    if (autoSent.current === key) return;
    // The projector window shows the project; it never speaks for it.
    if (window.location.hash === '#display') return;
    const timer = window.setTimeout(async () => {
      const now = sr.current;
      const domain = hr.current.present;
      if (!now.publishEnabled) return;
      const target = resolveTarget(now, domain.tournament.name);
      const logo = await publishLogo(domain.tournament);
      const snapshot = snapshotFor(domain, now, target, logo);
      const outcome = await sendSnapshot(target, snapshot);
      // Another project may have been opened while this one was on its way.
      if (outcome.ok && hr.current.present.tournament.id === domain.tournament.id) {
        autoSent.current = key;
        setS(s => ({ ...s, publishRevision: outcome.revision, publishSentAt: nowIso() }));
        setDirty(true);
      } else if (!outcome.ok && outcome.problem === 'network') {
        // Out of range on the water: keep trying, so the page catches up by itself.
        window.setTimeout(() => setRetry(n => n + 1), 15_000);
      }
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [hist.present, settings.publishEnabled, settings.publishVisibility, hasProject, retry]);
  const update = useCallback((fn: (d: Domain) => Domain, msg?: string) => {
    setHist(h => { const n = structuredClone(fn(structuredClone(h.present))); n.tournament.updatedAt = nowIso(); if (msg) n.audit = log(n.audit, msg); return commit(h, n); });
    setDirty(true); setHas(true);
  }, []);
  const ctx: Ctx = useMemo(() => ({
    domain: hist.present, settings, screen, go, back, update,
    setSettings: (s) => { setS(s); disk.savePrefs(s); setDirty(true); },
    undo_: () => { setHist(h => undo(h)); setDirty(true); },
    redo_: () => { setHist(h => redo(h)); setDirty(true); },
    canUndo: canUndo(hist), canRedo: canRedo(hist),
    standings: computeStandings(hist.present.participants, hist.present.matches, hist.present.tournament.rules),
    save: () => persist(hist.present, settings), dirty, lastSaved, saveError,
    projectFile: () => fileOf(hist.present, settings),
    applyMerged: (f, msg) => {
      const d = fromFile(f);
      setHist(initHistory({ ...d, audit: log(d.audit, 'lan.sync', msg) }));
      setDirty(true); setHas(true); setSaveError(null);
    },
    newProject: (t, initial = {}, firstScreen = 'participants') => {
      flush();
      setHist(initHistory({
        ...initial,
        tournament: t,
        participants: initial.participants ?? [],
        groups: initial.groups ?? [],
        matches: initial.matches ?? [],
        audit: log(initial.audit ?? [], 'project.created', t.name),
        resources: initial.resources ?? [],
      }));
      setS(s => settingsFor(s)); setSaveError(null); setDirty(true); setHas(true); jump(firstScreen);
    },
    openProject: (id) => { flush(); const f = disk.load(id); if (!f) return false;
      setHist(initHistory(fromFile(f)));
      setS(s => settingsFor(s, f.settings)); setSaveError(null); setDirty(false); setHas(true); setLast(f.tournament.updatedAt); jump(overviewScreenForFormat(fromFile(f).tournament.format)); return true; },
    closeProject: () => { flush(); setHist(initHistory({ tournament: blankTournament(), participants: [], groups: [], matches: [], audit: [], resources: [] })); setS(s => settingsFor(s)); setDirty(false); setHas(false); jump('home'); },
    deleteProject: (id) => {
      // Left open, a deleted project would come back with its next autosave.
      if (hr.current.present.tournament.id === id) { setHist(initHistory({ tournament: blankTournament(), participants: [], groups: [], matches: [], audit: [], resources: [] })); setS(s => settingsFor(s)); setDirty(false); setHas(false); }
      try { disk.remove(id); } catch { /* deletion is best-effort; refresh shows reality */ } finally { setListTick(t => t + 1); } },
    importJson: (j) => { const { file, warnings } = parseProject(j); flush();
      setHist(initHistory(fromFile(file)));
      setS(s => settingsFor(s, file.settings)); setDirty(true); setHas(true); jump(overviewScreenForFormat(fromFile(file).tournament.format)); return warnings; },
    importFile: (text, path) => { const { file, warnings } = parseProject(text); flush();
      const all = [...warnings];
      if (file.tournament.name === '' || file.tournament.name === '(untitled)') all.push(t('store.openedNoName', { path }));
      else all.push(t('store.openedPath', { path }));
      setHist(initHistory({ ...fromFile(file), audit: [...file.audit, { id: uid('a'), at: nowIso(), action: 'project.opened-file', detail: path }] }));
      setS(s => settingsFor(s, file.settings)); setDirty(true); setHas(true); jump(overviewScreenForFormat(fromFile(file).tournament.format)); return all; },
    hasProject,
    focusMatch,
    setFocusMatch,
  }), [hist, settings, screen, update, persist, flush, dirty, lastSaved, saveError, hasProject, listTick, focusMatch]);
  return <C.Provider value={ctx}>{children}</C.Provider>;
}
export function useApp(): Ctx { const v = useContext(C); if (!v) throw new Error('no provider'); return v; }
export function pnameOf(m: Map<string,string>, id: string|null): string { if (!id) return t('common.tbd'); return m.get(id) ?? t('common.unknown'); }

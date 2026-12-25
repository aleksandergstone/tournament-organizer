import { useEffect, useState, type ReactNode } from 'react';
import { overviewScreenForFormat, useApp, Screen } from './state/store';
import { Mark } from './ui/brand';
import { APP_NAME, APP_VERSION } from './version';
import Home from './ui/Home';
import Wizard from './ui/Wizard';
import Overview from './ui/Overview';
import Participants from './ui/Participants';
import Rules from './ui/Rules';
import Bracket from './ui/Bracket';
import Matches from './ui/Matches';
import RegulationTab from './ui/Regulation';
import Standings from './ui/Standings';
import Output from './ui/Output';
import Personalize from './ui/Personalize';
import Publish from './ui/Publish';
import Settings from './ui/Settings';
import Import from './ui/Import';
import Schedule from './ui/Schedule';
import ComingSoon from './ui/ComingSoon';
import ErrorBoundary from './ui/ErrorBoundary';
import { Alert } from './ui/kit';
import { parseDeepLink, resolveDeepLink } from './engine/deeplink';
import { hasBracket, hasPointTable } from './engine/generate';
import { isNativeApp } from './engine/mobile-bridge';
import { App as CapacitorApp } from '@capacitor/app';
import { nowIso } from './engine/types';
import { useT, type Dict } from './i18n';
import Guide from './ui/Guide';
import Display from './ui/Display';
import SailingWizard from './ui/sailing/SailingWizard';
import SailingOverview from './ui/sailing/SailingOverview';
import SailingBoats from './ui/sailing/SailingBoats';
import SailingRaces from './ui/sailing/SailingRaces';
import SailingStandings from './ui/sailing/SailingStandings';
import SailingSettings from './ui/sailing/SailingSettings';
import SailingSchedule from './ui/sailing/SailingSchedule';
import SailingOffice from './ui/sailing/SailingOffice';
import SailingProtests from './ui/sailing/SailingProtests';
import SailingDesk from './ui/sailing/SailingDesk';
import SailingBoard from './ui/sailing/SailingBoard';
import Season from './ui/Season';
import { isDuelRegatta } from './engine/regatta-ops';
import { OfficeFeed } from './state/office';
import { isFleetRegatta } from './engine/sailing-modes';
import { disk } from './engine/storage';
import type { Domain } from './engine/model';

type NavGroup = { title: keyof Dict; items: [Screen, keyof Dict][] };

/**
 * The menu of one project, grouped by when the organizer needs it: before the
 * event, during it, and when showing it to others. Only screens that do
 * something for this format are listed.
 */
export function navFor(d: Domain): NavGroup[] {
  const f = d.tournament.format;
  const share: NavGroup = { title: 'nav.groupShare', items: [['export', 'nav.output'], ['personalize', 'nav.personalize'], ['publish', 'nav.publish']] };
  if (isFleetRegatta(f)) {
    return [
      { title: 'nav.groupSetup', items: [['sailing-overview', 'nav.overview'], ['sailing-boats', 'sail.boats'], ['sailing-desk', 'desk.title'], ['sailing-schedule', 'nav.raceSchedule'], ['sailing-settings', 'nav.rules'], ['regulation', 'nav.regulation']] },
      { title: 'nav.groupPlay', items: [['sailing-office', 'office.title'], ['sailing-races', 'sail.races'], ['sailing-board', 'board.title'], ['sailing-protests', 'prot.title'], ['sailing-standings', 'nav.standings'], ['season', 'series.title'], ['display', 'nav.display']] },
      share,
    ];
  }
  return [
    { title: 'nav.groupSetup', items: [['overview', 'nav.overview'], ['participants', 'nav.participants'], ['rules', 'nav.rules'], ['regulation', 'nav.regulation']] },
    { title: 'nav.groupPlay', items: [
      ['schedule', 'nav.schedule'], ...(isDuelRegatta(d) ? [['sailing-office', 'office.title'] as [Screen, keyof Dict]] : []), ['matches', 'nav.results'],
      ...(isDuelRegatta(d) ? [['sailing-board', 'board.title'], ['sailing-protests', 'prot.title']] as [Screen, keyof Dict][] : []),
      ...(hasBracket(f) ? [['bracket', 'nav.bracket'] as [Screen, keyof Dict]] : []),
      ['standings', hasPointTable(f) ? 'nav.standings' : 'st.finalTitle'], ['display', 'nav.display'],
    ] },
    share,
  ];
}

/** Screens that belong to the app rather than to the open project. */
const APP_SCREENS: ReadonlySet<Screen> = new Set(['home', 'wizard', 'settings', 'import', 'sailing-wizard', 'codes']);

/** The projector window: the project that is open next door, refreshed as it is saved. */
function DisplayWindow() {
  const { openProject, hasProject } = useApp();
  useEffect(() => {
    const load = () => { const id = disk.lastOpenId(); if (id) openProject(id); };
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return hasProject ? <OfficeFeed watch><Display /></OfficeFeed> : null;
}

export default function App() {
  const { screen, go, back, undo_, redo_, canUndo, canRedo, save, dirty, lastSaved, saveError, hasProject,
    domain, update, setFocusMatch } = useApp();
  const t = useT();
  const [linkMsg, setLinkMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // The project that was open when the first-tournament guide started; null while it is off.
  const [guide, setGuide] = useState<string | null>(null);
  const startGuide = () => { setGuide(domain.tournament.id); go('wizard'); };

  // On a phone the hardware back button walks out of a screen; at the Home
  // screen it falls through to Android, which closes the app.
  useEffect(() => {
    if (!isNativeApp()) return;
    let detach: (() => void) | undefined;
    void CapacitorApp.addListener('backButton', () => { back(); })
      .then(handle => { detach = () => { void handle.remove(); }; });
    return () => detach?.();
  }, [back]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo_(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo_(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [undo_, redo_, save]);

  // QR deep link: to://<project>/<kind>/<id> → jump straight to the target.
  useEffect(() => {
    const raw = decodeURIComponent(window.location.hash.replace(/^#/, '')).trim();
    if (!raw || raw === 'display') return;
    window.history.replaceState(null, '', window.location.pathname);
    const parsed = parseDeepLink(raw);
    if (!parsed.ok) { setLinkMsg({ kind: 'err', text: parsed.error }); return; }
    if (!hasProject) {
      setLinkMsg({ kind: 'err', text: t('link.projectMissing') });
      return;
    }
    const action = resolveDeepLink(parsed.link, {
      id: domain.tournament.id,
      participants: domain.participants,
      matches: domain.matches,
      resources: domain.resources ?? [],
    });
    if (action.kind === 'error') { setLinkMsg({ kind: 'err', text: action.message }); return; }
    if (action.kind === 'checkin') {
      const p = domain.participants.find(x => x.id === action.participantId);
      update(d => ({
        ...d,
        participants: d.participants.map(x => (x.id === action.participantId
          ? { ...x, active: true, withdrawnRound: null, modifiedAt: nowIso() } : x)),
      }), `checkin ${p?.name ?? action.participantId}`);
      setLinkMsg({ kind: 'ok', text: t('link.checkedIn', { name: p?.name ?? t('common.unknown') }) });
      go('participants');
    } else if (action.kind === 'match') {
      setFocusMatch(action.matchId);
      setLinkMsg({ kind: 'ok', text: t('link.matchOpened') });
      go('matches');
    } else {
      setLinkMsg({ kind: 'ok', text: t('link.scheduleOpened') });
      setFocusMatch(null);
      go('schedule');
    }
  }, [hasProject, domain, update, go, setFocusMatch]);

  if (window.location.hash === '#display') return <DisplayWindow />;
  if (screen === 'display' && hasProject) return <OfficeFeed><Display /></OfficeFeed>;

  const inProject = hasProject && !APP_SCREENS.has(screen);
  return (
    <OfficeFeed>
      <div className="topbar">
        <button className="brand" onClick={() => go('home')} title={`${APP_NAME} ${APP_VERSION}`}
          aria-current={screen === 'home' ? 'page' : undefined}><Mark />{t('nav.allEvents')}</button>
        {hasProject && domain.tournament.name ? (
          <button className="topbar-proj" title={t('nav.openTournament')}
            onClick={() => go(overviewScreenForFormat(domain.tournament.format))}>{domain.tournament.name}</button>
        ) : null}
        <span className="sp" />
        <span className="acts">
          {hasProject && <>
            <button onClick={undo_} disabled={!canUndo} title={t('nav.undo') + ' (Ctrl+Z)'}>{t('nav.undo')}</button>
            <button onClick={redo_} disabled={!canRedo} title={t('nav.redo') + ' (Ctrl+Y)'}>{t('nav.redo')}</button>
            <button onClick={save} title={t('nav.saveNow')} className={dirty ? 'primary-save' : ''}>
              {dirty ? t('common.unsaved') : t('common.saved')}
              {!dirty && lastSaved ? ' ' + new Date(lastSaved).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
            </button>
            <span className="divider" />
          </>}
          <button onClick={() => go('settings')} className={screen === 'settings' ? 'on' : ''}
            aria-current={screen === 'settings' ? 'page' : undefined}>{t('nav.settings')}</button>
        </span>
      </div>
      <div className={inProject ? 'shell' : undefined}>
        {inProject && (
          <nav className="sidenav" aria-label={t('nav.projectMenu')}>
            {navFor(domain).map(group => (
              <div className="nav-group" key={group.title}>
                <h2>{t(group.title)}</h2>
                {group.items.map(([k, label]) => (
                  <button key={k} className={screen === k ? 'on' : ''} aria-current={screen === k ? 'page' : undefined}
                    onClick={() => go(k)}>{t(label)}</button>
                ))}
              </div>
            ))}
          </nav>
        )}
        <main>
          {guide !== null && <Guide startedOn={guide} onEnd={() => setGuide(null)} />}
          {(saveError || linkMsg) && (
            <div className="wrap" style={{ paddingTop: 14, paddingBottom: 0 }}>
              {saveError && (
                <Alert tone="err" title={t('error.save.title')}>
                  {t('error.save.body', { action: t('error.save.action') })}
                </Alert>
              )}
              {linkMsg && (
                <Alert tone={linkMsg.kind === 'err' ? 'err' : 'ok'}>
                  {linkMsg.kind === 'err' ? <b>{t('link.failed')}</b> : null}{linkMsg.text}
                </Alert>
              )}
            </div>
          )}
          {/* A crash on one screen must leave the menu and every other screen usable. */}
          <ErrorBoundary key={screen}>{screenFor(screen, hasProject, startGuide)}</ErrorBoundary>
        </main>
      </div>
    </OfficeFeed>
  );
}

function screenFor(screen: Screen, hasProject: boolean, startGuide: () => void): ReactNode {
  switch (screen) {
    case 'wizard': return <Wizard />;
    case 'settings': return <Settings />;
    case 'import': return <Import />;
    case 'sailing-wizard': return <SailingWizard />;
    case 'codes': return <ComingSoon title="codes" />;
  }
  if (!hasProject) return <Home onGuide={startGuide} />;
  switch (screen) {
    case 'overview': return <Overview />;
    case 'participants': return <Participants />;
    case 'rules': return <Rules />;
    case 'bracket': return <Bracket />;
    case 'matches': return <Matches />;
    case 'standings': return <Standings />;
    case 'regulation': return <RegulationTab />;
    case 'schedule': return <Schedule />;
    case 'export': return <Output />;
    case 'personalize': return <Personalize />;
    case 'publish': return <Publish />;
    case 'sailing-overview': return <SailingOverview />;
    case 'sailing-boats': return <SailingBoats />;
    case 'sailing-races': return <SailingRaces />;
    case 'sailing-standings': return <SailingStandings />;
    case 'sailing-settings': return <SailingSettings />;
    case 'sailing-schedule': return <SailingSchedule />;
    case 'sailing-office': return <SailingOffice />;
    case 'sailing-protests': return <SailingProtests />;
    case 'sailing-desk': return <SailingDesk />;
    case 'sailing-board': return <SailingBoard />;
    case 'season': return <Season />;
    default: return <Home onGuide={startGuide} />;
  }
}

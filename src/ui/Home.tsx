// Home — start something new, or carry on with an event kept on this device.
import { useState } from 'react';
import { useApp } from '../state/store';
import { disk, StoredProjectMeta } from '../engine/storage';
import { desktop } from '../engine/desktop';
import { APP_NAME, APP_VERSION } from '../version';
import { describeEvent } from '../engine/generate';
import { useT } from '../i18n';
import { Alert, Empty, Panel, type Tone } from './kit';
import { FloorLines, Way } from './brand';
import HeroBracket from './HeroBracket';
import SupportBanner from './SupportBanner';

function when(iso: string, t: ReturnType<typeof useT>): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return t('app.unknownDate');
  const now = new Date();
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay(d, now)) return t('app.today', { time });
  if (sameDay(d, new Date(now.getTime() - 86_400_000))) return t('app.yesterday', { time });
  return d.toLocaleDateString([], {
    day: 'numeric', month: 'short',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** Where the event stands, read from its own results rather than guessed. */
function eventStatus(p: StoredProjectMeta, t: ReturnType<typeof useT>): { label: string; tone: Tone } {
  if (p.archived || (p.matches > 0 && p.played === p.matches)) return { label: t('home.statusFinished'), tone: 'ok' };
  if (p.played > 0) return { label: t('home.statusRunning'), tone: 'info' };
  return p.matches > 0
    ? { label: t('home.statusReady'), tone: 'info' }
    : { label: t('home.statusPreparing'), tone: 'neutral' };
}

export default function Home({ onGuide }: { onGuide(): void }) {
  const { go, openProject, deleteProject, settings, importFile } = useApp();
  const t = useT();
  const [err, setErr] = useState('');
  const [list, setList] = useState<StoredProjectMeta[]>(() => disk.list());

  const askDel = (id: string, name: string) => {
    if (settings.confirmDestructive && !window.confirm(t('home.deleteConfirm', { name }))) return;
    deleteProject(id);
    setList(disk.list());
  };
  const openFromFile = async () => {
    setErr('');
    try {
      const f = await desktop.openText();
      if (f) importFile(f.text, f.path);
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('error.fileOpen'));
    }
  };

  return (
    <>
    <header className={'floor' + (list.length ? ' has-events' : '')}>
      <FloorLines />
      <div className="floor-in">
        <div className="start">
          <h1>{t('home.headline')}</h1>
          <p>{t('app.tagline')}</p>
          <button className="start-main" onClick={() => go('wizard')}>
            <b>{t('home.createTournament')}</b>
            <span>{t('home.typeUniversalPurpose')}</span>
          </button>
          <div className="row">
            <button className="btn" onClick={onGuide}>{t('guide.start')}</button>
            <button className="btn" onClick={openFromFile}>{t('home.openFile')}</button>
          </div>
          <button className="start-side" onClick={() => go('sailing-wizard')}>{t('home.typeSailing')}</button>
        </div>
        <HeroBracket />
      </div>
    </header>
    <div className="wrap">
      {err && <Alert tone="err" title={t('home.couldNotOpen')}>{err}</Alert>}
      <Panel title={t('home.recentEvents')}>
        {list.length === 0 ? (
          <Empty title={t('home.emptyTitle')} hint={t('home.emptyHint')} />
        ) : (
          <ul className="event-list">
            {list.map(p => {
              const status = eventStatus(p, t);
              const name = p.name || t('app.untitled');
              return (
                <li key={p.id}>
                  <button className="event-open" onClick={() => { setErr(''); if (!openProject(p.id)) setErr(t('error.projectOpen')); }}>
                    <span className="proj-name">{name}</span>
                    <span className="proj-meta">
                      {p.format ? describeEvent({ format: p.format, discipline: p.discipline }) : ''}{p.format ? ', ' : ''}
                      {t('home.entrants', { n: p.participantCount ?? 0 })}
                      {p.matches > 0 ? `, ${t('home.progress', { played: p.played, total: p.matches })}` : ''}
                    </span>
                    <Way done={p.played} total={p.matches} />
                  </button>
                  <span className="event-state">
                    <span className={'pill pill-' + status.tone}>{status.label}</span>
                    {p.published && <span className="pill pill-info">{t('home.statusPublished')}</span>}
                  </span>
                  <span className="muted nowrap">{when(p.updatedAt, t)}</span>
                  <button className="btn sm quiet" onClick={() => askDel(p.id, name)}
                    aria-label={t('home.deleteNamed', { name })}>{t('common.delete')}</button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <p className="appfoot">
        <button className="linklike" onClick={() => go('import')}>{t('home.import')}</button>
        <br />{t('app.footer', { name: APP_NAME, version: APP_VERSION })}
      </p>
      <SupportBanner />
    </div>
    </>
  );
}

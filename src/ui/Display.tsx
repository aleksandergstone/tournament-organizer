// Display Mode — a big, calm screen for a projector, TV or second monitor.
// Read-only by design: it shows what is happening now, what is next, and the
// standings. It updates by itself because it reads the same local state as the
// rest of the app; nothing is entered here.
import { useEffect, useMemo, useState } from 'react';
import { overviewScreenForFormat, useApp } from '../state/store';
import { isNativeApp } from '../engine/mobile-bridge';
import { buildDisplay, DisplayMatch } from '../engine/display';
import { hasPointTable } from '../engine/generate';
import { knockoutPlaces, podium } from '../engine/bracket-view';
import { desktop } from '../engine/desktop';
import { useT, num } from '../i18n';
import { statusLabel } from './kit';
import type { Domain } from '../engine/model';
import { boatLabel, raceName, regattaResults } from '../engine/regatta';
import { isFleetRegatta } from '../engine/sailing-modes';
import { approvedOnly } from '../engine/regatta-ops';

function clockText(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function BigMatch({ label, m }: { label: string; m: DisplayMatch | null }) {
  const t = useT();
  if (!m) return null;
  return (
    <div className="display-card">
      <div className="display-label">{label} · {m.roundName}{m.resource ? ` · ${m.resource}` : ''}</div>
      <div className="display-teams">
        <span>{m.home}</span><b>{m.homeScore ?? '–'}</b>
        <span className="display-vs">:</span>
        <b>{m.awayScore ?? '–'}</b><span>{m.away}</span>
      </div>
      <div className="display-status">{m.status === 'scheduled' && m.startsAt ? t('disp.startsAt', { time: clockText(new Date(m.startsAt)) }) : statusLabel(m.status)}</div>
    </div>
  );
}

/** The hall screen of a regatta: the last race, the next one and the tables. */
function RegattaBoard({ d }: { d: Domain }) {
  const t = useT();
  const boats = new Map((d.boats ?? []).map(b => [b.id, b]));
  const races = (d.races ?? []).filter(r => r.status !== 'cancelled');
  const done = races.filter(r => r.status === 'finished');
  const last = done[done.length - 1];
  const next = races.find(r => r.status !== 'finished');
  const tables = regattaResults(d).flatMap(r => (r.places
    ? [{ key: r.cls.id, title: r.cls.name, rows: r.places.map(p => ({ id: p.boatId, place: p.place, net: r.tables.length > 1 ? null : r.tables[0].rows.find(x => x.boatId === p.boatId)?.netPoints ?? null })) }]
    : r.tables.filter(x => x.columns.length > 0).map(x => ({ key: x.key, title: `${r.cls.name}, ${x.title}`, rows: x.rows.map(p => ({ id: p.boatId, place: p.rank, net: p.netPoints as number | null })) }))));
  return (
    <>
      <section className="display-main">
        <div className="display-card">
          <div className="display-label">{t('sail.lastRace')}{last ? `: ${raceName(d, last)}` : ''}</div>
          {last ? (
            <ol className="display-finish">
              {last.results.filter(r => r.position).sort((a, b) => a.position! - b.position!).slice(0, 3)
                .map(r => <li key={r.boatId}><b>{r.position}</b> {boatLabel(boats.get(r.boatId))}</li>)}
            </ol>
          ) : <div className="display-none">–</div>}
        </div>
        <div className="display-card">
          <div className="display-label">{t('sail.upNext')}</div>
          {next ? <><div className="display-teams">{raceName(d, next)}</div><div className="display-status">{t('sail.starters', { n: next.results.length })}</div></>
            : <div className="display-none">{races.length ? t('sail.nextDone') : '–'}</div>}
        </div>
      </section>
      <section className="display-regatta">
        {tables.length === 0 ? <div className="display-none">{t('sail.noResults')}</div> : tables.map(x => (
          <div className="display-standings" key={x.key}>
            <div className="display-label">{x.title}</div>
            <table><tbody>{x.rows.slice(0, 10).map(r => (
              <tr key={r.id}><td>{r.place}</td><td>{boatLabel(boats.get(r.id))}</td>{r.net !== null && <td><b>{t('disp.pts', { n: num(r.net) })}</b></td>}</tr>
            ))}</tbody></table>
          </div>
        ))}
      </section>
    </>
  );
}

export default function Display() {
  const t = useT();
  const { domain, standings, go } = useApp();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const names = useMemo(() => new Map(domain.participants.map(p => [p.id, p.name])), [domain.participants]);
  // A points table only means something where points decide the event; in a
  // knockout the hall screen shows the places instead.
  const points = hasPointTable(domain.tournament.format);
  const places = useMemo(() => podium(knockoutPlaces(
    domain.matches.filter(m => !m.groupId),
    id => (id ? names.get(id) ?? t('common.unknown') : ''))),
    [domain.matches, names, t]);
  const model = buildDisplay({
    tournamentName: domain.tournament.name || t('app.untitled'),
    matches: domain.matches,
    names,
    standings,
    updatedAt: now.toISOString(),
    topN: 5,
  });

  /** The first open match has a start time that has not come yet. */
  const waiting = model.current?.status === 'scheduled' && !!model.current.startsAt && new Date(model.current.startsAt) > now;

  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };
  // In the projector window (#display) the organizer controls are hidden —
  // nobody should be able to change anything from the big screen.
  const kiosk = typeof window !== 'undefined' && window.location.hash === '#display';

  const controls = !kiosk && (
    <>
      <div className="muted">{t('disp.updates')}</div>
      <div className="row" style={{ marginTop: 12 }}>
        {desktop.available && !isNativeApp() && <button className="btn sm" onClick={() => void desktop.openDisplay()}>{t('disp.openSecond')}</button>}
        <button className="btn sm" onClick={fullscreen}>{t('disp.fullscreen')}</button>
        <button className="btn sm" onClick={() => go(overviewScreenForFormat(domain.tournament.format))}>{t('disp.backToApp')}</button>
      </div>
    </>
  );
  const fleet = isFleetRegatta(domain.tournament.format);
  const shown = approvedOnly(domain);
  const races = (shown.races ?? []).filter(x => x.status !== 'cancelled');
  const status = !fleet ? { tone: model.status, label: model.statusLabel }
    : races.length > 0 && races.every(x => x.status === 'finished') ? { tone: 'complete', label: t('sail.finishedSeries') }
      : races.some(x => x.status === 'finished') ? { tone: 'live', label: t('disp.statusInProgress') } : { tone: 'waiting', label: t('disp.statusWaiting') };
  const entered = fleet ? (domain.boats ?? []).filter(b => b.active).length : domain.participants.length;

  return (
    <div className="display-root">
      <header className="display-head">
        <div>
          <h1>{model.tournamentName}</h1>
          <div className="muted">
            {domain.tournament.location ? `${domain.tournament.location} · ` : ''}{t(fleet ? 'sail.entered' : 'disp.participants', { n: entered })}
            {model.top.length ? ` · ${t('disp.leader', { name: names.get(model.top[0].participantId) ?? '?' })}` : ''}
          </div>
        </div>
        <div className="display-right">
          <span className={`display-pill ${status.tone}`}>{status.label}</span>
          <span className="display-clock">{clockText(now)}</span>
        </div>
      </header>

      {fleet ? <><RegattaBoard d={shown} /><div className="display-meta">{controls}</div></> : <>
      <section className="display-main">
        <BigMatch label={t(waiting ? 'disp.upNext' : 'disp.playingNow')} m={model.current} />
        <BigMatch label={t(waiting ? 'disp.then' : 'disp.upNext')} m={model.next} />
      </section>

      <section className="display-bottom">
        <div className="display-standings">
          <div className="display-label">{points ? t('disp.standings') : t('st.finalTitle')}</div>
          {!points ? (
            places.length === 0
              ? <div className="display-none">{t('st.enterResultsFirst')}</div>
              : (
                <table>
                  <tbody>
                    {places.map(p => (
                      <tr key={p.id}>
                        <td>#{p.place}</td>
                        <td>{p.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
          ) : model.top.length === 0
            ? <div className="display-none">{t('disp.noResults')}</div>
            : (
              <table>
                <tbody>
                  {model.top.map(s => (
                    <tr key={s.participantId}>
                      <td>#{s.rank}</td>
                      <td>{names.get(s.participantId) ?? '?'}</td>
                      <td>{t('disp.played', { n: s.played })}</td>
                      <td>{s.wins}-{s.draws}-{s.losses}</td>
                      <td><b>{t('disp.pts', { n: num(s.points) })}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </div>
        <div className="display-meta">
          <div>{t('disp.progress', { played: model.playedCount, total: model.totalCount, open: model.openCount })}</div>
          {controls}
        </div>
      </section>
      </>}
    </div>
  );
}

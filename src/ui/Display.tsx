// Display Mode — a big, calm screen for a projector, TV or second monitor.
// Read-only by design: it shows what is happening now, what is next, and the
// same pages as the public site. It updates by itself because it reads the same local
// state as the rest of the app; nothing is entered here.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import QRCode from 'qrcode';
import { overviewScreenForFormat, useApp } from '../state/store';
import { isNativeApp } from '../engine/mobile-bridge';
import { buildDisplay, DisplayMatch } from '../engine/display';
import { hasPointTable } from '../engine/generate';
import { knockoutPlaces, podium } from '../engine/bracket-view';
import { desktop } from '../engine/desktop';
import { useT } from '../i18n';
import { statusLabel } from './kit';
import { useOffice } from '../state/office';
import { dayOf, flagSvg, flagWords, officeState, publicLog, type OfficePlan, type OfficeState } from '../engine/committee';
import { clock, displaySlides, finishTable, nextSlide, nextStarts, whenText, type Section, type Slide } from '../engine/display-slides';
import { renderBracketHtml } from '../engine/bracket-html';
import { fmtDateFull } from '../engine/output';
import { publicUrl, type PublicTable } from '../engine/publish';
import { resolveTarget, snapshotFor } from '../engine/publisher';
import { PUBLISH_ENDPOINT } from '../engine/publish-slug';
import { brandingOf } from '../engine/branding';
import { isFleetRegatta } from '../engine/sailing-modes';
import { approvedOnly } from '../engine/regatta-ops';

function BigMatch({ label, m }: { label: string; m: DisplayMatch | null }) {
  const t = useT();
  if (!m) return null;
  return (
    <div className="display-card">
      <div className="display-label">{label} · {m.roundName}{m.resource ? ` · ${m.resource}` : ''}</div>
      <div className="display-teams">
        <span>{m.home}</span><b>{m.homeScore ?? ''}</b>
        <span className="display-vs">:</span>
        <b>{m.awayScore ?? ''}</b><span>{m.away}</span>
      </div>
      <div className="display-status">{m.status === 'scheduled' && m.startsAt ? t('disp.startsAt', { time: clock(m.startsAt) }) : statusLabel(m.status)}</div>
    </div>
  );
}

const Dot = ({ plan, classId }: { plan: OfficePlan; classId: string }) => <i className="display-dot" style={{ background: plan.classes.find(c => c.id === classId)?.color }} />;

function Table({ x }: { x: PublicTable }) {
  return (
    <div className="display-scroll"><table>
      <thead><tr>{x.columns.map((c, i) => <th key={i} className={c.right ? 'n' : ''}>{c.label}</th>)}</tr></thead>
      <tbody>{x.rows.map((r, k) => <tr key={k}>{r.map((v, i) => <td key={i} className={x.columns[i]?.right ? 'n' : ''}>{x.columns[i]?.bold ? <b>{v}</b> : v}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

/** What is happening afloat: flags, the countdown, boats finishing and the next starts. */
function Water({ plan, state, now }: { plan: OfficePlan; state: OfficeState; now: number }) {
  const t = useT();
  const stage = (x: string) => state.races.filter(s => s.stage === x);
  const seq = stage('sequence').sort((a, b) => Date.parse(a.startAt!) - Date.parse(b.startAt!));
  const racing = [...stage('running'), ...stage('closed').filter(s => !s.race.done)];
  const today = dayOf(new Date(now).toISOString(), plan.zone);
  const next = nextStarts(state, now, today);
  const className = (f: string) => plan.classes.find(c => c.id === f.slice(6))?.name;
  const busy = state.flags.length + seq.length + racing.length > 0;
  if (!busy && !next.length) return null;
  return (
    <div className="display-card">
      <h2>{t(busy ? 'water.title' : 'water.next')}</h2>
      {state.flags.length > 0 && <ul className="display-flags" aria-label={t('water.flags')}>{state.flags.map(f => (
        <li key={f}><span dangerouslySetInnerHTML={{ __html: flagSvg(f, className(f)) }} />{flagWords(t as never, f, className(f))}</li>
      ))}</ul>}
      {seq.length > 0 && <div className="display-starts">{seq.map(s => {
        const left = Math.max(0, Math.ceil((Date.parse(s.startAt!) - now) / 1000));
        return <div className="display-race" key={s.race.id}><h3><Dot plan={plan} classId={s.race.classId} />{s.race.name}</h3>
          <p>{t('water.startIn')} <b className="display-count">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b></p></div>;
      })}</div>}
      {seq.length > 0 && <p className="muted">{t('water.approx')}</p>}
      {racing.map(s => {
        // The first five; the whole list is under Results.
        const table = finishTable(plan, s);
        return <div className="display-race" key={s.race.id}><h3><Dot plan={plan} classId={s.race.classId} />{s.race.name}</h3>
          <p className="muted">{t(`office.stage.${s.stage}`)}{s.startAt ? `, ${t('water.started', { time: clock(s.startAt) })}` : ''}. {t('water.finished', { n: s.finishes.length, total: s.race.boats.length })}</p>
          {table.rows.length > 0 && <Table x={{ ...table, rows: table.rows.slice(0, 5) }} />}</div>;
      })}
      {racing.length > 0 && <p className="muted">{t('water.unofficial')}</p>}
      {next.length > 0 && <div className="display-race">{busy && <h3>{t('water.next')}</h3>}<ul className="display-next">{next.map(s => (
        <li key={s.race.id}><Dot plan={plan} classId={s.race.classId} /><b>{s.race.name}</b> <span className="muted">{s.stage === 'postponed' ? t('office.stage.postponed') : `${s.start ? `${t('sched.warning')}: ` : ''}${whenText(plan, s)}`}{s.day && s.day !== today ? `, ${fmtDateFull(`${s.day}T12:00:00`)}` : ''}</span></li>
      ))}</ul></div>}
      {state.last && <p className="muted">{t('water.updated', { time: clock(state.last, true) })}</p>}
    </div>
  );
}

/** A bracket is drawn for a desk; here it grows to fill the hall screen. */
const growth = (b: { width: number; height: number }): number =>
  Math.max(1, Math.min(1.9, (window.innerWidth * 0.68 - 100) / (b.width + 40), (window.innerHeight - 340) / (b.height + 40)));

function SectionView({ x }: { x: Section }) {
  return (
    <section className="display-section">
      {x.title && <h3>{x.title}</h3>}
      {x.note && <p className="muted">{x.note}</p>}
      {x.table && <Table x={x.table} />}
      {x.text && <p className="display-text">{x.text}</p>}
      {/* Already cleaned by safeHtml on its way into the snapshot. */}
      {x.html && <div className="display-prose" dangerouslySetInnerHTML={{ __html: x.html }} />}
      {x.bracket && <div className="display-scroll" style={{ zoom: growth(x.bracket) }} dangerouslySetInnerHTML={{ __html: renderBracketHtml({ ...x.bracket, statusLabel: s => (['walkover', 'overtime', 'draw', 'interrupted'].includes(s) ? statusLabel(s) : ''), branding: { line: '#3a7c8a', surface: '#06323c', ink: '#ffffff', muted: '#a4c9d2', win: '#ffc93c' } }) }} />}
    </section>
  );
}

const STEP = 40, LEAD = 6_000, SHORT = 12_000, END = 5_000;
/** Nobody scrolls a hall screen, so a box longer than the screen moves to its end, waits there and starts again. */
function useDrift(box: RefObject<HTMLElement | null>, key: string, held: boolean, onEnd?: () => void) {
  const end = useRef(onEnd); end.current = onEnd;
  useEffect(() => {
    // On a narrow screen the page is read by hand, so nothing moves under the finger.
    if (held || window.matchMedia('(max-width: 900px)').matches) return;
    let past = 0, y = 0, rest = 0;
    const timer = window.setInterval(() => {
      const el = box.current;
      if (!el) return;
      past += STEP;
      if (past < LEAD) return;
      const room = el.scrollHeight - el.clientHeight;
      if (y < room) { y = Math.min(room, y + 2.4); el.scrollTop = y; return; }
      rest += STEP;
      if (rest < (room > 0 ? END : SHORT - LEAD)) return;
      past = 0; y = 0; rest = 0; el.scrollTop = 0;
      end.current?.();
    }, STEP);
    return () => window.clearInterval(timer);
  }, [box, key, held]);
}

/** The pages of the public site, one after another. A long one scrolls to its end first. */
function Slides({ slides }: { slides: Slide[] }) {
  const t = useT();
  const [key, setKey] = useState('');
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const slide = slides.find(x => x.key === key) ?? slides[0];
  const shown = slide?.key ?? '';
  useEffect(() => { box.current?.scrollTo(0, 0); }, [shown]);
  useDrift(box, shown, held, () => setKey(nextSlide(slides, shown)));
  if (!slide) return null;
  const tabs = [...new Set(slides.map(x => x.tab))];
  const open = (tab: string) => {
    // The same button again goes on to the next class.
    const own = slides.filter(x => x.tab === tab), at = own.findIndex(x => x.key === shown);
    setKey(own[(at + 1) % own.length]!.key); setHeld(true);
  };
  return (
    <section className="display-slides">
      <nav className="display-tabs" aria-label={t('disp.views')}>
        {tabs.map(tab => <button key={tab} aria-current={tab === slide.tab} onClick={() => open(tab)}>{tab}</button>)}
        <button className="display-hold" onClick={() => setHeld(!held)}>{t(held ? 'disp.auto' : 'disp.hold')}</button>
      </nav>
      <div className="display-box" ref={box} tabIndex={0}>{slide.sections.map((x, i) => <SectionView key={i} x={x} />)}</div>
    </section>
  );
}

export default function Display() {
  const t = useT();
  const { domain, standings, settings, go } = useApp();
  const { log, on, failed } = useOffice();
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
  // The same snapshot the public page is drawn from, whether or not it is published.
  const snap = useMemo(() => snapshotFor(domain, settings, resolveTarget(settings, domain.tournament.name)), [domain, settings, t]);
  const seen = useMemo(() => publicLog(log), [log]);
  const plan = (snap.regatta ?? snap.office)?.plan;
  const office = plan ? officeState(plan, seen, now.getTime()) : null;
  const slides = displaySlides(snap, office, points ? [] : places.map(p => ({ place: String(p.place), name: p.name })));
  const shared = settings.publishEnabled && settings.publishSentAt && settings.publishSlug;
  const url = shared ? publicUrl(PUBLISH_ENDPOINT, settings.publishSlug ?? '') : '';
  const side = useRef<HTMLElement>(null);
  useDrift(side, '', false);
  const [qr, setQr] = useState('');
  useEffect(() => { setQr(''); if (url) void QRCode.toDataURL(url, { margin: 1, width: 240 }).then(setQr); }, [url]);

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
      <div className="row" style={{ marginTop: 10 }}>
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
    : office?.races.some(x => x.stage === 'running' || x.stage === 'sequence') ? { tone: 'live', label: t('disp.statusInProgress') }
      : races.length > 0 && races.every(x => x.status === 'finished') ? { tone: 'complete', label: t('sail.finishedSeries') }
      : races.some(x => x.status === 'finished') ? { tone: 'live', label: t('disp.statusInProgress') } : { tone: 'waiting', label: t('disp.statusWaiting') };
  const entered = fleet ? (domain.boats ?? []).filter(b => b.active).length : domain.participants.length;

  const brand = brandingOf(domain.tournament);
  const line = [snap.event.branding?.subtitle, snap.event.branding?.edition, snap.event.organizer].filter(Boolean).join(' · ');

  return (
    <div className="display-root">
      <header className="display-head" style={snap.event.branding?.accent ? { borderColor: snap.event.branding.accent } : undefined}>
        {brand.logoDataUrl && brand.logoPlacement !== 'none' && <img className="display-logo" src={brand.logoDataUrl} alt="" />}
        <div>
          <h1>{snap.event.name}</h1>
          {line && <div className="muted">{line}</div>}
          <div className="muted">
            {[snap.event.sheet?.context, t(fleet ? 'sail.entered' : 'disp.participants', { n: entered }),
              points && model.top.length ? t('disp.leader', { name: names.get(model.top[0].participantId) ?? '?' }) : ''].filter(Boolean).join(' · ')}
          </div>
          {controls}
        </div>
        {qr && <figure className="display-qr"><img src={qr} alt="" width={104} height={104} /><figcaption>{t('disp.onPhone')}<span className="muted">{url.replace(/^https?:\/\//, '')}</span></figcaption></figure>}
        <div className="display-right">
          <span className={`display-pill ${status.tone}`}>{status.label}</span>
          <span className="display-clock">{clock(now.getTime())}</span>
        </div>
      </header>
      <div className="display-body">
        <aside className="display-side" ref={side} tabIndex={0}>
          {on && failed && <p className="display-warn" role="status">{t('disp.noLink')}</p>}
          {plan && office && <Water plan={plan} state={office} now={now.getTime()} />}
          {!fleet && <>
            <BigMatch label={t(waiting ? 'disp.upNext' : 'disp.playingNow')} m={model.current} />
            <BigMatch label={t(waiting ? 'disp.then' : 'disp.upNext')} m={model.next} />
          </>}
          {snap.event.description && <p className="display-text">{snap.event.description}</p>}
          {snap.event.branding?.note && <p className="muted">{snap.event.branding.note}</p>}
          <div className="display-meta">
            <div>{t('disp.progress', { played: snap.counts.played, total: snap.counts.matches, open: snap.counts.open })}</div>
          </div>
        </aside>
        {slides.length ? <Slides slides={slides} /> : <div className="display-none">{t('disp.noResults')}</div>}
      </div>
    </div>
  );
}

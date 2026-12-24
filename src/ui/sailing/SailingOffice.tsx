import { useState } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../../state/store';
import { useOffice } from '../../state/office';
import { compareFinish, type RaceState } from '../../engine/committee';
import { canImport, hourOf, importRecord, isDuelRegatta, panelDiff, sideName, withCodes } from '../../engine/regatta-ops';
import { RaceTiming } from './SailingSchedule';
import { publicUrl } from '../../engine/publish';
import { PUBLISH_ENDPOINT } from '../../engine/publish-slug';
import { Alert, Collapse, Empty, Field, Page, Panel } from '../kit';
import { useT } from '../../i18n';

export default function SailingOffice() {
  const { domain, update, settings, setSettings, go } = useApp();
  const { state, at, failed } = useOffice();
  const t = useT();
  const [draft, setDraft] = useState({ officePassword: settings.officePassword ?? '', juryPassword: settings.juryPassword ?? '', deskPassword: settings.deskPassword ?? '' });
  const duel = isDuelRegatta(domain);
  const [qr, setQr] = useState('');
  const live = settings.publishEnabled === true && !!settings.publishSlug;
  const url = `${publicUrl(PUBLISH_ENDPOINT, settings.publishSlug ?? '')}/panel`;
  // Everything that has happened afloat, the race being sailed now first.
  const records = state.races.filter(s => s.startAt || s.finishes.length || Object.keys(s.codes).length)
    .sort((a, b) => Date.parse(b.startAt ?? '') - Date.parse(a.startAt ?? '') || 0);
  const words = [['officePassword', 'office.password'], ['juryPassword', 'office.passwordJury'], ...(duel ? [] : [['deskPassword', 'office.passwordDesk'] as const])] as const;
  const typed = words.map(([k]) => draft[k].trim()).filter(Boolean);
  // Two offices with one password could not be told apart when signing in.
  const twins = new Set(typed).size < typed.length;
  const bad = twins || typed.some(x => x.length < 6);

  const savePassword = () => {
    setSettings({ ...settings, officePassword: draft.officePassword.trim(), juryPassword: draft.juryPassword.trim(), deskPassword: draft.deskPassword.trim() });
    // Boats need their codes as soon as the page can take protests.
    update(withCodes);
  };
  const take = (s: RaceState, changed: number) => {
    if (changed && settings.confirmDestructive && !window.confirm(t('office.replaceConfirm', { name: s.race.name, n: changed }))) return;
    update(d => importRecord(d, s), `race.import ${s.race.name}`);
  };

  if (!live) {
    return (
      <Page title={t('office.title')} sub={t('office.sub')}>
        <Empty title={t('office.access')} hint={t('office.needPublish')} action={<button className="btn primary" onClick={() => go('publish')}>{t('office.toPublish')}</button>} />
      </Page>
    );
  }
  return (
    <Page title={t('office.title')} sub={t('office.sub')}>
      <Panel title={t('office.access')}>
        <form className="stack" onSubmit={e => { e.preventDefault(); if (!bad) savePassword(); }}>
          <p className="f-hint">{t('office.passwordHint')}</p>
          <div className="grid3">{words.map(([k, label]) => (
            <Field key={k} label={t(label)} hint={t(`${label}Who`)}>
              <input value={draft[k]} autoComplete="off" spellCheck={false} minLength={6} maxLength={64} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />
            </Field>
          ))}</div>
          {twins && <Alert tone="err">{t('office.passwordTwins')}</Alert>}
          <div><button className="btn primary" type="submit" disabled={bad || words.every(([k]) => draft[k].trim() === (settings[k] ?? ''))}>{t('office.savePassword')}</button></div>
        </form>
        {words.some(([k]) => settings[k]) && <>
          <Field label={t('office.link')} hint={t('office.linkHint')}><input readOnly value={url} onFocus={e => e.target.select()} /></Field>
          <button className="btn quiet" onClick={async () => setQr(qr ? '' : await QRCode.toDataURL(url, { margin: 1, width: 240 }))}>{t('office.qr')}</button>
          {qr && <div><img src={qr} width={240} height={240} alt={t('office.qr')} /></div>}
          <p className="muted" role="status">{failed ? t('office.offline') : at ? t('office.synced', { time: new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }) : t('office.connecting')}</p>
        </>}
      </Panel>

      {duel && <Panel title={t('rsch.rules')}><RaceTiming keys={['limitMin', 'protestMin']} /></Panel>}
      {settings.officePassword && (
        <Panel title={t('office.records')} sub={t('office.recordsHint')}>
          {state.unknown.length > 0 && <Alert tone="warn">{t('office.unknown', { n: state.unknown.length })}</Alert>}
          {records.length === 0 ? <p className="muted">{t('office.noRecords')}</p> : (
            <ul className="race-list">{records.map(s => {
              const race = domain.races?.find(r => r.id === s.race.id);
              const done = race ? race.status === 'finished' : s.race.done;
              const diff = panelDiff(domain, s), doubts = compareFinish(s);
              const codes = Object.entries(s.codes).map(([b, c]) => `${domain.boats?.find(x => x.id === b)?.sailNumber || sideName(domain, b)} ${c}`).join(', ');
              const ready = s.stage === 'closed' || s.stage === 'running';
              return (
                <li key={s.race.id} className="race">
                  <div className="race-head">
                    <b>{s.race.name}</b>
                    <span className="muted race-info">
                      {[done ? '' : t(`office.stage.${s.stage}`), s.startAt ? `${t('sch.start')} ${hourOf(s.startAt)}` : '', t('office.finished', { n: s.finishes.length, total: s.race.boats.length })].filter(Boolean).join(', ')}
                    </span>
                    {done && !diff.length ? <span className="muted">{t(race?.committee?.state === 'waiting' ? 'sail.waiting' : 'office.sameAsApp')}</span>
                      : ready && canImport(s) && <button className={done ? 'btn sm' : 'btn sm primary'} onClick={() => take(s, diff.length)}>{t(done ? 'office.importAgain' : 'office.import')}</button>}
                  </div>
                  {codes && <p className="f-hint">{t('office.codes', { list: codes })}</p>}
                  {doubts.length > 0 && (
                    <Alert tone="warn" title={t('office.control')}>
                      {doubts.map(x => t('office.controlRow', { name: sideName(domain, x.boatId), main: x.main ?? '–', control: x.control ?? '–' })).join('; ')}
                    </Alert>
                  )}
                  {s.control.length > 0 && !doubts.length && <p className="f-hint">{t('office.controlOk')}</p>}
                  {s.finishes.some(f => f.late) && <p className="f-hint">{t('office.late', { n: s.finishes.filter(f => f.late).length })}</p>}
                  {!duel && !done && s.finishes.length > 0 && s.race.boats.some(b => !s.codes[b] && !s.finishes.some(f => f.boatId === b)) && <p className="f-hint">{s.stage === 'running' ? `${t('office.notClosed')} ` : ''}{t('office.restDnf')}</p>}
                  {diff.length > 0 && (
                    <Collapse title={t('office.differs', { n: diff.length })}>
                      <div className="table-wrap"><table>
                        <thead><tr><th>{t('sail.boat')}</th><th>{t('office.inApp')}</th><th>{t('office.inPanel')}</th></tr></thead>
                        <tbody>{diff.map(x => <tr key={x.boatId}><td className="name">{sideName(domain, x.boatId)}</td><td>{x.mine}</td><td>{x.panel}</td></tr>)}</tbody>
                      </table></div>
                    </Collapse>
                  )}
                </li>
              );
            })}</ul>
          )}
          <div className="footbar"><span className="sp" /><button className="btn" onClick={() => go(duel ? 'matches' : 'sailing-races')}>{t('sail.toRaces')}</button></div>
        </Panel>
      )}
    </Page>
  );
}

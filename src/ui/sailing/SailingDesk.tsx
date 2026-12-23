import { useState } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { CHECK_KEYS, type RegattaOps } from '../../engine/types';
import { crewNames } from '../../engine/regatta';
import { acceptEntry, hourOf, markEntry, opsOf, sameSail } from '../../engine/regatta-ops';
import { fmtDateFull } from '../../engine/output';
import { publicUrl } from '../../engine/publish';
import { PUBLISH_ENDPOINT } from '../../engine/publish-slug';
import { Alert, Badge, Empty, Field, Page, Panel, Segmented, Switch } from '../kit';
import { useT } from '../../i18n';

/** The race office: entries that came through the page, and who has everything in order. */
export default function SailingDesk() {
  const { domain, update, settings, go } = useApp();
  const t = useT();
  const ops = opsOf(domain);
  const classes = domain.boatClasses ?? [];
  const [picked, setPicked] = useState('');
  const [err, setErr] = useState('');
  const cls = classes.find(c => c.id === picked) ?? classes[0];
  const setOps = (patch: Partial<RegattaOps>, action = 'desk.edit') => update(d => ({ ...d, regatta: { ...opsOf(d), ...patch } }), action);
  const online = settings.publishEnabled === true && !!settings.publishSlug;
  const waiting = ops.entries.filter(e => e.status === 'new');
  const boats = (domain.boats ?? []).filter(b => b.active && b.classId === cls?.id);
  const keys = CHECK_KEYS.filter(k => ops.checks.includes(k));
  const complete = boats.filter(b => keys.every(k => b.checks?.[k])).length;

  const accept = (id: string) => {
    const e = ops.entries.find(x => x.id === id);
    if (!acceptEntry(domain, id)) {
      const taken = domain.boats?.some(b => b.classId === e?.classId && sameSail(b.sailNumber, e?.sailNumber ?? ''));
      setErr(taken ? t('sail.errSail', { sail: e?.sailNumber ?? '' }) : t('desk.noClass')); return;
    }
    setErr('');
    update((d: Domain) => acceptEntry(d, id) ?? d, 'entry.decided');
  };

  return (
    <Page title={t('desk.title')} sub={t('desk.sub')}>
      <Panel title={t('desk.entries')}>
        {!online ? <Empty title={t('desk.entries')} hint={t('desk.needPublish')} action={<button className="btn primary" onClick={() => go('publish')}>{t('office.toPublish')}</button>} /> : <>
          <Switch checked={ops.entryOpen} onChange={v => setOps({ entryOpen: v })} label={t('desk.open')} hint={t('desk.openHint')} />
          {ops.entryOpen && (
            <div className="grid2">
              <Field label={t('desk.until')}><input type="date" value={ops.entryUntil} onChange={e => setOps({ entryUntil: e.target.value })} /></Field>
              <Field label={t('desk.link')}><input readOnly value={`${publicUrl(PUBLISH_ENDPOINT, settings.publishSlug ?? '')}#entry`} onFocus={e => e.target.select()} /></Field>
            </div>
          )}
        </>}
        {err && <Alert tone="err">{err}</Alert>}
        {(online || waiting.length > 0) && (waiting.length === 0 ? <p className="muted">{t('desk.noEntries')}</p> : (
          <ul className="race-list">{waiting.map(e => (
            <li key={e.id} className="race">
              <div className="race-head">
                <b>{[e.sailNumber, e.sailors.map(x => x.name).join(', ')].filter(Boolean).join(', ')}</b>
                <span className="muted race-info">{[classes.find(c => c.id === e.classId)?.name, e.club, ...e.categories].filter(Boolean).join(', ')}</span>
                <button className="btn sm primary" onClick={() => accept(e.id)}>{t('desk.accept')}</button>
                <button className="btn sm quiet" onClick={() => setOps({ entries: markEntry(ops.entries, e.id, 'rejected') }, 'entry.decided')}>{t('desk.reject')}</button>
              </div>
              <p className="f-hint">{[`${fmtDateFull(e.at)}, ${hourOf(e.at)}`, e.contact, e.note].filter(Boolean).join('. ')}</p>
            </li>
          ))}</ul>
        ))}
      </Panel>

      <Panel title={t('desk.check')} sub={t('desk.checkSub')}>
        <fieldset className="checks"><legend>{t('desk.what')}</legend>
          {CHECK_KEYS.map(k => (
            <label key={k}><input type="checkbox" checked={ops.checks.includes(k)}
              onChange={e => setOps({ checks: CHECK_KEYS.filter(x => (x === k ? e.target.checked : ops.checks.includes(x))) })} /> {t(`desk.${k}`)}</label>
          ))}
        </fieldset>
        {classes.length > 1 && <Segmented value={cls?.id ?? ''} onChange={setPicked} label={t('sail.className')} options={classes.map(c => ({ id: c.id, label: c.name }))} />}
        {boats.length === 0 ? <Empty title={t('sail.noBoats')} hint={t('sail.noBoatsHint')} action={<button className="btn" onClick={() => go('sailing-boats')}>{t('sail.toBoats')}</button>} /> : keys.length > 0 && <>
          <p>{t('desk.ready', { n: complete, total: boats.length })}</p>
          <div className="table-wrap"><table className="wrap-head">
            <thead><tr><th>{t('sail.sailNumber')}</th><th>{t('sail.crew')}</th>{keys.map(k => <th key={k}>{t(`desk.${k}`)}</th>)}<th /></tr></thead>
            <tbody>{boats.map(b => (
              <tr key={b.id}>
                <td className="name nowrap">{b.sailNumber || '–'}</td>
                <td>{crewNames(b)}{b.contact && <div className="f-hint">{b.contact}</div>}</td>
                {keys.map(k => <td key={k}><input type="checkbox" checked={!!b.checks?.[k]} aria-label={`${b.sailNumber || b.name}: ${t(`desk.${k}`)}`}
                  onChange={e => update(d => ({ ...d, boats: d.boats?.map(x => (x.id === b.id ? { ...x, checks: { ...x.checks, [k]: e.target.checked } } : x)) }), 'desk.edit')} /></td>)}
                <td>{keys.every(k => b.checks?.[k]) ? <Badge tone="ok">{t('desk.complete')}</Badge> : <Badge tone="warn">{t('desk.missing')}</Badge>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>}
      </Panel>
    </Page>
  );
}

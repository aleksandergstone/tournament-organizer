import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import type { Race, RegattaDay, RegattaOps } from '../../engine/types';
import { raceName } from '../../engine/regatta';
import { dayKey, hourOf, opsOf, planDays, racesInOrder, setStarts, swapStarts } from '../../engine/regatta-ops';
import { shiftStarts } from '../../engine/committee';
import { fmtDateFull } from '../../engine/output';
import { Empty, Field, NumberInput, Page, Panel } from '../kit';
import { useT } from '../../i18n';

const SIGNALS: [number, number, number][] = [[5, 4, 1], [3, 2, 1], [10, 5, 1]];
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Signals and time limits. A regatta of duels has no other place for them. */
export function RaceTiming({ keys }: { keys: ('gapMin' | 'turnMin' | 'limitMin' | 'windowMin' | 'protestMin')[] }) {
  const { domain, update } = useApp();
  const t = useT();
  const ops = opsOf(domain);
  const setOps = (patch: Partial<RegattaOps>) => update(d => ({ ...d, regatta: { ...opsOf(d), ...patch } }), 'schedule.regatta');
  const names = { gapMin: 'rsch.gap', turnMin: 'rsch.turn', limitMin: 'rsch.limit', windowMin: 'rsch.window', protestMin: 'rsch.protestMin' } as const;
  return (
    <div className="grid3">
      <Field label={t('rsch.signals')}>
        <select value={ops.signals.join('-')} onChange={e => setOps({ signals: SIGNALS.find(x => x.join('-') === e.target.value)! })}>
          {SIGNALS.map(x => <option key={x.join('-')} value={x.join('-')}>{x.join(', ')}</option>)}
        </select>
      </Field>
      {keys.map(k => <Field key={k} label={t(names[k])}><NumberInput value={ops[k]} min={k === 'gapMin' ? 1 : k === 'turnMin' ? 5 : 0} max={600} onChange={n => setOps({ [k]: n })} /></Field>)}
    </div>
  );
}

export default function SailingSchedule() {
  const { domain, update, go, settings } = useApp();
  const t = useT();
  const ops = opsOf(domain);
  const races = racesInOrder(domain);
  const timed = races.filter(r => r.scheduledStart), loose = races.filter(r => !r.scheduledStart && r.status !== 'finished');
  const change = (fn: (d: Domain) => Domain) => update(fn, 'schedule.regatta');
  const setOps = (patch: Partial<RegattaOps>) => change(d => ({ ...d, regatta: { ...opsOf(d), ...patch } }));
  const setDay = (i: number, patch: Partial<RegattaDay>) => setOps({ days: ops.days.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const addDay = () => {
    const last = ops.days[ops.days.length - 1];
    const next = new Date(`${last.date}T12:00`); next.setDate(next.getDate() + 1);
    setOps({ days: [...ops.days, { ...last, date: dayKey(next.toISOString()), protestUntil: '' }] });
  };
  const plan = () => {
    if (timed.some(r => r.status !== 'finished') && settings.confirmDestructive && !window.confirm(t('rsch.planConfirm'))) return;
    change(planDays);
  };
  const shift = (r: Race, n: number) => change(d => setStarts(d, shiftStarts(
    racesInOrder(d).filter(x => x.status !== 'finished').map(x => ({ id: x.id, start: x.scheduledStart ?? null })), r.id, n, ZONE)));
  const days = [...new Set(timed.map(r => dayKey(r.scheduledStart!)))];

  return (
    <Page title={t('nav.raceSchedule')} sub={t('rsch.sub')}>
      {races.length === 0 ? (
        <Empty title={t('sail.noRaces')} hint={t('sail.noRacesHint')} action={<button className="btn primary" onClick={() => go('sailing-boats')}>{t('sail.toBoats')}</button>} />
      ) : <>
        <Panel title={t('rsch.days')} actions={<button className="btn" onClick={addDay}>{t('rsch.addDay')}</button>}>
          <div className="table-wrap"><table className="wrap-head">
            <thead><tr><th>{t('rsch.date')}</th><th>{t('rsch.first')}</th><th>{t('rsch.last')}</th><th>{t('rsch.perDay')}</th><th>{t('rsch.protest')}</th><th /></tr></thead>
            <tbody>{ops.days.map((x, i) => (
              <tr key={i}>
                <td><input type="date" value={x.date} aria-label={t('rsch.date')} onChange={e => e.target.value && setDay(i, { date: e.target.value })} /></td>
                <td><input type="time" value={x.first} aria-label={t('rsch.first')} onChange={e => e.target.value && setDay(i, { first: e.target.value })} /></td>
                <td><input type="time" value={x.last} aria-label={t('rsch.last')} onChange={e => setDay(i, { last: e.target.value })} /></td>
                <td><NumberInput value={x.races} min={0} max={20} aria-label={t('rsch.perDay')} onChange={n => setDay(i, { races: n })} /></td>
                <td><input type="time" value={x.protestUntil} aria-label={t('rsch.protest')} onChange={e => setDay(i, { protestUntil: e.target.value })} /></td>
                <td className="actions">{ops.days.length > 1 && <button className="btn sm quiet" onClick={() => setOps({ days: ops.days.filter((_, k) => k !== i) })}>{t('common.remove')}</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Panel>
        <Panel title={t('rsch.rules')}>
          <RaceTiming keys={['gapMin', 'turnMin', 'limitMin', 'windowMin', 'protestMin']} />
          <button className="btn primary" style={{ marginTop: 12 }} onClick={plan}>{t(timed.length ? 'rsch.planAgain' : 'rsch.plan')}</button>
        </Panel>
        {days.map(day => {
          const list = timed.filter(r => dayKey(r.scheduledStart!) === day);
          const last = ops.days.find(x => x.date === day)?.last;
          return (
            <Panel key={day} title={fmtDateFull(day)}>
              <div className="table-wrap"><table>
                <thead><tr><th>{t('sch.warning')}</th><th>{t('sch.start')}</th><th>{t('sail.races')}</th><th>{t('rsch.shift')}</th><th /></tr></thead>
                <tbody>{list.map((r, i) => {
                  const name = raceName(domain, r), done = r.status === 'finished';
                  const warning = hourOf(new Date(Date.parse(r.scheduledStart!) - ops.signals[0] * 60_000).toISOString());
                  const swap = (o: Race | undefined) => o && change(d => swapStarts(d, r.id, o.id));
                  const before = list[i - 1], after = list[i + 1];
                  return (
                    <tr key={r.id} className={done ? 'inactive' : ''}>
                      <td>{warning}</td>
                      <td>{done ? hourOf(r.scheduledStart!) : <input type="time" value={hourOf(r.scheduledStart!)} aria-label={t('rsch.startOf', { name })}
                        onChange={e => e.target.value && change(d => setStarts(d, { [r.id]: new Date(`${day}T${e.target.value}`).toISOString() }))} />}</td>
                      <td className="name">{name}{!done && last && warning > last && <div className="warn-text">{t('rsch.tooLate')}</div>}</td>
                      <td className="nowrap">{!done && [-5, 5, 15].map(n => (
                        <button key={n} className="btn sm quiet" aria-label={t('rsch.shiftBy', { name, n: n > 0 ? `+${n}` : n })} onClick={() => shift(r, n)}>{n > 0 ? `+${n}` : n} min</button>
                      ))}</td>
                      <td className="actions">{!done && <>
                        <button className="btn sm quiet" disabled={!before || before.status === 'finished'} aria-label={t('rsch.earlierOf', { name })} onClick={() => swap(before)}>{t('rsch.earlier')}</button>
                        <button className="btn sm quiet" disabled={!after} aria-label={t('rsch.laterOf', { name })} onClick={() => swap(after)}>{t('rsch.later')}</button>
                      </>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            </Panel>
          );
        })}
        {timed.length > 0 && loose.length > 0 && (
          <Panel title={t('rsch.noTime')} sub={t('rsch.noTimeHint')}>
            <div className="table-wrap"><table><tbody>{loose.map(r => (
              <tr key={r.id}><td className="name">{raceName(domain, r)}</td>
                <td><input type="datetime-local" aria-label={t('rsch.startOf', { name: raceName(domain, r) })} onBlur={e => { const v = e.target.value; if (v) change(d => setStarts(d, { [r.id]: new Date(v).toISOString() })); }} /></td></tr>
            ))}</tbody></table></div>
          </Panel>
        )}
      </>}
    </Page>
  );
}

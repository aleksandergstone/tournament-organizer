import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import type { RegattaDay, RegattaOps, Race } from '../../engine/types';
import { raceName } from '../../engine/regatta';
import { addBreak, dayKey, hourOf, likelyStart, opsOf, planDays, raceDay, racesInOrder, removeBreak, setStarts, swapStarts, waitsFor } from '../../engine/regatta-ops';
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
  const dated = races.filter(raceDay), loose = races.filter(r => !raceDay(r) && r.status !== 'finished');
  const warn = ops.signals[0] * 60_000;
  const change = (fn: (d: Domain) => Domain) => update(fn, 'schedule.regatta');
  const setOps = (patch: Partial<RegattaOps>) => change(d => ({ ...d, regatta: { ...opsOf(d), ...patch } }));
  const setDay = (i: number, patch: Partial<RegattaDay>) => setOps({ days: ops.days.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const addDay = () => {
    const last = ops.days[ops.days.length - 1];
    const next = new Date(`${last.date}T12:00`); next.setDate(next.getDate() + 1);
    setOps({ days: [...ops.days, { ...last, date: dayKey(next.toISOString()), protestUntil: '' }] });
  };
  const plan = () => {
    if (dated.some(r => r.status !== 'finished') && settings.confirmDestructive && !window.confirm(t('rsch.planConfirm'))) return;
    change(planDays);
  };
  const shift = (r: Race, n: number) => change(d => setStarts(d, shiftStarts(
    racesInOrder(d).filter(x => x.status !== 'finished').map(x => ({ id: x.id, start: x.scheduledStart ?? null })), r.id, n, ZONE)));
  const days = [...new Set(dated.map(raceDay))];
  /** Hours on this screen are warning signals; the plan keeps starts. */
  const warningOf = (iso: string) => hourOf(new Date(Date.parse(iso) - warn).toISOString());
  const setWarning = (r: Race, when: string) => change(d => setStarts(d, { [r.id]: new Date(new Date(when).getTime() + warn).toISOString() }));
  const setBreak = (raceId: string, label: string) => setOps({ breaks: ops.breaks.map(b => (b.raceId === raceId ? { ...b, label } : b)) });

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
          <button className="btn primary" style={{ marginTop: 12 }} onClick={plan}>{t(dated.length ? 'rsch.planAgain' : 'rsch.plan')}</button>
        </Panel>
        {days.map(day => {
          const list = dated.filter(r => raceDay(r) === day);
          const last = ops.days.find(x => x.date === day)?.last;
          return (
            <Panel key={day} title={fmtDateFull(day)}>
              <div className="table-wrap"><table>
                <thead><tr><th>{t('rsch.warning')}</th><th>{t('sail.races')}</th><th>{t('rsch.shift')}</th><th /></tr></thead>
                <tbody>{list.map((r, i) => {
                  const name = raceName(domain, r), done = r.status === 'finished';
                  const warning = r.scheduledStart ? warningOf(r.scheduledStart) : '';
                  const pause = ops.breaks.find(b => b.raceId === r.id);
                  const wait = t(`rsch.after.${waitsFor(dated, dated.indexOf(r))}`);
                  const swap = (o: Race | undefined) => o && change(d => swapStarts(d, r.id, o.id));
                  const at = dated.indexOf(r), before = dated[at - 1], after = dated[at + 1];
                  return [
                    pause && (
                      <tr key={`${r.id}-break`} className="break-row">
                        <td>{t('rsch.break')}</td>
                        <td colSpan={2}><input key={pause.label} defaultValue={pause.label} maxLength={80} aria-label={t('rsch.breakName')} onBlur={e => e.target.value.trim() !== pause.label && setBreak(r.id, e.target.value.trim())} /></td>
                        <td className="actions"><button className="btn sm quiet" onClick={() => change(d => removeBreak(d, r.id))}>{t('rsch.removeBreak')}</button></td>
                      </tr>
                    ),
                    <tr key={r.id} className={done ? 'inactive' : ''}>
                      <td>{done ? (r.actualStart ? warningOf(r.actualStart) : warning || wait) : <div className="when">
                        {i > 0 && !pause && (
                          <select value={r.scheduledStart ? 'hour' : waitsFor(dated, at)} aria-label={t('rsch.whenOf', { name })}
                            onChange={e => { const v = e.target.value; change(d => (v === 'hour' ? setStarts(d, { [r.id]: likelyStart(d, r.id) }) : setStarts(d, { [r.id]: null }, v as 'start' | 'finish'))); }}>
                            <option value="finish">{t('rsch.after.finish')}</option><option value="start">{t('rsch.after.start')}</option><option value="hour">{t('rsch.atHour')}</option>
                          </select>
                        )}
                        {(r.scheduledStart || i === 0) && <input type="time" value={warning} aria-label={t('rsch.warningOf', { name })} onChange={e => e.target.value && setWarning(r, `${day}T${e.target.value}`)} />}
                      </div>}</td>
                      <td className="name">{name}{!done && last && warning && warning > last && <div className="warn-text">{t('rsch.tooLate')}</div>}</td>
                      <td className="nowrap">{!done && r.scheduledStart && [-5, 5, 15].map(n => (
                        <button key={n} className="btn sm quiet" aria-label={t('rsch.shiftBy', { name, n: n > 0 ? `+${n}` : n })} onClick={() => shift(r, n)}>{n > 0 ? `+${n}` : n} min</button>
                      ))}</td>
                      <td className="actions">{!done && <>
                        <button className="btn sm quiet" disabled={!before || before.status === 'finished'} aria-label={t('rsch.earlierOf', { name })} onClick={() => swap(before)}>{t('rsch.earlier')}</button>
                        <button className="btn sm quiet" disabled={!after} aria-label={t('rsch.laterOf', { name })} onClick={() => swap(after)}>{t('rsch.later')}</button>
                        {i > 0 && !pause && <button className="btn sm quiet" aria-label={t('rsch.addBreakOf', { name })} onClick={() => change(d => addBreak(d, r.id, t('rsch.lunch')))}>{t('rsch.addBreak')}</button>}
                      </>}</td>
                    </tr>,
                  ];
                })}</tbody>
              </table></div>
            </Panel>
          );
        })}
        {dated.length > 0 && loose.length > 0 && (
          <Panel title={t('rsch.noTime')} sub={t('rsch.noTimeHint')}>
            <div className="table-wrap"><table><tbody>{loose.map(r => (
              <tr key={r.id}><td className="name">{raceName(domain, r)}</td>
                <td><input type="datetime-local" aria-label={t('rsch.warningOf', { name: raceName(domain, r) })} onBlur={e => { if (e.target.value) setWarning(r, e.target.value); }} /></td></tr>
            ))}</tbody></table></div>
          </Panel>
        )}
      </>}
    </Page>
  );
}

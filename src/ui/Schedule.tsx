// Venue scheduling — courts, tables, stations. Assign a place and a time to
// matches, see conflicts immediately, or let the planner fill the day for you.
import { useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { resourcesOf } from '../engine/model';

import { detectConflicts, suggestSlots, toEntries, DEFAULT_DURATION_MIN } from '../engine/schedule';
import { ResourceKind, uid } from '../engine/types';
import { isDormantReset } from '../engine/double';
import { PLAYED } from '../engine/display';
import { Alert, Empty, Field, NumberInput, Page, Panel, Segmented, StatusPill } from './kit';
import { useT, type Dict } from '../i18n';

const KINDS: ResourceKind[] = ['court', 'table', 'station', 'board', 'lane', 'other'];
/** Labels are looked up per render, so they follow the chosen language. */
const KIND_KEYS: Record<ResourceKind, keyof Dict> = {
  court: 'sch.kindCourt', table: 'sch.kindTable', station: 'sch.kindStation',
  board: 'sch.kindBoard', lane: 'sch.kindLane', other: 'sch.kindOther',
};

function toLocalInput(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function Schedule() {
  const t = useT();
  const { domain, update, go, settings } = useApp();
  const resources = useMemo(() => resourcesOf(domain), [domain]);
  const names = useMemo(() => new Map(domain.participants.map(p => [p.id, p.name])), [domain.participants]);
  const pn = (id: string | null) => (id ? names.get(id) ?? t('common.unknown') : t('common.tbd'));
  const matchName = (m: typeof domain.matches[number]) =>
    `${m.roundName}: ${pn(m.homeId)} – ${pn(m.awayId)}`;

  const [name, setName] = useState('');
  /**
   * The kind of place follows the discipline until the organizer picks one:
   * a regatta adds starts, a tennis event adds courts, table tennis adds
   * tables. A manual choice always wins — `null` means "not chosen", not "none".
   */
  const [chosenKind, setChosenKind] = useState<ResourceKind | null>(null);
  const kind = chosenKind ?? 'court';
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  // The event's own first day at nine, or the next full hour when it has no date.
  const [dayStart, setDayStart] = useState(() => {
    const first = domain.tournament.dates.start;
    const d = first ? new Date(`${first.slice(0, 10)}T09:00`) : new Date(Date.now() + 3_600_000);
    d.setMinutes(0, 0, 0);
    return toLocalInput(d.toISOString());
  });
  const [dayEnd, setDayEnd] = useState('20:00');
  const [minutes, setMinutes] = useState(domain.tournament.rules.matchLengthMin || DEFAULT_DURATION_MIN);
  const [onlyFree, setOnlyFree] = useState(false);

  const conflicts = useMemo(() => detectConflicts(domain.matches, resources, names), [domain.matches, resources, names]);
  const entries = useMemo(() => toEntries(domain.matches, resources), [domain.matches, resources]);
  const playable = useMemo(() => domain.matches.filter(m => m.result.status !== 'bye' && !isDormantReset(m)
    && ((m.homeId && m.awayId) || m.result.status === 'tbd')), [domain.matches]);
  const unscheduled = useMemo(() => playable.filter(m => !m.scheduledAt && !PLAYED.has(m.result.status)), [playable]);
  const days = new Set(entries.map(e => new Date(e.start!).toDateString())).size;
  const scheduledById = new Map(entries.map(e => [e.matchId, e]));
  const rows = onlyFree ? unscheduled : playable;


  const addResource = () => {
    const n = name.trim();
    if (!n) { setErr(t('sch.errName')); return; }
    if (resources.some(r => r.name.toLowerCase() === n.toLowerCase())) { setErr(t('sch.errExists', { name: n })); return; }
    setErr('');
    update(d => ({ ...d, resources: [...(d.resources ?? []), { id: uid('r'), name: n, kind }] }), `resource.add ${n}`);
    setName('');
  };
  const removeResource = (id: string, n: string) => {
    // Matches keep their time but lose the assignment — never silently kept.
    if (settings.confirmDestructive && !window.confirm(t('sch.removePlaceConfirm', { name: n }))) return;
    update(d => ({
      ...d,
      resources: (d.resources ?? []).filter(r => r.id !== id),
      matches: d.matches.map(m => (m.resourceId === id ? { ...m, resourceId: null, venue: null } : m)),
    }), `resource.remove ${n}`);
  };
  const clearSlot = (matchId: string) => {
    update(d => ({ ...d, matches: d.matches.map(m => (m.id === matchId ? { ...m, scheduledAt: null } : m)) }), `schedule.clear ${matchId}`);
  };
  const patch = (matchId: string, p: Record<string, unknown>, msg2: string) =>
    update(d => ({ ...d, matches: d.matches.map(m => (m.id === matchId ? { ...m, ...p } : m)) }), msg2);

  const clearAll = () => {
    if (settings.confirmDestructive && !window.confirm(t('sch.confirmClearAll'))) return;
    setMsg('');
    update(d => ({ ...d, matches: d.matches.map(m => ({ ...m, scheduledAt: null, resourceId: null, venue: null, durationMin: null })) }), 'schedule.clear all');
  };
  const autoFill = () => {
    if (resources.length === 0) { setErr(t('sch.errNoPlaces')); return; }
    if (unscheduled.length === 0) { setMsg(t('sch.msgAllScheduled')); setErr(''); return; }
    const plan = suggestSlots(domain.matches, resources, {
      dayStart: new Date(dayStart).toISOString(),
      dayEnd, defaultDurationMin: minutes,
    });
    if (plan.length === 0) { setErr(t('sch.errNoSlot')); return; }
    setErr(''); setMsg(t(plan.length === 1 ? 'sch.autofilledOne' : 'sch.autofilled', { n: plan.length }));
    update(d => ({
      ...d,
      matches: d.matches.map(m => {
        const p = plan.find(x => x.matchId === m.id);
        return p ? { ...m, resourceId: p.resourceId, venue: p.resourceName, scheduledAt: p.start, durationMin: p.durationMin } : m;
      }),
    }), `schedule.autofill ${plan.length}`);
  };


  return (
    <Page
      title={t('sch.titleFull')}
      sub={t('sch.sub')}
    >
      {msg && <Alert tone="ok" title={t('sch.updated')}>{msg}</Alert>}
      {err && <Alert tone="err" title={t('common.nothingChanged')}>{err}</Alert>}

      {conflicts.length > 0 && (
        <Alert tone="err" title={t(conflicts.length === 1 ? 'sch.conflictCountOne' : 'sch.conflictCount', { n: conflicts.length })}>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {conflicts.map((c, i) => <li key={i}>{c.message}</li>)}
          </ul>
        </Alert>
      )}

      {/* The discipline's own word for a place: courts, tables, boards or starts.
          The sub-line stays neutral, because it explains what the list is for
          rather than naming it. */}
      <Panel title={t('sch.places')} sub={t('sch.placesSub')}>
        <div className="row">
          <input className="search" style={{ maxWidth: 240 }} value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addResource()} placeholder={t('sch.placePlaceholder')} aria-label={t('sch.placeName')} />
          <select style={{ maxWidth: 150 }} value={kind} onChange={e => setChosenKind(e.target.value as ResourceKind)} aria-label={t('sch.placeType')}>
            {KINDS.map(k => <option key={k} value={k}>{t(KIND_KEYS[k])}</option>)}
          </select>
          <button className="btn primary" onClick={addResource}>{t('sch.addPlace')}</button>
        </div>
        {resources.length === 0 ? (
          <Empty
            title={t('sch.noPlaces')}
            hint={t('sch.noPlacesHint')}
          />
        ) : (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead><tr><th>{t('common.place')}</th><th>{t('sch.colType')}</th><th className="num">{t('common.matches')}</th><th /></tr></thead>
              <tbody>{resources.map(r => (
                <tr key={r.id}>
                  <td className="name">{r.name}</td>
                  <td className="muted">{t(KIND_KEYS[r.kind])}</td>
                  <td className="num muted">{domain.matches.filter(m => m.resourceId === r.id).length}</td>
                  <td className="actions">
                    <button className="btn sm quiet" onClick={() => removeResource(r.id, r.name)}>{t('common.remove')}</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {resources.length > 0 && (
        <Panel title={t('sch.planned')} sub={t('sch.planRule')}>
          <div className="row">
            <Field label={t('sch.dayStart')}>
              <input type="datetime-local" value={dayStart} onChange={e => setDayStart(e.target.value)} />
            </Field>
            <Field label={t('sch.dayEnd')}>
              <input type="time" value={dayEnd} onChange={e => setDayEnd(e.target.value)} />
            </Field>
            <Field label={t('sch.minutes')}>
              <NumberInput min={5} step={5} style={{ width: 110 }} value={minutes} onChange={setMinutes} />
            </Field>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={autoFill} disabled={unscheduled.length === 0}>
              {t('sch.fillSlots', { n: unscheduled.length })}
            </button>
            {entries.length > 0 && <button className="btn quiet" onClick={clearAll}>{t('sch.clearAll')}</button>}
          </div>
          <p className="table-note">
            {unscheduled.length === 0
              ? t('sch.allHaveTime')
              : t('sch.pending', { n: unscheduled.length, total: playable.length })}
          </p>
        </Panel>
      )}
      <Panel
        title={t('common.matches')}
        sub={t('sch.assignmentsSub')}
        actions={playable.length > 0 ? (
          <Segmented
            value={onlyFree ? 'free' : 'all'}
            onChange={v => setOnlyFree(v === 'free')}
            options={[{ id: 'all', label: t('res.all') }, { id: 'free', label: t('sch.noTime', { n: unscheduled.length }) }]}
            label={t('common.matchFilter')}
          />
        ) : undefined}
      >
        {playable.length === 0 ? (
          <Empty
            title={t('sch.noMatches')}
            hint={t('sch.noMatchesHint')}
            action={<button className="btn primary" onClick={() => go('rules')}>{t('bracket.goRules')}</button>}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>{t('sch.matchCol')}</th><th style={{ width: 170 }}>{t('common.place')}</th><th style={{ width: 210 }}>{t('sch.startCol')}</th>
                <th className="num" style={{ width: 80 }}>{t('sch.minCol')}</th><th />
              </tr></thead>
              <tbody>{rows.map(m => (
                <tr key={m.id}>
                  <td className="name">{matchName(m)}</td>
                  <td>
                    <select value={m.resourceId ?? ''} aria-label={t('sch.placeFor', { home: pn(m.homeId), away: pn(m.awayId) })}
                      onChange={ev => {
                        const v = ev.target.value;
                        patch(m.id, { resourceId: v || null, venue: resources.find(r => r.id === v)?.name ?? null },
                          v ? `schedule.assign ${m.id}` : `schedule.unassign ${m.id}`);
                      }}>
                      <option value="">{t('sch.none')}</option>
                      {resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <input type="datetime-local" aria-label={t('sch.startFor', { home: pn(m.homeId), away: pn(m.awayId) })}
                      value={m.scheduledAt ? toLocalInput(m.scheduledAt) : ''}
                      onChange={ev => {
                        if (!ev.target.value) { patch(m.id, { scheduledAt: null }, `schedule.time ${m.id}`); return; }
                        patch(m.id, { scheduledAt: new Date(ev.target.value).toISOString() }, `schedule.time ${m.id}`);
                      }} />
                  </td>
                  <td className="num">
                    <NumberInput min={5} step={5} style={{ width: 72, textAlign: 'right' }} aria-label={t('common.duration')}
                      value={m.durationMin ?? DEFAULT_DURATION_MIN}
                      onChange={n => patch(m.id, { durationMin: n }, `schedule.duration ${m.id}`)} />
                  </td>
                  <td className="actions">
                    {scheduledById.has(m.id)
                      ? <button className="btn sm quiet" onClick={() => clearSlot(m.id)}>{t('sch.clearTime')}</button>
                      : PLAYED.has(m.result.status) ? <StatusPill status={m.result.status} />
                        : <span className="muted" style={{ fontSize: 12 }}>{t('sch.notScheduled')}</span>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {entries.length > 0 && (
        <Panel title={t('sch.orderOfPlay')} sub={t('sch.orderOfPlaySub')}>
          <div className="table-wrap">
            <table>
              <thead><tr><th style={{ width: 100 }}>{t('common.time')}</th><th style={{ width: 170 }}>{t('common.place')}</th><th>{t('sch.matchCol')}</th><th className="num">{t('sch.minCol')}</th></tr></thead>
              <tbody>{entries.map(e => {
                const m = domain.matches.find(x => x.id === e.matchId);
                if (!m) return null;
                return (
                  <tr key={e.matchId}>
                    <td className="name nowrap">{new Date(e.start!).toLocaleString([], { ...(days > 1 ? { day: 'numeric', month: 'numeric' } as const : {}), hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="muted">{e.resourceName || '—'}</td>
                    <td>{matchName(m)}</td>
                    <td className="num muted">{e.durationMin}′</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </Panel>
      )}
    </Page>
  );
}

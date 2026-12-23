import { useState } from 'react';
import { useApp } from '../../state/store';
import { useOffice } from '../../state/office';
import type { Domain } from '../../engine/model';
import { nowIso, uid, type Protest, type ProtestOutcome, type RaceResultStatus } from '../../engine/types';
import { noticeNo } from '../../engine/publish';
import { addProtest, dayKey, decideProtest, hourOf, isDuelRegatta, officePlan, opsOf, patchProtest, sideName, undoDecision, withCodes } from '../../engine/regatta-ops';
import { protestTimes } from '../../engine/committee';
import { fmtDateFull } from '../../engine/output';
import { Alert, Badge, Collapse, Empty, Field, Page, Panel } from '../kit';
import { useT, type Dict } from '../../i18n';

const KINDS: Protest['kind'][] = ['protest', 'redress', 'reopen', 'score'];
const OUTCOMES: ProtestOutcome[] = ['dismissed', 'invalid', 'penalised', 'redress', 'corrected'];
const PENALTIES: RaceResultStatus[] = ['DSQ', 'DNE', 'SCP', 'DPI', 'RET'];
/** A stored moment as the local value a datetime field wants. */
const localInput = (iso: string | null) => { if (!iso) return ''; const x = new Date(iso); return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

function Decision({ p, d, onSave }: { p: Protest; d: Domain; onSave: (outcome: ProtestOutcome, boatId: string | null, code: RaceResultStatus, points: number | null, text: string) => void }) {
  const t = useT();
  const plan = officePlan(d), duel = isDuelRegatta(d);
  const race = plan.races.find(r => r.id === p.raceId);
  const boats = plan.boats.filter(b => !race || race.boats.includes(b.id));
  const [outcome, setOutcome] = useState<ProtestOutcome>(p.outcome ?? 'dismissed');
  const [boat, setBoat] = useState(p.applied?.boatId ?? p.againstId ?? p.boatId ?? '');
  const [code, setCode] = useState<RaceResultStatus>('DSQ');
  const [points, setPoints] = useState('');
  const [text, setText] = useState(p.decision);
  const changes = outcome === 'penalised' || outcome === 'redress';
  const number = points.trim() === '' ? null : Number(points.replace(',', '.'));
  return (
    <div className="stack">
      <div className="grid3">
        <Field label={t('prot.outcome')}><select value={outcome} onChange={e => {
          const o = e.target.value as ProtestOutcome;
          setOutcome(o);
          // Redress goes to the boat that asked for it, a penalty to the one protested.
          setBoat((o === 'redress' ? p.boatId : p.againstId) ?? boat);
        }}>{OUTCOMES.filter(o => !duel || o !== 'redress').map(o => <option key={o} value={o}>{t(`prot.outcome.${o}`)}</option>)}</select></Field>
        {changes && <Field label={t('prot.boat')}><select value={boat} onChange={e => setBoat(e.target.value)}>
          <option value="">–</option>{boats.map(b => <option key={b.id} value={b.id}>{sideName(d, b.id)}</option>)}
        </select></Field>}
        {outcome === 'penalised' && !duel && <Field label={t('prot.result')}><select value={code} onChange={e => setCode(e.target.value as RaceResultStatus)}>
          {PENALTIES.map(c => <option key={c} value={c}>{t(`sail.code.${c}` as keyof Dict)}</option>)}
        </select></Field>}
        {(outcome === 'redress' || (!duel && outcome === 'penalised' && (code === 'SCP' || code === 'DPI'))) && (
          <Field label={t('prot.points')}><input inputMode="decimal" value={points} onChange={e => setPoints(e.target.value)} /></Field>
        )}
      </div>
      {duel && outcome === 'penalised' && <p className="f-hint">{t('prot.duelHint')}</p>}
      {outcome === 'corrected' && <p className="f-hint">{t('prot.correctHint')}</p>}
      {changes && !race?.done && <Alert tone="warn">{t('prot.noResult')}</Alert>}
      <Field label={t('prot.reason')}><textarea rows={3} value={text} onChange={e => setText(e.target.value)} /></Field>
      <button className="btn primary" disabled={(changes && (!boat || !race?.done)) || (number !== null && !(number >= 0))}
        onClick={() => onSave(outcome, changes ? boat : null, outcome === 'redress' ? 'RDG' : code, changes ? number : null, text.trim())}>{t('prot.decide')}</button>
    </div>
  );
}

export default function SailingProtests() {
  const { domain, update, go } = useApp();
  const { state } = useOffice();
  const t = useT();
  const ops = opsOf(domain);
  const plan = officePlan(domain);
  const boats = plan.boats;
  const boat = (id: string | null) => sideName(domain, id);
  const races = plan.races.filter(r => !r.off);
  const nameOf = (id: string | null) => races.find(x => x.id === id)?.name ?? '';
  const times = protestTimes(plan, state);
  const blank = { kind: 'protest' as Protest['kind'], raceId: '', boatId: '', againstId: '', rule: '', text: '', witnesses: '' };
  const [form, setForm] = useState(blank);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState('');
  const [notice, setNotice] = useState({ title: '', text: '' });
  const edit = (id: string, patch: Partial<Protest>) => update(d => patchProtest(d, id, patch), 'protest.edit');
  const starters = boats.filter(b => { const r = races.find(x => x.id === form.raceId); return !r || r.boats.includes(b.id); });

  const add = () => {
    if (!form.boatId && !form.text.trim()) { setErr(t('prot.errBy')); return; }
    const now = nowIso();
    const race = races.find(r => r.id === form.raceId);
    const ends = race?.start ? times.find(x => x.classId === race.classId && x.day === dayKey(race.start!)) : undefined;
    update(d => addProtest(d, {
      id: uid('prot'), at: now, kind: form.kind, raceId: form.raceId || null, boatId: form.boatId || null, againstId: form.againstId || null,
      rule: form.rule.trim(), text: form.text.trim(), contact: '', source: 'app', late: !!ends && now > ends.until, status: 'new',
      hearingAt: null, room: '', witnesses: form.witnesses.trim(), outcome: null, decision: '',
    }), 'protest.add');
    setErr(''); setForm(blank);
  };
  const setNotices = (notices: typeof ops.notices) => update(d => ({ ...d, regatta: { ...opsOf(d), notices } }), 'notice.edit');
  const boatSelect = (label: string, value: string, none: string, on: (v: string) => void) => (
    <Field label={label}><select value={value} onChange={e => on(e.target.value)}><option value="">{none}</option>{starters.map(b => <option key={b.id} value={b.id}>{sideName(domain, b.id)}</option>)}</select></Field>
  );

  return (
    <Page title={t('prot.title')} sub={t('prot.sub')}>
      <Panel title={t('prot.time')}>
        {times.length ? <ul className="plain">{times.map(x => <li key={x.classId + x.day}>{t('prot.timeRow', {
          cls: plan.classes.find(c => c.id === x.classId)?.name ?? '', day: fmtDateFull(x.day), time: hourOf(x.until),
        })}</li>)}</ul> : <p className="muted">{t('prot.timeNone')}</p>}
      </Panel>

      <Panel title={t('prot.list', { n: ops.protests.length })}>
        {ops.protests.length === 0 ? <Empty title={t('prot.none')} hint={t('prot.noneHint')} /> : (
          <ul className="race-list">{[...ops.protests].reverse().map(p => (
            <li key={p.id} className={'race' + (p.status === 'withdrawn' ? ' off' : '')}>
              <div className="race-head">
                <button className="race-name" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? '' : p.id)}>
                  {p.no}. {[boat(p.boatId) || t('prot.committee'), boat(p.againstId)].filter(Boolean).join(' / ')}
                </button>
                <span className="muted race-info">{[t(`prot.kind.${p.kind}`), nameOf(p.raceId), p.source === 'site' ? t('prot.fromSite') : ''].filter(Boolean).join(', ')}</span>
                {p.late && <Badge tone="warn">{t('prot.late')}</Badge>}
                <Badge tone={p.status === 'new' ? 'info' : p.status === 'decided' ? 'ok' : 'neutral'}>{p.outcome && p.status === 'decided' ? t(`prot.outcome.${p.outcome}`) : t(`prot.status.${p.status}`)}</Badge>
              </div>
              {open === p.id && (
                <div className="stack">
                  <p className="f-hint">{[p.hearingAt && `${t('prot.hearing')}: ${fmtDateFull(p.hearingAt)}, ${hourOf(p.hearingAt)}${p.room ? `, ${p.room}` : ''}`, fmtDateFull(p.at), hourOf(p.at), p.rule && `${t('prot.rule')} ${p.rule}`, p.contact && `${t('prot.contact')}: ${p.contact}`].filter(Boolean).join(', ')}</p>
                  {p.text && <p className="notes-text">{p.text}</p>}
                  {p.applied?.match ? <Alert tone="ok">{t('prot.duelChanged', { name: boat(p.applied.boatId) })}</Alert> : p.applied && <Alert tone="ok">{t('prot.changed', { name: `${boat(p.applied.boatId)}, ${nameOf(p.applied.raceId)}`, code: domain.races?.find(r => r.id === p.applied!.raceId)?.results.find(r => r.boatId === p.applied!.boatId)?.status ?? '' })}</Alert>}
                  {p.status === 'decided' || p.status === 'withdrawn' ? <>
                    {p.decision && <p className="notes-text">{p.decision}</p>}
                    {/* Opening it again also takes back what the decision did to the result. */}
                    <button className="btn" onClick={() => update(d => patchProtest(undoDecision(d, p.id), p.id, { status: p.hearingAt ? 'scheduled' : 'new', outcome: null }), 'protest.edit')}>{t('prot.reopen')}</button>
                  </> : <>
                    <div className="grid2">
                      <Field label={t('prot.hearing')}><input type="datetime-local" key={p.hearingAt} defaultValue={localInput(p.hearingAt)} onBlur={e => {
                        if (e.target.value === localInput(p.hearingAt)) return;
                        edit(p.id, { hearingAt: e.target.value ? new Date(e.target.value).toISOString() : null, status: e.target.value ? 'scheduled' : 'new' });
                      }} /></Field>
                      <Field label={t('prot.room')}><input key={p.room} defaultValue={p.room} onBlur={e => e.target.value !== p.room && edit(p.id, { room: e.target.value.trim() })} /></Field>
                      <Field label={t('prot.witnesses')} className="span2"><input key={p.witnesses} defaultValue={p.witnesses} onBlur={e => e.target.value.trim() !== (p.witnesses ?? '') && edit(p.id, { witnesses: e.target.value.trim() })} /></Field>
                    </div>
                    {p.kind === 'score' && !isDuelRegatta(domain) && <button className="btn" onClick={() => go('sailing-races')}>{t('sail.toRaces')}</button>}
                    <Decision key={p.decision} p={p} d={domain} onSave={(outcome, boatId, code, points, decision) => update(d => decideProtest(d, p.id, { outcome, boatId, code, points, decision }), 'protest.decided')} />
                    <button className="btn quiet" onClick={() => edit(p.id, { status: 'withdrawn' })}>{t('prot.withdraw')}</button>
                  </>}
                </div>
              )}
            </li>
          ))}</ul>
        )}
      </Panel>

      <Collapse title={t('prot.new')}>
        {err && <Alert tone="err">{err}</Alert>}
        <div className="grid3">
          <Field label={t('prot.kind')}><select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as Protest['kind'] })}>{KINDS.map(k => <option key={k} value={k}>{t(`prot.kind.${k}`)}</option>)}</select></Field>
          <Field label={t('prot.race')}><select value={form.raceId} onChange={e => setForm({ ...form, raceId: e.target.value, boatId: '', againstId: '' })}><option value="">{t('prot.nobody')}</option>{races.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <Field label={t('prot.rule')}><input value={form.rule} placeholder="10, 11, 18.2" onChange={e => setForm({ ...form, rule: e.target.value })} /></Field>
          {boatSelect(t('prot.by'), form.boatId, t('prot.committee'), v => setForm({ ...form, boatId: v }))}
          {boatSelect(t('prot.against'), form.againstId, t('prot.nobody'), v => setForm({ ...form, againstId: v }))}
        </div>
        <Field label={t('prot.witnesses')}><input value={form.witnesses} onChange={e => setForm({ ...form, witnesses: e.target.value })} /></Field>
        <Field label={t('prot.text')}><textarea rows={4} value={form.text} onChange={e => setForm({ ...form, text: e.target.value })} /></Field>
        <button className="btn primary" onClick={add}>{t('common.add')}</button>
      </Collapse>

      <Collapse title={t('prot.codes')} sub={t('prot.codesSub')}>
        {boats.some(b => !ops.codes[b.id]) && <button className="btn primary" onClick={() => update(withCodes, 'protest.edit')}>{t('prot.makeCodes')}</button>}
        {Object.keys(ops.codes).length > 0 && <>
          <button className="btn" onClick={() => void navigator.clipboard.writeText(boats.filter(b => ops.codes[b.id]).map(b => `${boat(b.id)}\t${ops.codes[b.id]}`).join('\n'))}>{t('prot.copyCodes')}</button>
          <div className="table-wrap"><table>
            <thead><tr><th>{t('sail.boat')}</th><th>{t('prot.code')}</th></tr></thead>
            <tbody>{boats.filter(b => ops.codes[b.id]).map(b => <tr key={b.id}><td className="name">{boat(b.id)}</td><td><code>{ops.codes[b.id]}</code></td></tr>)}</tbody>
          </table></div>
        </>}
      </Collapse>

      <Panel title={t('board.title')} sub={t('board.sub')}>
        {ops.notices.map((n, i, all) => (
          <div key={n.id} className="race"><div className="race-head">
            <b>{t('board.no', { n: noticeNo(all, i) })} {n.title}</b><span className="muted race-info">{fmtDateFull(n.at)}, {hourOf(n.at)}</span>
            <button className="btn sm quiet" onClick={() => setNotices(ops.notices.filter(x => x.id !== n.id))}>{t('common.remove')}</button>
          </div>{n.text && <p className="notes-text">{n.text}</p>}</div>
        ))}
        <form className="stack" onSubmit={e => {
          e.preventDefault();
          if (!notice.title.trim()) return;
          setNotices([{ id: uid('note'), no: Math.max(0, ...ops.notices.map((_, i, all) => noticeNo(all, i))) + 1, at: nowIso(), title: notice.title.trim(), text: notice.text.trim() }, ...ops.notices]);
          setNotice({ title: '', text: '' });
        }}>
          <Field label={t('board.heading')}><input value={notice.title} maxLength={120} onChange={e => setNotice({ ...notice, title: e.target.value })} /></Field>
          <Field label={t('board.text')}><textarea rows={2} value={notice.text} maxLength={2000} onChange={e => setNotice({ ...notice, text: e.target.value })} /></Field>
          <div><button className="btn" type="submit" disabled={!notice.title.trim()}>{t('board.add')}</button></div>
        </form>
      </Panel>
    </Page>
  );
}

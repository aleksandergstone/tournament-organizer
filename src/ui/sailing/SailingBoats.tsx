import { useState } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { Boat, uid } from '../../engine/types';
import { boatLabel, syncRaces } from '../../engine/regatta';
import { Alert, Collapse, Empty, Field, Page, Panel } from '../kit';
import { useT } from '../../i18n';

type Entry = { sailNumber: string; name: string; club: string; classId: string };
const same = (a: string, b: string) => a.replace(/[\s-]/g, '').toLowerCase() === b.replace(/[\s-]/g, '').toLowerCase();

/** One boat per line: "POL 123; Anna Nowak; YKP". A lone number is the sail number, a lone text the name. */
export function parseBoats(text: string): Omit<Entry, 'classId'>[] {
  return text.split('\n').map(line => line.split(/[;\t]/).map(x => x.trim())).filter(c => c.some(Boolean)).map(c => {
    if (c.length === 1 && !/^[a-z]{0,3}[\s-]*\d+$/i.test(c[0])) return { sailNumber: '', name: c[0], club: '' };
    return { sailNumber: c[0], name: c[1] ?? '', club: c[2] ?? '' };
  });
}

export default function SailingBoats() {
  const { domain, update, go, settings } = useApp();
  const t = useT();
  const classes = domain.boatClasses ?? [];
  const boats = domain.boats ?? [];
  const blank: Entry = { sailNumber: '', name: '', club: '', classId: classes[0]?.id ?? '' };
  const [form, setForm] = useState<Entry>(blank);
  const [edit, setEdit] = useState<(Entry & { id: string }) | null>(null);
  const [bulk, setBulk] = useState('');
  const [newClass, setNewClass] = useState('');
  const [err, setErr] = useState('');

  const change = (fn: (d: Domain) => Domain, action: string) => update(d => syncRaces(fn(d)), action);
  const sailed = new Set((domain.races ?? []).filter(r => r.status === 'finished').flatMap(r => r.results.map(x => x.boatId)));

  const problem = (e: Entry, others: { sailNumber: string; name: string; classId: string }[]): string | null => {
    if (!e.sailNumber.trim() && !e.name.trim()) return t('sail.errBoat');
    const taken = e.sailNumber.trim() && others.some(b => b.classId === e.classId && same(b.sailNumber, e.sailNumber));
    return taken ? t('sail.errSail', { sail: e.sailNumber.trim() }) : null;
  };
  const toBoat = (e: Entry): Boat => ({
    id: uid('boat'), sailNumber: e.sailNumber.trim(), name: e.name.trim(), club: e.club.trim() || null,
    classId: e.classId, crewIds: [], active: true,
  });

  const add = () => {
    const bad = problem(form, boats);
    setErr(bad ?? '');
    if (bad) return;
    const boat = toBoat(form);
    change(d => ({ ...d, boats: [...d.boats ?? [], boat] }), `boat.add ${boatLabel(boat)}`);
    setForm({ ...blank, classId: form.classId });
  };
  const addBulk = () => {
    const list = parseBoats(bulk).map(e => ({ ...e, classId: form.classId }));
    if (!list.length) { setErr(t('sail.errBulk')); return; }
    for (let i = 0; i < list.length; i++) {
      const bad = problem(list[i], [...boats, ...list.slice(0, i)]);
      if (bad) { setErr(bad); return; }
    }
    setErr(''); setBulk('');
    change(d => ({ ...d, boats: [...d.boats ?? [], ...list.map(toBoat)] }), `boat.bulk ${list.length}`);
  };
  const save = () => {
    if (!edit) return;
    const bad = problem(edit, boats.filter(b => b.id !== edit.id));
    setErr(bad ?? '');
    if (bad) return;
    const { id, ...e } = edit;
    change(d => ({ ...d, boats: d.boats!.map(b => (b.id === id
      ? { ...b, sailNumber: e.sailNumber.trim(), name: e.name.trim(), club: e.club.trim() || null, classId: e.classId } : b)) }), 'boat.edit');
    setEdit(null);
  };
  const remove = (b: Boat) => {
    if (settings.confirmDestructive && !window.confirm(t('sail.removeConfirm', { name: boatLabel(b) }))) return;
    change(d => ({ ...d, boats: d.boats!.filter(x => x.id !== b.id) }), `boat.remove ${boatLabel(b)}`);
  };
  const addClass = () => {
    const name = newClass.trim();
    if (!name) return;
    if (classes.some(c => same(c.name, name))) { setErr(t('sail.errClass', { name })); return; }
    setErr(''); setNewClass('');
    change(d => ({ ...d, boatClasses: [...d.boatClasses ?? [], { id: uid('class'), name }] }), 'class.edit');
  };

  const classSelect = (value: string, on: (v: string) => void, disabled = false) => (
    <select value={value} disabled={disabled} aria-label={t('sail.className')} onChange={e => on(e.target.value)}>
      {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
  const many = classes.length > 1;
  const active = boats.filter(b => b.active).length;

  return (
    <Page title={t('sail.boats')} sub={t('sail.boatsSub')}>
      {err && <Alert tone="err" title={t('common.nothingChanged')}>{err}</Alert>}

      <Panel title={t('sail.addBoat')}>
        <form className="boat-form" onSubmit={e => { e.preventDefault(); add(); }}>
          <Field label={t('sail.sailNumber')}><input value={form.sailNumber} placeholder="POL 123" onChange={e => setForm({ ...form, sailNumber: e.target.value })} /></Field>
          <Field label={t('sail.helm')}><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label={t('sail.club')}><input value={form.club} onChange={e => setForm({ ...form, club: e.target.value })} /></Field>
          {many && <Field label={t('sail.className')}>{classSelect(form.classId, v => setForm({ ...form, classId: v }))}</Field>}
          <button className="btn primary" type="submit">{t('common.add')}</button>
        </form>
        <Collapse title={t('sail.paste')} sub={t('sail.pasteSub')}>
          <textarea rows={6} value={bulk} aria-label={t('sail.paste')} placeholder={'POL 123; Anna Nowak; YKP\nPOL 124; Jan Lis; AZS'} onChange={e => setBulk(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            {many && <span>{t('sail.pasteTo', { name: classes.find(c => c.id === form.classId)?.name ?? '' })}</span>}
            <button className="btn" onClick={addBulk}>{t('sail.pasteAdd')}</button>
          </div>
        </Collapse>
      </Panel>

      <Panel title={t('sail.entered', { n: active })}>
        {boats.length === 0 ? <Empty title={t('sail.noBoats')} hint={t('sail.noBoatsHint')} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>{t('sail.sailNumber')}</th><th>{t('sail.helm')}</th><th>{t('sail.club')}</th>
                {many && <th>{t('sail.className')}</th>}<th />
              </tr></thead>
              <tbody>{boats.map(b => (edit?.id === b.id ? (
                <tr key={b.id}>
                  <td><input value={edit.sailNumber} aria-label={t('sail.sailNumber')} onChange={e => setEdit({ ...edit, sailNumber: e.target.value })} /></td>
                  <td><input value={edit.name} aria-label={t('sail.helm')} onChange={e => setEdit({ ...edit, name: e.target.value })} /></td>
                  <td><input value={edit.club} aria-label={t('sail.club')} onChange={e => setEdit({ ...edit, club: e.target.value })} /></td>
                  {many && <td>{classSelect(edit.classId, v => setEdit({ ...edit, classId: v }), sailed.has(b.id))}</td>}
                  <td className="actions">
                    <button className="btn sm primary" onClick={save}>{t('common.save')}</button>{' '}
                    <button className="btn sm quiet" onClick={() => setEdit(null)}>{t('common.cancel')}</button>
                  </td>
                </tr>
              ) : (
                <tr key={b.id} className={b.active ? '' : 'inactive'}>
                  <td className="name nowrap">{b.sailNumber || '–'}</td>
                  <td>{b.name || '–'}{b.active ? '' : ` (${t('sail.withdrawn')})`}</td>
                  <td className="muted">{b.club ?? ''}</td>
                  {many && <td className="muted">{classes.find(c => c.id === b.classId)?.name}</td>}
                  <td className="actions">
                    <button className="btn sm quiet" onClick={() => setEdit({ id: b.id, sailNumber: b.sailNumber, name: b.name, club: b.club ?? '', classId: b.classId })}>{t('common.edit')}</button>{' '}
                    {sailed.has(b.id) || !b.active
                      ? <button className="btn sm quiet" onClick={() => change(d => ({ ...d, boats: d.boats!.map(x => (x.id === b.id ? { ...x, active: !b.active } : x)) }), 'boat.edit')}>{t(b.active ? 'sail.withdraw' : 'sail.restore')}</button>
                      : <button className="btn sm quiet" onClick={() => remove(b)}>{t('common.remove')}</button>}
                  </td>
                </tr>
              )))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      <Collapse title={t('sail.classes')} sub={classes.map(c => c.name).join(', ')}>
        <p className="f-hint">{t('sail.classesHint')}</p>
        {classes.map(c => (
          <div className="row" key={c.id} style={{ marginBottom: 8 }}>
            {/* Saved when the field is left, so one rename is one step to undo. */}
            <input defaultValue={c.name} key={c.name} aria-label={t('sail.className')} style={{ maxWidth: 280 }} onBlur={e => {
              const name = e.target.value.trim();
              if (!name) e.target.value = c.name;
              else if (name !== c.name) change(d => ({ ...d, boatClasses: d.boatClasses!.map(x => (x.id === c.id ? { ...x, name } : x)) }), 'class.edit');
            }} />
            {many && !boats.some(b => b.classId === c.id) && (
              <button className="btn sm quiet" onClick={() => { change(d => ({ ...d, boatClasses: d.boatClasses!.filter(x => x.id !== c.id) }), 'class.edit'); if (form.classId === c.id) setForm({ ...form, classId: classes.find(x => x.id !== c.id)!.id }); }}>{t('common.remove')}</button>
            )}
          </div>
        ))}
        <form className="row" onSubmit={e => { e.preventDefault(); addClass(); }}>
          <input value={newClass} placeholder={t('sail.newClass')} aria-label={t('sail.newClass')} style={{ maxWidth: 280 }} onChange={e => setNewClass(e.target.value)} />
          <button className="btn" type="submit">{t('sail.addClass')}</button>
        </form>
      </Collapse>

      <div className="footbar">
        <span className="muted">{active < 2 ? t('sail.needTwo') : ''}</span><span className="sp" />
        <button className="btn primary" disabled={active < 2} onClick={() => go('sailing-races')}>{t('sail.toRaces')}</button>
      </div>
    </Page>
  );
}

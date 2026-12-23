import { useState, type ReactNode } from 'react';
import { useApp } from '../../state/store';
import type { Domain } from '../../engine/model';
import { Boat, BoatClass, CREW_ROLES, Sailor, TimeSystem, uid } from '../../engine/types';
import { boatLabel, crewAt, syncRaces } from '../../engine/regatta';
import { opsOf, sameSail as same, withHistory } from '../../engine/regatta-ops';
import { addRows, entryRows, readTable } from '../../engine/table-file';
import { Alert, Collapse, Empty, Field, NumberInput, Page, Panel, Segmented } from '../kit';
import { useT } from '../../i18n';

type Role = 'helm' | Sailor['role'];
type Entry = { sailNumber: string; club: string; classId: string; sailors: { name: string; role: Role }[]; rating: string; categories: string[]; contact: string };
const SYSTEMS: TimeSystem[] = ['tot', 'portsmouth', 'tod'];
const toNumber = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null);
const ROLES: Role[] = ['helm', ...CREW_ROLES];
const sizeOf = (c: BoatClass | undefined) => Math.max(1, c?.crewSize ?? 1);
/** As many places as the class sails with; names already typed stay. */
const seats = (list: Entry['sailors'], n: number): Entry['sailors'] =>
  Array.from({ length: Math.max(n, list.filter(x => x.name.trim()).length) }, (_, i) => list[i] ?? { name: '', role: i ? 'crew' : 'helm' });

/** One boat per line: "POL 123; Anna Nowak, Jan Lis; YKP". A lone number is the sail number, a lone text the crew. */
export function parseBoats(text: string): { sailNumber: string; names: string[]; club: string }[] {
  const people = (x = '') => x.split(',').map(n => n.trim()).filter(Boolean);
  return text.split('\n').map(line => line.split(/[;\t]/).map(x => x.trim())).filter(c => c.some(Boolean)).map(c => {
    if (c.length === 1 && !/^[a-z]{0,3}[\s-]*\d+$/i.test(c[0])) return { sailNumber: '', names: people(c[0]), club: '' };
    return { sailNumber: c[0], names: people(c[1]), club: c[2] ?? '' };
  });
}

function BoatForm({ value, onChange, classes, categories, lockClass, children }: {
  value: Entry; onChange: (e: Entry) => void; classes: BoatClass[]; categories: string[]; lockClass?: boolean; children: ReactNode;
}) {
  const t = useT();
  const setSailor = (i: number, patch: Partial<Entry['sailors'][number]>) => onChange({
    ...value, sailors: value.sailors.map((x, k) => (k === i ? { ...x, ...patch }
      // There is one helm: naming another gives the old one the role that has come free.
      : patch.role === 'helm' && x.role === 'helm' ? { ...x, role: value.sailors[i].role } : x)),
  });
  return (
    <div className="boat-form">
      {classes.length > 1 && (
        <Field label={t('sail.className')}>
          <select value={value.classId} disabled={lockClass} onChange={e => onChange({
            ...value, classId: e.target.value, sailors: seats(value.sailors, sizeOf(classes.find(c => c.id === e.target.value))),
          })}>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </Field>
      )}
      <Field label={t('sail.sailNumber')}><input value={value.sailNumber} placeholder="POL 123" onChange={e => onChange({ ...value, sailNumber: e.target.value })} /></Field>
      <Field label={t('sail.club')}><input value={value.club} onChange={e => onChange({ ...value, club: e.target.value })} /></Field>
      {classes.find(c => c.id === value.classId)?.handicap && (
        <Field label={t('sail.rating')}><input inputMode="decimal" value={value.rating} onChange={e => onChange({ ...value, rating: e.target.value })} /></Field>
      )}
      <Field label={t('sail.contact')}><input value={value.contact} maxLength={120} onChange={e => onChange({ ...value, contact: e.target.value })} /></Field>
      {value.sailors.length === 1
        ? <Field label={t('sail.helmName')}><input value={value.sailors[0].name} onChange={e => setSailor(0, { name: e.target.value })} /></Field>
        : <div className="crew-seats">{value.sailors.map((x, i) => (
          <div className="row" key={i}>
            <input value={x.name} aria-label={t('sail.sailorN', { n: i + 1 })} placeholder={t('sail.sailorN', { n: i + 1 })} onChange={e => setSailor(i, { name: e.target.value })} />
            <select value={x.role} aria-label={t('sail.roleOf', { n: i + 1 })} onChange={e => setSailor(i, { role: e.target.value as Role })}>
              {ROLES.map(k => <option key={k} value={k} disabled={x.role === 'helm' && k !== 'helm'}>{t(`sail.role.${k}`)}</option>)}
            </select>
          </div>
        ))}</div>}
      {categories.length > 0 && (
        <fieldset className="checks"><legend>{t('sail.categories')}</legend>
          {categories.map(c => (
            <label key={c}><input type="checkbox" checked={value.categories.includes(c)}
              onChange={e => onChange({ ...value, categories: e.target.checked ? [...value.categories, c] : value.categories.filter(x => x !== c) })} /> {c}</label>
          ))}
        </fieldset>
      )}
      <div className="row">{children}</div>
    </div>
  );
}

export default function SailingBoats() {
  const { domain, update, go, settings } = useApp();
  const t = useT();
  const classes = domain.boatClasses ?? [];
  const boats = domain.boats ?? [];
  const categories = opsOf(domain).categories;
  const extras = { rating: '', categories: [] as string[], contact: '' };
  const blankFor = (classId: string): Entry => ({ ...extras, sailNumber: '', club: '', classId, sailors: seats([], sizeOf(classes.find(c => c.id === classId))) });
  const [raw, setForm] = useState<Entry>(() => blankFor(classes[0]?.id ?? ''));
  // The class may have been removed or resized since the form was filled.
  const formClass = classes.find(c => c.id === raw.classId) ?? classes[0];
  const form: Entry = { ...raw, classId: formClass?.id ?? '', sailors: seats(raw.sailors, sizeOf(formClass)) };
  const [edit, setEdit] = useState<(Entry & { id: string }) | null>(null);
  const [since, setSince] = useState('');
  const [bulk, setBulk] = useState('');
  const [done, setDone] = useState('');
  const [newClass, setNewClass] = useState('');
  const [newSize, setNewSize] = useState(1);
  const [err, setErr] = useState('');

  // A new rating or a new time system moves places in races already scored: that is written down too.
  const change = (fn: (d: Domain) => Domain, action: string) => update(d => withHistory(d, syncRaces(fn(d)), {
    author: settings.officialName || t('hist.organizer'), why: t('hist.rating'), source: 'organizer',
  }), action);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setErr(''); setDone('');
    try {
      const rows = entryRows(await readTable(file));
      if (!rows) { setErr(t('imp.noHead')); return; }
      const got = addRows(domain, rows, form.classId);
      if (!got.added && !got.skipped.length) { setErr(t('imp.empty')); return; }
      if (got.added) update(d => addRows(d, rows, form.classId).domain, `boat.bulk ${got.added}`);
      setDone([t('imp.done', { n: got.added }), got.classes.length ? t('imp.classes', { list: got.classes.join(', ') }) : '', got.skipped.length ? t('imp.skipped', { list: got.skipped.join(', ') }) : ''].filter(Boolean).join(' '));
    } catch { setErr(t('imp.bad')); }
  };
  const sailed = new Set((domain.races ?? []).filter(r => r.status === 'finished').flatMap(r => r.results.map(x => x.boatId)));

  const problem = (e: Entry, others: { sailNumber: string; classId: string }[]): string | null => {
    const names = e.sailors.filter(x => x.name.trim()).length;
    if (!e.sailNumber.trim() && !names) return t('sail.errBoat');
    const rating = toNumber(e.rating);
    if (rating !== null && !(rating > 0)) return t('sail.errRating');
    if (e.sailors.length > 1 && names < e.sailors.length) return t('sail.errCrew', { n: e.sailors.length });
    const taken = e.sailNumber.trim() && others.some(b => b.classId === e.classId && same(b.sailNumber, e.sailNumber));
    return taken ? t('sail.errSail', { sail: e.sailNumber.trim() }) : null;
  };
  const fields = (e: Entry) => {
    const helm = e.sailors.find(x => x.role === 'helm') ?? e.sailors[0];
    return {
      sailNumber: e.sailNumber.trim(), rating: toNumber(e.rating), categories: e.categories, contact: e.contact.trim() || null, club: e.club.trim() || null, classId: e.classId, name: helm?.name.trim() ?? '',
      crew: e.sailors.filter(x => x !== helm && x.name.trim()).map(x => ({ name: x.name.trim(), role: x.role as Sailor['role'] })),
    };
  };
  const toBoat = (e: Entry): Boat => ({ id: uid('boat'), crewIds: [], active: true, ...fields(e) });
  const entryOf = (b: Boat): Entry & { id: string } => ({
    id: b.id, sailNumber: b.sailNumber, club: b.club ?? '', classId: b.classId, rating: b.rating ? String(b.rating) : '', categories: b.categories ?? [], contact: b.contact ?? '',
    sailors: seats([{ name: b.name, role: 'helm' }, ...b.crew ?? []], sizeOf(classes.find(c => c.id === b.classId))),
  });

  const add = () => {
    const bad = problem(form, boats);
    setErr(bad ?? '');
    if (bad) return;
    const boat = toBoat(form);
    change(d => ({ ...d, boats: [...d.boats ?? [], boat] }), `boat.add ${boatLabel(boat)}`);
    setForm(blankFor(form.classId));
  };
  const addBulk = () => {
    // A pasted list may still lack crew members: the table then says which boats are short.
    const list = parseBoats(bulk).map(e => ({
      ...extras,      sailNumber: e.sailNumber, club: e.club, classId: form.classId, sailors: seats(e.names.map((name, i) => ({ name, role: i ? 'crew' as const : 'helm' as const })), 1),
    }));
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
    const until = Number(since) - 1;
    change(d => ({ ...d, boats: d.boats!.map(b => (b.id !== edit.id ? b : {
      ...b, ...fields(edit),
      // The old crew keeps the races it sailed.
      ...(until > 0 ? { pastCrews: [...(b.pastCrews ?? []).filter(c => c.until < until), { until, name: crewAt(b, { number: until }).name, crew: crewAt(b, { number: until }).crew ?? [] }] } : {}),
    })) }), 'boat.edit');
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
    change(d => ({ ...d, boatClasses: [...d.boatClasses ?? [], { id: uid('class'), name, crewSize: newSize }] }), 'class.edit');
  };

  const many = classes.length > 1;
  const active = boats.filter(b => b.active).length;
  const short = (b: Boat) => (b.active ? sizeOf(classes.find(c => c.id === b.classId)) - [b.name, ...(b.crew ?? []).map(x => x.name)].filter(Boolean).length : 0);
  const listed = boats.filter(b => b.classId === form.classId);

  return (
    <Page title={t('sail.boats')} sub={t('sail.boatsSub')}>
      {err && <Alert tone="err" title={t('common.nothingChanged')}>{err}</Alert>}
      {done && <Alert tone="ok">{done}</Alert>}

      <Panel title={t('sail.addBoat')}>
        <form onSubmit={e => { e.preventDefault(); add(); }}>
          <BoatForm value={form} onChange={setForm} classes={classes} categories={categories}><button className="btn primary" type="submit">{t('common.add')}</button></BoatForm>
        </form>
        <Collapse title={t('imp.file')} sub={t('imp.fileSub')}>
          <p className="f-hint">{t('imp.hint')}</p>
          <input type="file" accept=".csv,.txt,.tsv,.xlsx" aria-label={t('imp.file')} onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
        </Collapse>
        <Collapse title={t('sail.paste')} sub={t('sail.pasteSub')}>
          <textarea rows={6} value={bulk} aria-label={t('sail.paste')} placeholder={'POL 123; Anna Nowak, Jan Lis; YKP\nPOL 124; Ewa Maj, Piotr Bąk; AZS'} onChange={e => setBulk(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            {many && <span>{t('sail.pasteTo', { name: classes.find(c => c.id === form.classId)?.name ?? '' })}</span>}
            <button className="btn" onClick={addBulk}>{t('sail.pasteAdd')}</button>
          </div>
        </Collapse>
      </Panel>

      <Panel title={t('sail.entered', { n: active })}>
        {many && <Segmented value={form.classId} label={t('sail.className')} onChange={v => { setForm(blankFor(v)); setEdit(null); }}
          options={classes.map(c => ({ id: c.id, label: `${c.name} (${boats.filter(b => b.active && b.classId === c.id).length})` }))} />}
        {listed.length === 0 ? <Empty title={t('sail.noBoats')} hint={t('sail.noBoatsHint')} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('sail.sailNumber')}</th><th>{t('sail.crew')}</th><th>{t('sail.club')}</th><th /></tr></thead>
              <tbody>{listed.map(b => (edit?.id === b.id ? (
                <tr key={b.id}><td colSpan={4}>
                  <BoatForm value={edit} onChange={e => setEdit({ ...e, id: b.id })} classes={classes} categories={categories} lockClass={sailed.has(b.id)}>
                    {sailed.has(b.id) && (
                      <select value={since} aria-label={t('sail.crewSince')} onChange={e => setSince(e.target.value)}>
                        <option value="">{t('sail.crewFix')}</option>
                        {[...new Set((domain.races ?? []).filter(r => r.classId === b.classId && !r.medalRace && r.number > 1).map(r => r.number))].sort((x, y) => x - y)
                          .map(n => <option key={n} value={n}>{t('sail.crewFrom', { n })}</option>)}
                      </select>
                    )}
                    <button className="btn primary" onClick={save}>{t('common.save')}</button>
                    <button className="btn quiet" onClick={() => setEdit(null)}>{t('common.cancel')}</button>
                  </BoatForm>
                </td></tr>
              ) : (
                <tr key={b.id} className={b.active ? '' : 'inactive'}>
                  <td className="name nowrap">{b.sailNumber || '–'}</td>
                  <td>
                    {b.name || '–'}{!!b.crew?.length && <span className="muted"> ({t('sail.role.helm').toLowerCase()})</span>}
                    {b.crew?.map((x, i) => <span key={i}>, {x.name} <span className="muted">({t(`sail.role.${x.role}`).toLowerCase()})</span></span>)}
                    {b.active ? '' : ` (${t('sail.withdrawn')})`}
                    {b.pastCrews?.map(c => <div key={c.until} className="f-hint">{t('sail.crewUntil', { n: c.until, names: [c.name, ...c.crew.map(x => x.name)].filter(Boolean).join(', ') })}</div>)}
                    {(!!b.categories?.length || b.rating) && <div className="f-hint">{[...b.categories ?? [], b.rating ? `${t('sail.rating')} ${b.rating}` : ''].filter(Boolean).join(', ')}</div>}
                    {b.active && classes.find(c => c.id === b.classId)?.handicap && !b.rating && <div className="warn-text">{t('sail.noRating')}</div>}
                    {short(b) > 0 && <div className="warn-text">{t('sail.crewShort', { n: short(b) })}</div>}
                  </td>
                  <td className="muted">{b.club ?? ''}</td>
                  <td className="actions">
                    <button className="btn sm quiet" onClick={() => { setSince(''); setEdit(entryOf(b)); }}>{t('common.edit')}</button>{' '}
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
            <label className="row">{t('sail.crewSize')}
              <NumberInput value={sizeOf(c)} min={1} max={30} aria-label={t('sail.crewSizeOf', { name: c.name })}
                onChange={n => change(d => ({ ...d, boatClasses: d.boatClasses!.map(x => (x.id === c.id ? { ...x, crewSize: n } : x)) }), 'class.edit')} />
            </label>
            <select value={c.handicap ?? ''} aria-label={t('sail.handicapOf', { name: c.name })}
              onChange={e => change(d => ({ ...d, boatClasses: d.boatClasses!.map(x => (x.id === c.id ? { ...x, handicap: (e.target.value || null) as TimeSystem | null } : x)) }), 'class.edit')}>
              <option value="">{t('sail.handicap.none')}</option>
              {SYSTEMS.map(k => <option key={k} value={k}>{t(`sail.handicap.${k}`)}</option>)}
            </select>
            {many && !boats.some(b => b.classId === c.id) && (
              <button className="btn sm quiet" onClick={() => change(d => ({ ...d, boatClasses: d.boatClasses!.filter(x => x.id !== c.id) }), 'class.edit')}>{t('common.remove')}</button>
            )}
          </div>
        ))}
        <form className="row" onSubmit={e => { e.preventDefault(); addClass(); }}>
          <input value={newClass} placeholder={t('sail.newClass')} aria-label={t('sail.newClass')} style={{ maxWidth: 280 }} onChange={e => setNewClass(e.target.value)} />
          <label className="row">{t('sail.crewSize')} <NumberInput value={newSize} min={1} max={30} onChange={setNewSize} /></label>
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

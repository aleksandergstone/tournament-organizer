// Regulations — where an event's rules are written once and then printed.
//
// Stored on the branding, so a regulation travels with the project file and over
// LAN sync for free, exactly like the rest of the document setup.
import { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { Regulation, normalizeBranding } from '../engine/branding';
import { getFile, MAX_FILE, putFile } from '../engine/file-store';
import { EventFile, uid } from '../engine/types';
import { Alert, Field, Page, Panel, RichTextEditor, Switch } from './kit';
import { useT } from '../i18n';

/** PDFs the organizer already has: opened from here, and handed out on the public page. */
function EventFiles() {
  const t = useT();
  const { domain, update } = useApp();
  const [err, setErr] = useState('');
  const files = domain.tournament.files ?? [];
  const setFiles = (next: EventFile[]) => update(d => ({ ...d, tournament: { ...d.tournament, files: next } }), 'files.edit');
  const add = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE) { setErr(t('files.tooBig', { n: MAX_FILE / 1024 / 1024 })); return; }
    if (await file.slice(0, 5).text() !== '%PDF-') { setErr(t('files.notPdf')); return; }
    const id = uid('file');
    try { await putFile(id, file); } catch { setErr(t('files.failed')); return; }
    setErr('');
    setFiles([...files, { id, title: file.name.replace(/\.pdf$/i, ''), name: file.name, size: file.size }]);
  };
  const open = async (f: EventFile) => {
    const blob = await getFile(f.id).catch(() => null);
    if (!blob) { setErr(t('files.missing')); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = f.name; a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };
  return (
    <Panel title={t('files.title')} sub={t('files.sub')}>
      {err && <Alert tone="err">{err}</Alert>}
      {files.map(f => (
        <div className="row" key={f.id} style={{ marginBottom: 8 }}>
          <input defaultValue={f.title} aria-label={t('files.name')} style={{ maxWidth: 360 }} onBlur={e => {
            const title = e.target.value.trim();
            if (!title) e.target.value = f.title;
            else if (title !== f.title) setFiles(files.map(x => (x.id === f.id ? { ...x, title } : x)));
          }} />
          <span className="muted">{Math.max(1, Math.round(f.size / 1024))} KB</span>
          <button className="btn sm quiet" onClick={() => void open(f)}>{t('files.open')}</button>
          <button className="btn sm quiet" onClick={() => setFiles(files.filter(x => x.id !== f.id))}>{t('common.remove')}</button>
        </div>
      ))}
      {files.length < 6 && <Field label={t('files.add')}><input type="file" accept="application/pdf,.pdf" onChange={e => { void add(e.target.files?.[0]); e.target.value = ''; }} /></Field>}
    </Panel>
  );
}

export default function RegulationTab() {
  const t = useT();
  const { domain, update } = useApp();
  const stored = normalizeBranding(domain.tournament.branding).regulation;
  const [draft, setDraft] = useState<Regulation>(stored);
  useEffect(() => { setDraft(stored); }, [domain.tournament.branding]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next: Regulation) => {
    if (JSON.stringify(next) === JSON.stringify(stored)) return;
    update(d => ({ ...d, tournament: { ...d.tournament, branding: { ...normalizeBranding(d.tournament.branding), regulation: next } } }), 'branding.updated');
  };
  const set = <K extends keyof Regulation>(key: K, value: Regulation[K]) => setDraft(d => ({ ...d, [key]: value }));

  return (
    <Page title={t('reg.title')} sub={t('reg.sub')}>
      <Panel>
        <div className="stack" onBlur={() => commit(draft)}>
          <Field label={t('brand.regTitle')}>
            <input value={draft.title} onChange={e => set('title', e.target.value)} placeholder={t('doc.regulation')} />
          </Field>
          <RichTextEditor value={draft.body} onChange={html => set('body', html)}
            label={t('brand.regBody')} hint={t('brand.regBodyHint')} />
          <Switch checked={draft.includeInDocs} label={t('brand.regInclude')}
            hint={t('brand.regIncludeHint')} onChange={v => commit({ ...draft, includeInDocs: v })} />
        </div>
      </Panel>
      <EventFiles />
    </Page>
  );
}

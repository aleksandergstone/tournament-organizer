// Regulations — where an event's rules are written once and then printed.
//
// Stored on the branding, so a regulation travels with the project file and over
// LAN sync for free, exactly like the rest of the document setup.
import { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { Regulation, normalizeBranding } from '../engine/branding';
import { Field, Page, Panel, RichTextEditor, Switch } from './kit';
import { useT } from '../i18n';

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
    </Page>
  );
}

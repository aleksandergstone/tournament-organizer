// Branding — how the event's documents and public page look and who they are from.
// Every change is saved as soon as the field is left, like everywhere else in the app.
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { Branding, DEFAULT_BRANDING, isHexColor, normalizeBranding } from '../engine/branding';
import { buildReport, ReportKind } from '../engine/output';
import { isFleetRegatta } from '../engine/sailing-modes';
import { renderReportHtml } from '../engine/pdf';
import { describeEvent, hasBracket, hasPointTable } from '../engine/generate';
import { nowIso, type Tournament, TournamentPublicInfo } from '../engine/types';
import { Alert, Button, Collapse, Field, Page, Panel, Segmented, readImage } from './kit';
import { getLocale, INTL_LOCALES, useT, type Dict } from '../i18n';

const BLANK_INFO: TournamentPublicInfo = {
  shortDescription: '', fullDescription: '', organiser: '', contactEmail: '', contactPhone: '',
  website: '', facebook: '', instagram: '', otherLink: '', otherLinkLabel: '',
};
type Tab = 'info' | 'look' | 'texts';
type EventFields = { name: string; location: string; start: string; end: string };
const fieldsOf = (t: Tournament): EventFields => ({ name: t.name, location: t.location ?? '', start: t.dates.start ?? '', end: t.dates.end ?? '' });
type ColorKey = 'accent1' | 'accent2' | 'background' | 'ink' | 'muted' | 'line' | 'surface';
const MORE_COLORS: readonly ColorKey[] = ['background', 'ink', 'muted', 'line', 'surface'];
const COLORS: readonly ColorKey[] = ['accent1', 'accent2', ...MORE_COLORS];

export default function Personalize() {
  const tr = useT();
  const { domain, update } = useApp();
  const t = domain.tournament;
  const [tab, setTab] = useState<Tab>('info');
  const [b, setB] = useState<Branding>(() => normalizeBranding(t.branding));
  const [info, setInfo] = useState<TournamentPublicInfo>({ ...BLANK_INFO, ...t.publicInfo });
  const [ev, setEv] = useState<EventFields>(() => fieldsOf(t));
  const [err, setErr] = useState('');
  useEffect(() => { setB(normalizeBranding(t.branding)); }, [t.branding]);
  useEffect(() => { setEv(fieldsOf(t)); }, [t.name, t.location, t.dates.start, t.dates.end]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setInfo({ ...BLANK_INFO, ...t.publicInfo }); }, [t.publicInfo]);

  const commit = (next: Branding) => {
    const stored = normalizeBranding(t.branding);
    // A colour left half-typed goes back to what it was, not to the app's own blue.
    const colors = Object.fromEntries(COLORS.map(k => [k, isHexColor(next[k]) ? next[k] : stored[k]]));
    const clean = normalizeBranding({ ...next, ...colors });
    setB(clean);
    if (JSON.stringify(clean) === JSON.stringify(stored)) return;
    update(d => ({ ...d, tournament: { ...d.tournament, branding: clean } }), 'branding.updated');
  };
  const commitInfo = () => {
    if (JSON.stringify(info) === JSON.stringify({ ...BLANK_INFO, ...t.publicInfo })) return;
    update(d => ({ ...d, tournament: { ...d.tournament, publicInfo: info } }), 'publicInfo.updated');
  };
  const badDates = !!ev.start && !!ev.end && ev.start > ev.end;
  const commitEvent = () => {
    const name = ev.name.trim() || t.name;
    if (badDates) return;
    const next = { ...ev, name, location: ev.location.trim() };
    setEv(next);
    if (JSON.stringify(next) === JSON.stringify(fieldsOf(t))) return;
    update(d => ({ ...d, tournament: { ...d.tournament, name, location: next.location, dates: { start: next.start || null, end: next.end || null } } }), 'event.updated');
  };
  const set = <K extends keyof Branding>(key: K, value: Branding[K]) => setB(d => ({ ...d, [key]: value }));
  /** For controls that have no "leaving the field": the choice itself is the decision. */
  const choose = (patch: Partial<Branding>) => { const next = { ...b, ...patch }; setB(next); commit(next); };

  const fleet = isFleetRegatta(t.format);
  const html = useMemo(() => {
    // Before the first race there is no table yet, so the start list shows the look.
    const kinds: ReportKind[] = fleet ? ['standings', 'groups'] : [hasPointTable(t.format) ? 'standings' : hasBracket(t.format) ? 'bracket' : 'matches'];
    const reports = kinds.map(kind => buildReport({
      tournament: t, participants: domain.participants, groups: domain.groups, matches: domain.matches,
      resources: domain.resources, branding: normalizeBranding(b), generatedAt: nowIso(), regatta: fleet ? domain : undefined,
    }, kind));
    return renderReportHtml(reports.find(x => x.sections.some(y => y.id !== 'regulation')) ?? reports[0]);
  }, [t, domain, b, fleet]);

  const color = (key: ColorKey) => (
    <Field key={key} label={tr(`brand.${key}` as keyof Dict)} hint={tr(`brand.${key}Hint` as keyof Dict)}>
      <span className="row">
        <input type="color" className="color-input" aria-label={tr(`brand.${key}` as keyof Dict)}
          value={isHexColor(b[key]) ? b[key] : DEFAULT_BRANDING[key]} onChange={e => set(key, e.target.value)} />
        <input className="hex-input" value={b[key]} aria-label={`${tr(`brand.${key}` as keyof Dict)} (hex)`}
          onChange={e => set(key, e.target.value)} />
      </span>
    </Field>
  );
  const line = (key: 'headerNote' | 'footerNote') => (
    <Field label={tr(`brand.${key}`)} hint={tr(`brand.${key}Hint`)}>
      <input value={b[key]} maxLength={200} placeholder={tr(`brand.${key}Placeholder`)} onChange={e => set(key, e.target.value)} />
    </Field>
  );

  return (
    <Page title={tr('personalize.title')} sub={tr('personalize.sub')}>
      <div className="tabbar">
        <Segmented<Tab> value={tab} onChange={setTab} label={tr('personalize.title')} options={[
          { id: 'info', label: tr('personalize.tabInfo') },
          { id: 'look', label: tr('personalize.tabLook') },
          { id: 'texts', label: tr('personalize.tabTexts') },
        ]} />
      </div>
      {err && <Alert tone="err">{err}</Alert>}

      {tab === 'look' && (
        <>
          <Panel title={tr('personalize.logo')} sub={tr('personalize.logoHint')}>
            <div className="grid2">
              <div className="logo-row">
                {b.logoDataUrl ? <img className="logo-preview" src={b.logoDataUrl} alt="" />
                  : <span className="logo-empty">{tr('brand.noLogo')}</span>}
                <Button onClick={() => document.getElementById('brand-logo')?.click()}>
                  {b.logoDataUrl ? tr('brand.replace') : tr('brand.choose')}
                </Button>
                {b.logoDataUrl && <Button className="quiet" onClick={() => choose({ logoDataUrl: '' })}>{tr('common.remove')}</Button>}
                <input id="brand-logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try { setErr(''); choose({ logoDataUrl: await readImage(file, [640, 420, 280, 180]) }); }
                    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
                  }} />
              </div>
              <Field label={tr('personalize.logoPlacement')}>
                <select value={b.logoPlacement} onChange={e => choose({ logoPlacement: e.target.value as Branding['logoPlacement'] })}>
                  <option value="top-left">{tr('personalize.placeTopLeft')}</option>
                  <option value="top-right">{tr('personalize.placeTopRight')}</option>
                  <option value="center">{tr('personalize.placeCenter')}</option>
                  <option value="none">{tr('personalize.placeNone')}</option>
                </select>
              </Field>
            </div>
          </Panel>
          <Panel title={tr('personalize.accent')} sub={tr('personalize.accentHint')}
            actions={<Button className="quiet" onClick={() => choose(Object.fromEntries(
              COLORS.map(k => [k, DEFAULT_BRANDING[k]])))}>{tr('personalize.resetColors')}</Button>}>
            <div onBlur={() => commit(b)}>
              <div className="grid2">{color('accent1')}{color('accent2')}</div>
              <Collapse title={tr('personalize.moreColors')} sub={tr('personalize.moreColorsHint')}>
                <div className="grid2">{MORE_COLORS.map(color)}</div>
              </Collapse>
            </div>
          </Panel>
        </>
      )}

      {tab === 'texts' && (
        <Panel title={tr('personalize.notes')} sub={tr('personalize.notesHint')}>
          <div className="stack" onBlur={() => commit(b)}>
            <div className="grid2">
              <Field label={tr('brand.eventTitle')} hint={tr('brand.eventTitleHint')}>
                <input value={b.eventTitle} placeholder={t.name} onChange={e => set('eventTitle', e.target.value)} />
              </Field>
              <Field label={tr('brand.subtitle')}>
                <input value={b.subtitle} onChange={e => set('subtitle', e.target.value)} />
              </Field>
              <Field label={tr('brand.edition')}>
                <input value={b.edition} onChange={e => set('edition', e.target.value)} />
              </Field>
            </div>
            <div className="grid2">{line('headerNote')}{line('footerNote')}</div>
            <Field label={tr('brand.notes')} hint={tr('brand.notesHint')}>
              <textarea rows={4} value={b.notes} maxLength={1200} placeholder={tr('brand.notesPlaceholder')} onChange={e => set('notes', e.target.value)} />
            </Field>
          </div>
        </Panel>
      )}

      {tab === 'info' && (
        <>
          <Panel title={tr('personalize.event')} sub={tr('personalize.eventHint')}>
            <div className="grid2" onBlur={commitEvent}>
              <Field label={tr(fleet || t.discipline === 'sailing' ? 'sail.name' : 'wizard.name')}>
                <input value={ev.name} onChange={e => setEv({ ...ev, name: e.target.value })} />
              </Field>
              <Field label={tr(t.discipline === 'sailing' ? 'sail.venue' : 'wizard.venue')}>
                <input value={ev.location} onChange={e => setEv({ ...ev, location: e.target.value })} />
              </Field>
              <Field label={tr('wizard.startDate')} error={badDates ? tr('engine.badDates') : undefined}>
                <input type="date" value={ev.start} onChange={e => setEv({ ...ev, start: e.target.value })} />
              </Field>
              <Field label={tr('wizard.endDate')}>
                <input type="date" value={ev.end} onChange={e => setEv({ ...ev, end: e.target.value })} />
              </Field>
            </div>
          </Panel>
          <Panel title={tr('personalize.publicInfo')} sub={tr('personalize.publicInfoHint')}>
            <div className="stack" onBlur={commitInfo}>
              <Field label={tr('publicInfo.shortDescription')} hint={tr('publicInfo.shortDescriptionHint')}>
                <input value={info.shortDescription} maxLength={400} onChange={e => setInfo({ ...info, shortDescription: e.target.value })} />
              </Field>
              <Field label={tr('publicInfo.organiser')} hint={tr('publicInfo.organiserHint')}>
                <input value={info.organiser} onChange={e => setInfo({ ...info, organiser: e.target.value })} />
              </Field>
            </div>
          </Panel>
        </>
      )}

      <Panel title={tr('personalize.webPreview')} sub={tr('personalize.webPreviewHint')}>
        <div className="web-head" style={{ borderBottomColor: b.accent2 }}>
          {b.logoDataUrl && b.logoPlacement !== 'none' && <img src={b.logoDataUrl} alt="" />}
          <div>
            <strong>{b.eventTitle || ev.name}</strong>
            {(b.subtitle || b.edition) && <p>{[b.subtitle, b.edition].filter(Boolean).join(' · ')}</p>}
            <p className="web-facts">{[describeEvent(t), [ev.start, ev.end !== ev.start && ev.end].filter(Boolean).map(x => new Date(`${x}T12:00`).toLocaleDateString(INTL_LOCALES[getLocale()], { day: 'numeric', month: 'short', year: 'numeric' })).join(' – '), ev.location].filter(Boolean).join(' · ')}</p>
            {(b.headerNote || b.footerNote) && <p className="web-facts">{b.headerNote || b.footerNote}</p>}
            {info.organiser && <p className="web-facts">{tr('publicInfo.organiser')}: {info.organiser}</p>}
          </div>
        </div>
        {info.shortDescription && <p className="web-lead">{info.shortDescription}</p>}
      </Panel>

      {tab !== 'info' && (
        <Panel title={tr('personalize.docPreview')} sub={tr('personalize.previewHint')}>
          <iframe className="output-preview" title={tr('out.docPreview')} sandbox="" srcDoc={html} />
        </Panel>
      )}
    </Page>
  );
}

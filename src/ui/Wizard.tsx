import { useApp } from '../state/store';
import { CompetitionFormat, RuleSet } from '../engine/types';
import { useState } from 'react';
import { validateTournament, ValidationIssue } from '../engine/validate';
import { adaptRulesToFormat, validateModeSetup, visibleGroups } from '../engine/mode-info';
import { applyPreset, type Preset } from '../engine/presets';
import { nowIso } from '../engine/types';
import { describeFormat } from '../engine/generate';
import { Alert, Collapse, Field, Page, Panel, StepBar } from './kit';
import {
  ModeExplainer, ModePicker, PresetPicker, PreviewWarning, SettingsForMode, SetupSummary,
} from './modes';
import { blankTournament } from '../engine/model';
import { useT } from '../i18n';

/**
 * Creating a tournament, as a guided conversation rather than a form dump:
 * what kind of event is this → what that mode means → a starting point (preset)
 * → the settings that mode actually uses → a look at what will be generated →
 * a plain summary → create.
 *
 * Every step reads the engine catalogue, so what the wizard promises here is
 * exactly what the generators will do later.
 */
export default function Wizard() {
  const { newProject, go } = useApp();
  const t = useT();
  const [f, setF] = useState(() => ({ ...blankTournament(), sport: t('wizard.defaultSport') }));
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const set = (k: string, v: unknown) => setF(s => ({ ...s, [k]: v }));
  const setRules = (patch: Partial<RuleSet>) => setF(s => ({ ...s, rules: { ...s.rules, ...patch } }));
  const errOf = (field: string) => issues.find(i => i.field === field)?.message;
  const others = issues.filter(i => !['name', 'sport', 'dates'].includes(i.field));
  const count = typeof f.participantCountExpected === 'number' ? f.participantCountExpected : null;
  // Live, while typing: the same checks the engine runs on save.
  const liveIssues = validateModeSetup(f.format, f.rules, count);

  const pickFormat = (format: CompetitionFormat) => {
    setF(s => ({
      ...s,
      format,
      // The format decides the draw rule, so it follows the format. Everything
      // else the organizer set stays exactly as it was.
      rules: {
        ...s.rules, ...adaptRulesToFormat(format, s.rules),
        // Swiss players meet different opponents, so level points are split by how strong those were.
        ...(format === 'swiss' && !s.rules.tiebreakOrder.includes('buchholz')
          ? { tiebreakOrder: ['points', 'buchholz', ...s.rules.tiebreakOrder.filter(k => k !== 'points')] as RuleSet['tiebreakOrder'] } : {}),
      },
      // A mode for individuals is a mode played without team wording.
      individualOrTeam: format === 'individual-match' ? 'individual' : s.individualOrTeam,
    }));
  };
  /**
   * A template implies both a set of rules and, often, a format. Switching the
   * format is announced on the card, and the format's own shape is re-adapted
   * afterwards so the mode still decides anything the template was silent about.
   */
  const usePreset = (preset: Preset) => setF(s => {
    if (preset.format === s.format) return { ...s, rules: applyPreset(s.rules, preset) };
    const rules = applyPreset({ ...s.rules, ...adaptRulesToFormat(preset.format, s.rules) }, preset);
    return {
      ...s,
      format: preset.format,
      rules: { ...rules, ...adaptRulesToFormat(preset.format, rules) },
      individualOrTeam: preset.format === 'individual-match' ? 'individual' : s.individualOrTeam,
    };
  });

  const submit = () => {
    const t = { ...f, updatedAt: nowIso() };
    const bad = validateTournament(t);
    if (bad.length) { setIssues(bad); window.scrollTo({ top: 0 }); return; }
    newProject(t);
  };
  return (
    <Page title={t('wizard.title')} sub={t('wizard.sub')}>
      <StepBar items={[t('wizard.stepDetails'), t('wizard.stepPlayers'), t('wizard.stepGenerate')]} current={0} />

      {others.length > 0 && (
        <Alert tone="err" title={t('wizard.fixFirst')}>
          {others.map(i => <div key={i.field}>{i.message}</div>)}
        </Alert>
      )}

      <Panel title={t('wizard.basics')}>
        <div className="grid2">
          <Field label={t('wizard.name')} required error={errOf('name')}>
            <input value={f.name} data-guide={f.name.trim() ? undefined : ''} onChange={e => set('name', e.target.value)} placeholder={t('wizard.namePlaceholder')} autoFocus />
          </Field>
          <Field label={t('wizard.sport')} required error={errOf('sport')}>
            <input value={f.sport} onChange={e => set('sport', e.target.value)} />
          </Field>
          <Field label={t('wizard.competingAs')}>
            <select value={f.individualOrTeam} onChange={e => set('individualOrTeam', e.target.value)}>
              <option value="team">{t('wizard.teams')}</option>
              <option value="individual">{t('wizard.individual')}</option>
            </select>
          </Field>
          <Field label={t('wizard.expected')} hint={t('wizard.expectedHint')}>
            <input type="number" min={2} value={f.participantCountExpected ?? ''}
              onChange={e => set('participantCountExpected', e.target.value ? Number(e.target.value) : null)} />
          </Field>
          <Field label={t('wizard.startDate')} error={errOf('dates')}>
            <input type="date" value={f.dates.start ?? ''} onChange={e => set('dates', { ...f.dates, start: e.target.value || null })} />
          </Field>
          <Field label={t('wizard.endDate')}>
            <input type="date" value={f.dates.end ?? ''} onChange={e => set('dates', { ...f.dates, end: e.target.value || null })} />
          </Field>
          <Field label={t('wizard.venue')}>
            <input value={f.location ?? ''} onChange={e => set('location', e.target.value)} placeholder={t('wizard.venuePlaceholder')} />
          </Field>
        </div>
      </Panel>

      <Panel title={t('mode.pickTitle')}>
        <ModePicker value={f.format} onChange={pickFormat} excludeSailing />
        <ModeExplainer format={f.format} rules={f.rules} count={count} />
      </Panel>

      <Panel title={t('mode.generateTitle')} sub={t('wizard.previewSub')}>
        <PreviewWarning format={f.format} rules={f.rules} count={count} />
        <SetupSummary format={f.format} rules={f.rules} count={count} />
        {liveIssues.length > 0 && (
          <Alert tone="warn" title={t('rules.checkRules')}>{liveIssues.map((i, k) => <div key={k}>{i.message}</div>)}</Alert>
        )}
        {/* The defaults run a normal event, and every one of these can be changed later
            on the Rules screen, so they wait here until someone wants them. */}
        <Collapse title={t('mode.presetsTitle')} sub={t('mode.presetsSub')}>
          <PresetPicker format={f.format} rules={f.rules} onApply={usePreset} />
        </Collapse>
        <Collapse title={t('mode.settingsTitle')} sub={t('wizard.rulesSub')}>
          <SettingsForMode
            format={f.format} rules={f.rules} set={setRules} count={count}
            groups={visibleGroups(f.format)} issues={liveIssues} />
        </Collapse>
      </Panel>

      <div className="footbar">
        <span className="muted">
          {t('wizard.creates', { name: f.name.trim() || t('wizard.newTournament'), format: describeFormat(f.format) })}
        </span>
        <span className="sp" />
        <button className="btn" onClick={() => go('home')}>{t('common.cancel')}</button>
        <button className="btn primary" data-guide={f.name.trim() ? '' : undefined} onClick={submit}>{t('wizard.create')}</button>
      </div>
    </Page>
  );
}

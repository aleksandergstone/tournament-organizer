import { useState } from 'react';
import { useApp } from '../../state/store';
import { BoatClass, CompetitionFormat, RuleSet, Tournament, uid } from '../../engine/types';
import { blankTournament } from '../../engine/model';
import { validateTournament } from '../../engine/validate';
import { duelFormat, regattaRules, SAILING_MODES } from '../../engine/sailing-modes';
import { Alert, Field, NumberInput, Page, Panel } from '../kit';
import RegattaRules, { regattaIssues } from './RegattaRules';
import { useT, type Dict } from '../../i18n';

export default function SailingWizard() {
  const { newProject, go } = useApp();
  const t = useT();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [dates, setDates] = useState<Tournament['dates']>({ start: null, end: null });
  const [format, setFormat] = useState<CompetitionFormat>('fleet-racing');
  const [rules, setRules] = useState<RuleSet>(() => regattaRules('fleet-racing'));
  const [classes, setClasses] = useState([{ name: '', size: 1 }]);
  const [tried, setTried] = useState(false);
  const duel = duelFormat(format);

  const key = (x: string) => x.trim().toLowerCase();
  const twice = classes.find((c, i) => c.name.trim() && classes.findIndex(x => key(x.name) === key(c.name)) !== i);
  const setClass = (i: number, patch: Partial<(typeof classes)[number]>) => setClasses(all => all.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  const issues = [
    ...validateTournament({ name, sport: 'x', format: duel ?? format, dates, rules }).filter(i => ['name', 'dates'].includes(i.field)),
    ...(duel ? [] : regattaIssues(rules, t)),
    ...(duel || !twice ? [] : [{ field: 'classes', message: t('sail.errClass', { name: twice.name.trim() }) }]),
  ];
  const err = (field: string) => (tried ? issues.find(i => i.field === field)?.message : undefined);

  const create = () => {
    setTried(true);
    if (issues.length) { window.scrollTo({ top: 0 }); return; }
    const tournament: Tournament = {
      ...blankTournament(), name: name.trim(), location: location.trim(), dates, discipline: 'sailing',
      // A regatta of duels runs as an ordinary tournament, so its own name lives in the sport line.
      sport: duel ? `${t('disc.sailing')}: ${t(`format.${format}` as keyof Dict)}` : t('disc.sailing'),
      individualOrTeam: 'team', format: duel ?? format, rules,
    };
    if (duel) { newProject(tournament, {}, 'participants'); return; }
    const named = classes.filter(c => c.name.trim());
    const list: BoatClass[] = (named.length ? named : [{ name: t('sail.openClass'), size: classes[0].size }])
      .map(c => ({ id: uid('class'), name: c.name.trim(), crewSize: c.size }));
    newProject(tournament, { boatClasses: list, boats: [], races: [] }, 'sailing-boats');
  };

  return (
    <Page title={t('sailing.wizardTitle')} sub={t('sailing.wizardSub')}>
      {tried && issues.length > 0 && (
        <Alert tone="err" title={t('wizard.fixFirst')}>{issues.map((i, k) => <div key={k}>{i.message}</div>)}</Alert>
      )}
      <Panel title={t('sailing.wizardStepEvent')}>
        <div className="grid2">
          <Field label={t('sail.name')} required error={err('name')}>
            <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={t('sail.namePlaceholder')} />
          </Field>
          <Field label={t('sail.venue')}>
            <input value={location} onChange={e => setLocation(e.target.value)} placeholder={t('sail.venuePlaceholder')} />
          </Field>
          <Field label={t('wizard.startDate')} error={err('dates')}>
            <input type="date" value={dates.start ?? ''} onChange={e => setDates({ ...dates, start: e.target.value || null })} />
          </Field>
          <Field label={t('wizard.endDate')}>
            <input type="date" value={dates.end ?? ''} onChange={e => setDates({ ...dates, end: e.target.value || null })} />
          </Field>
        </div>
      </Panel>

      <Panel title={t('sail.pickFormat')}>
        {([false, true] as const).map(duels => (
          <div className="mode-group" key={String(duels)}>
            <h3>{t(duels ? 'sail.modesDuel' : 'sail.modesFleet')}</h3>
            <div className="mode-grid" role="radiogroup" aria-label={t(duels ? 'sail.modesDuel' : 'sail.modesFleet')}>
              {SAILING_MODES.filter(m => !!duelFormat(m.format) === duels).map(m => (
                <button type="button" role="radio" aria-checked={format === m.format} key={m.format}
                  className={'mode-card' + (format === m.format ? ' on' : '')}
                  onClick={() => { setFormat(m.format); setRules(regattaRules(m.format)); }}>
                  <span className="mode-card-name">{t(m.format === 'round-robin' ? 'sail.roundRobin' : `format.${m.format}` as keyof Dict)}</span>
                  <span className="mode-card-meaning">{t(m.meaning)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="table-note">{t(SAILING_MODES.find(m => m.format === format)!.example)}</p>
      </Panel>

      {duel ? (
        <Panel title={t('sailing.wizardStepSetup')}><p>{t('sail.duelNote')}</p></Panel>
      ) : (
        <>
          <Panel title={t('sailing.wizardStepClass')}>
            <p className="f-hint">{t('sail.classHint')}</p>
            {classes.map((c, i) => (
              <div className="row class-row" key={i}>
                <input value={c.name} autoFocus={i > 0 && !c.name} aria-label={`${t('sail.className')} ${i + 1}`} placeholder={t('sail.classPlaceholder')} onChange={e => setClass(i, { name: e.target.value })} />
                <label className="row">{t('sail.crewSize')} <NumberInput value={c.size} min={1} max={30} onChange={n => setClass(i, { size: n })} /></label>
                {classes.length > 1 && <button type="button" className="btn sm quiet" onClick={() => setClasses(all => all.filter((_, k) => k !== i))}>{t('common.remove')}</button>}
              </div>
            ))}
            {err('classes') && <p className="err-text">{err('classes')}</p>}
            <button type="button" className="btn" onClick={() => setClasses(all => [...all, { name: '', size: 1 }])}>{t('sail.addClass')}</button>
          </Panel>
          <h2 className="section-title">{t('sailing.wizardStepSetup')}</h2>
          <RegattaRules key={format} format={format} rules={rules} set={patch => setRules(r => ({ ...r, ...patch }))} />
        </>
      )}

      <div className="footbar">
        <span className="muted">{t('sail.changeLater')}</span>
        <span className="sp" />
        <button className="btn" onClick={() => go('home')}>{t('common.cancel')}</button>
        <button className="btn primary" onClick={create}>{t('sailing.wizardCreate')}</button>
      </div>
    </Page>
  );
}

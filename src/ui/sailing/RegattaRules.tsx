// The rules of a fleet regatta. The wizard and the Rules screen both show this
// form, so a regatta is set up and corrected in the same place and words.
import { useState } from 'react';
import type { CompetitionFormat, MedalRaceConfig, RuleSet } from '../../engine/types';
import { groupMode, type GroupMode } from '../../engine/regatta';
import { Field, NumberInput, Panel, Switch } from '../kit';
import { useT } from '../../i18n';

/** "25, 18, 15" ⇄ { 1: 25, 2: 18, 3: 15 } */
const tableText = (p?: Record<number, number>) => Object.keys(p ?? {}).map(Number).sort((a, b) => a - b).map(k => p![k]).join('; ');
export const parseTable = (text: string): Record<number, number> => Object.fromEntries(
  // "25,18,15" is a list, "25; 11,7" has decimal commas.
  text.split(/[;\s]/.test(text.trim()) ? /[;\s]+/ : ',').filter(Boolean)
    .map(x => Number(x.replace(/,$/, '').replace(',', '.'))).filter(Number.isFinite).map((x, i) => [i + 1, x]));

export function regattaIssues(rules: RuleSet, t: ReturnType<typeof useT>): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  if (!((rules.scheduledRaces ?? 0) >= 1)) out.push({ field: 'scheduledRaces', message: t('sail.errRaces') });
  if ((rules.minRacesForSeries ?? 1) > (rules.scheduledRaces ?? 0)) out.push({ field: 'minRacesForSeries', message: t('sail.errMin') });
  if (rules.scoringSystem === 'custom' && Object.keys(rules.customPoints ?? {}).length < 2) out.push({ field: 'customPoints', message: t('sail.errPoints') });
  return out;
}

export default function RegattaRules({ format, rules, set, locked = false }: {
  format: CompetitionFormat; rules: RuleSet; set: (patch: Partial<RuleSet>) => void;
  /** Races were sailed: how the fleet is split can no longer change. */
  locked?: boolean;
}) {
  const t = useT();
  const issues = regattaIssues(rules, t);
  const err = (f: string) => issues.find(i => i.field === f)?.message;
  const mode = groupMode(rules);
  const custom = format === 'custom-regatta';
  const [points, setPoints] = useState(() => tableText(rules.customPoints));

  const drops = (rules.discardProfile?.schedule ?? []).map(([after]) => after);
  const setDrop = (i: number, n?: number) => {
    const next = [...drops];
    if (n === undefined) next.splice(i); else next[i] = n;
    set({ discardProfile: next.length ? { racesToQualify: next[0], schedule: next.map((after, k) => [after, k + 1]) } : undefined });
  };

  const medal: MedalRaceConfig = rules.medalRace ?? { enabled: false, qualifiedCount: 10, doublePoints: true, countsInSeries: true };
  const setMedal = (patch: Partial<MedalRaceConfig>) => set({ medalRace: { ...medal, ...patch } });
  const setMode = (m: GroupMode) => set({
    useFlights: m !== 'none', fixedGroups: m === 'fixed', groupCount: Math.max(2, rules.groupCount ?? 2),
    ...(m === 'fixed' ? { medalRace: { enabled: true, qualifiedCount: 10, doublePoints: false, countsInSeries: false } } : {}),
  });

  return (
    <>
      <Panel title={t('sail.rulesRaces')}>
        <div className="grid2">
          <Field field="scheduledRaces" label={t('sail.raceCount')} error={err('scheduledRaces')}>
            <NumberInput min={1} value={rules.scheduledRaces} onChange={n => set({ scheduledRaces: Math.floor(n) })} />
          </Field>
          <Field field="minRacesForSeries" label={t('sail.minRaces')} hint={t('sail.minRacesHint')} error={err('minRacesForSeries')}>
            <NumberInput min={1} value={rules.minRacesForSeries} onChange={n => set({ minRacesForSeries: Math.floor(n) })} />
          </Field>
        </div>
      </Panel>

      {(mode !== 'none' || custom) && (
        <Panel title={t('sail.rulesGroups')} sub={locked ? t('sail.groupsLocked') : t(`sail.groupMode.${mode}Hint`)}>
          <div className="grid2">
            {custom && (
              <Field field="useFlights" label={t('sail.groupModeLabel')}>
                <select value={mode} disabled={locked} onChange={e => setMode(e.target.value as GroupMode)}>
                  {(['none', 'rotating', 'fixed'] as const).map(m => <option key={m} value={m}>{t(`sail.groupMode.${m}`)}</option>)}
                </select>
              </Field>
            )}
            {mode !== 'none' && (
              <Field field="groupCount" label={t('sail.groupCount')} hint={t('sail.groupCountHint')}>
                <NumberInput min={2} max={26} disabled={locked} value={rules.groupCount ?? 2} onChange={n => set({ groupCount: Math.floor(n) })} />
              </Field>
            )}
            {mode === 'fixed' && (
              <Field field="advancePerGroup" label={t('sail.advance')}>
                <NumberInput min={1} value={rules.advancePerGroup ?? 2} onChange={n => set({ advancePerGroup: Math.floor(n) })} />
              </Field>
            )}
          </div>
        </Panel>
      )}

      {mode !== 'fixed' && (format === 'medal-race' || custom) && (
        <Panel title={t('sail.medalRace')} sub={t('sail.medalHint')}>
          {custom && <Switch checked={medal.enabled} onChange={enabled => setMedal({ enabled })} label={t('sail.medalOn')} />}
          {medal.enabled && (
            <>
              <div className="grid2">
                <Field field="medalRace" label={t('sail.medalCount')}>
                  <NumberInput min={2} value={medal.qualifiedCount} onChange={n => setMedal({ qualifiedCount: Math.floor(n) })} />
                </Field>
              </div>
              <Switch checked={medal.countsInSeries} onChange={countsInSeries => setMedal({ countsInSeries })}
                label={t('sail.medalCarries')} hint={t('sail.medalCarriesHint')} />
              <Switch checked={medal.doublePoints} onChange={doublePoints => setMedal({ doublePoints })} label={t('sail.medalDouble')} />
            </>
          )}
        </Panel>
      )}

      <Panel title={t('sail.rulesScoring')}>
        <div className="grid2">
          <Field field="scoringSystem" label={t('sail.scoring')} hint={t(`sail.scoring.${rules.scoringSystem ?? 'low-point'}Hint`)}>
            <select value={rules.scoringSystem ?? 'low-point'} onChange={e => set({ scoringSystem: e.target.value as RuleSet['scoringSystem'] })}>
              {(['low-point', 'bonus-point', 'high-point', 'custom'] as const).map(s => <option key={s} value={s}>{t(`sail.scoring.${s}`)}</option>)}
            </select>
          </Field>
          {rules.scoringSystem === 'custom' && (
            <Field field="customPoints" label={t('sail.customPoints')} hint={t('sail.customPointsHint')} error={err('customPoints')}>
              <input value={points} placeholder="25; 18; 15; 12" onChange={e => { setPoints(e.target.value); set({ customPoints: parseTable(e.target.value) }); }} />
            </Field>
          )}
          {[...drops, undefined].slice(0, 6).map((after, i) => (
            <Field key={i} field={i === 0 ? 'discardProfile' : undefined}
              label={t('sail.discardAfter', { n: i + 1 })} hint={i === 0 ? t('sail.discardHint') : undefined}>
              <NumberInput min={2} value={after} placeholder={t('sail.never')} empty={() => setDrop(i)} onChange={n => setDrop(i, Math.floor(n))} />
            </Field>
          ))}
        </div>
      </Panel>
    </>
  );
}

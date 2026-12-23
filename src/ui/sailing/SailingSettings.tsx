import { useApp } from '../../state/store';
import { syncRaces } from '../../engine/regatta';
import { describeFormat } from '../../engine/generate';
import { opsOf } from '../../engine/regatta-ops';
import type { RegattaOps } from '../../engine/types';
import { Alert, Field, NumberInput, Page, Panel } from '../kit';
import RegattaRules from './RegattaRules';
import { useT, type Dict } from '../../i18n';

export default function SailingSettings() {
  const { domain, update } = useApp();
  const t = useT();
  const { format, rules } = domain.tournament;
  const ops = opsOf(domain);
  const setOps = (patch: Partial<RegattaOps>) => update(d => ({ ...d, regatta: { ...opsOf(d), ...patch } }), 'rules.edit');
  const sailed = (domain.races ?? []).some(r => r.status === 'finished');
  return (
    <Page title={t('nav.rules')} sub={`${describeFormat(format)}. ${t(`format.meaning.${format}` as keyof Dict)}`}>
      {sailed && <Alert tone="info">{t('sail.rulesAfterStart')}</Alert>}
      <RegattaRules format={format} rules={rules} locked={sailed}
        set={patch => update(d => syncRaces({ ...d, tournament: { ...d.tournament, rules: { ...d.tournament.rules, ...patch } } }), 'rules.edit')} />
      <Panel title={t('cls.title')} sub={t('cls.sub')}>
        <Field label={t('sail.categories')} hint={t('cls.categoriesHint')}>
          <input defaultValue={ops.categories.join(', ')} key={ops.categories.join()} placeholder={t('cls.categoriesExample')}
            onBlur={e => {
              const list = [...new Set(e.target.value.split(',').map(x => x.trim()).filter(Boolean))].slice(0, 20);
              if (list.join() !== ops.categories.join()) setOps({ categories: list });
            }} />
        </Field>
        <div className="grid2">
          <Field label={t('cls.clubTop')} hint={t('cls.clubTopHint')}><NumberInput value={ops.clubTop} min={0} max={50} onChange={n => setOps({ clubTop: n })} /></Field>
          <Field label={t('cls.prizes')} hint={t('cls.prizesHint')}><NumberInput value={ops.prizes} min={1} max={50} onChange={n => setOps({ prizes: n })} /></Field>
        </div>
      </Panel>
    </Page>
  );
}

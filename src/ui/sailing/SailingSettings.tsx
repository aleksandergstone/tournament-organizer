import { useApp } from '../../state/store';
import { syncRaces } from '../../engine/regatta';
import { describeFormat } from '../../engine/generate';
import { Alert, Page } from '../kit';
import RegattaRules from './RegattaRules';
import { useT, type Dict } from '../../i18n';

export default function SailingSettings() {
  const { domain, update } = useApp();
  const t = useT();
  const { format, rules } = domain.tournament;
  const sailed = (domain.races ?? []).some(r => r.status === 'finished');
  return (
    <Page title={t('nav.rules')} sub={`${describeFormat(format)}. ${t(`format.meaning.${format}` as keyof Dict)}`}>
      {sailed && <Alert tone="info">{t('sail.rulesAfterStart')}</Alert>}
      <RegattaRules format={format} rules={rules} locked={sailed}
        set={patch => update(d => syncRaces({ ...d, tournament: { ...d.tournament, rules: { ...d.tournament.rules, ...patch } } }), 'rules.edit')} />
    </Page>
  );
}

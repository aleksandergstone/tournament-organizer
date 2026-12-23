import { useApp, type Screen } from '../state/store';
import { useT, type Dict } from '../i18n';
import { Page } from './kit';

const KINDS: { to: Screen; title: keyof Dict; desc: keyof Dict }[] = [
  { to: 'wizard', title: 'home.typeUniversal', desc: 'home.typeUniversalPurpose' },
  { to: 'sailing-wizard', title: 'home.typeSailing', desc: 'home.typeSailingPurpose' },
];

/** One question, two answers: the choice itself moves on, so there is nothing to confirm. */
export default function TournamentTypePicker() {
  const { go } = useApp();
  const t = useT();
  return (
    <Page title={t('home.newTournament')} sub={t('home.pickTypeSub')}>
      <div className="type-grid">
        {KINDS.map(k => (
          <button key={k.to} className="type-card" onClick={() => go(k.to)}>
            <span className="type-body">
              <span className="type-name">{t(k.title)}</span>
              <span className="type-desc">{t(k.desc)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="footbar">
        <button className="btn" onClick={() => go('home')}>{t('common.cancel')}</button>
      </div>
    </Page>
  );
}

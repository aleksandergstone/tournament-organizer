// The generated structure: the knockout bracket drawn side by side,
// with connector lines between rounds, for every format that ends in a bracket.
import { useApp } from '../state/store';
import { describeEvent, hasBracket } from '../engine/generate';
import { bracketParts, knockoutPlaces, podium } from '../engine/bracket-view';
import { setPlaceMatches } from '../engine/elim';
import { PLAYED } from '../engine/display';
import type { PlacesPlayed } from '../engine/types';
import { Empty, Page, Panel } from './kit';
import { PlacesField } from './modes';
import { BracketCanvas } from './BracketCanvas';
import { matchCounts } from '../engine/display';
import { useT } from '../i18n';

export default function Bracket() {
  const t = useT();
  const { domain, go, update } = useApp();
  const names = new Map(domain.participants.map(p => [p.id, p.name]));
  const pn = (id: string | null | undefined) => (id ? names.get(id) ?? t('common.unknown') : t('common.tbd'));
  const fmt = domain.tournament.format;

  if (!hasBracket(fmt)) {
    return (
      <Page title={t('bracket.notHere')}>
        <Empty title={t('bracket.notHere')} hint={t('bracket.notHereHint')}
          action={<button className="btn primary" onClick={() => go('matches')}>{t('res.title')}</button>} />
      </Page>
    );
  }
  if (domain.matches.length === 0) {
    return (
      <Page title={t('bracket.title')} sub={t('bracket.sub')}>
        <Empty title={t('bracket.emptyTitle')} hint={t('bracket.emptyHint')}
          action={<button className="btn primary" onClick={() => go('rules')}>{t('bracket.goRules')}</button>} />
      </Page>
    );
  }

  const ko = domain.matches.filter(m => !m.groupId);
  const counts = matchCounts(ko);
  const places = podium(knockoutPlaces(ko, pn));
  const isPlace = (m: typeof ko[number]) => m.bracket?.kind === 'place';
  // Every match of a knockout sends one entrant home: four entrants give a third place match, six a fifth.
  const entrants = ko.filter(m => !isPlace(m) && m.result.status !== 'bye').length + 1;
  const most = fmt === 'double-elimination' || entrants < 4 ? 0 : entrants < 6 ? 4 : 8;
  const onPlaces = (placesPlayed: PlacesPlayed) => {
    const matches = setPlaceMatches(domain.matches, placesPlayed);
    const kept = new Set(matches.map(m => m.id));
    if (ko.some(m => !kept.has(m.id) && PLAYED.has(m.result.status)) && !window.confirm(t('bracket.placesLost'))) return;
    update(d => ({ ...d, matches, tournament: { ...d.tournament, rules: { ...d.tournament.rules, placesPlayed } } }), `bracket.places ${placesPlayed}`);
  };
  const inPlay = ko.some(m => m.bracket?.place === 5) ? 8 : ko.some(isPlace) ? 4 : 2;
  return (
    <Page title={t('bracket.title')}
      sub={t('bracket.subPlayed', { format: describeEvent(domain.tournament), played: counts.played, total: counts.total })}
      actions={<button className="btn primary" onClick={() => go('matches')}>{t('bracket.enterResults')}</button>}>
      {places.length > 0 && (
        <ol className="podium">
          {places.map(p => <li key={p.id} className={p.place === 1 ? 'first' : ''}><b>{p.place}.</b> {p.name}</li>)}
        </ol>
      )}
      {ko.length === 0 ? (
        <Empty title={t('bracket.groupStage')} hint={t('bracket.groupStageSub')}
          action={<button className="btn primary" onClick={() => go('standings')}>{t('nav.standings')}</button>} />
      ) : bracketParts(ko).map(p => (
        <Panel key={p.key} title={t(`bracket.${p.key}`)} sub={p.key === 'losers' ? t('bracket.losersHint') : undefined}>
          <BracketCanvas matches={p.matches} pn={pn} />
        </Panel>
      ))}
      {most > 0 && <Panel><PlacesField value={inPlay} most={most} onChange={onPlaces} /></Panel>}
      <p className="table-note">{t('bracket.updateNote')}</p>
    </Page>
  );
}

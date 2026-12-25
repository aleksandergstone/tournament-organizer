// The first-tournament guide. It walks through the real screens rather than a
// copy of them, so what is left at the end is a tournament and not a lesson.
// The control to use next carries data-guide; the ring around it is in app.css.
import { useApp } from '../state/store';
import { GUIDE_SCREEN, GUIDE_STEPS, guideStep } from '../engine/guide';
import { hasBracket } from '../engine/generate';
import { uid } from '../engine/types';
import { useT } from '../i18n';

const showTarget = () => {
  const el = document.querySelector<HTMLElement>('[data-guide]');
  if (!el) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  (el.matches('button') ? el : el.querySelector<HTMLElement>('input, button') ?? el).focus({ preventScroll: true });
};

export default function Guide({ startedOn, onEnd }: { startedOn: string; onEnd(): void }) {
  const { domain, screen, go, update } = useApp();
  const t = useT();
  const step = guideStep(domain, startedOn, screen);
  if (!step) return null;

  const at = GUIDE_STEPS.indexOf(step);
  const n = domain.participants.length;
  const bracket = hasBracket(domain.tournament.format);
  const text = {
    create: t('guide.createBody', { button: t('wizard.create') }),
    players: n < 2 ? t('guide.playersBody') : t('guide.playersMore', { n, button: t('part.continueRules') }),
    draw: t('guide.drawBody', { button: t('rules.generate') }),
    result: t('guide.resultBody', { button: t('res.save') }),
    done: t(bracket ? 'guide.doneBracket' : 'guide.doneTable'),
  }[step];

  const show = () => {
    if (step === 'done') return;
    if (screen === GUIDE_SCREEN[step]) return showTarget();
    go(GUIDE_SCREEN[step]);
    window.setTimeout(showTarget, 60); // after the screen has been drawn
  };
  const addSamples = () => update(d => ({
    ...d,
    participants: [...d.participants, ...t('guide.sampleTeams').split(', ').map((name, i) => ({
      id: uid('p'), name, kind: d.tournament.individualOrTeam === 'team' ? 'team' as const : 'player' as const,
      tags: [], seed: d.participants.length + i + 1, active: true, withdrawnRound: null, avatar: null,
    }))],
  }), 'participants.bulk 4');
  const leaveTo = (to: 'bracket' | 'standings' | 'publish') => { onEnd(); go(to); };

  return (
    <section className={'guide' + (step === 'done' ? ' finished' : '')} aria-label={t('guide.title')}>
      <div className="guide-in">
        <ol className="guide-way" aria-label={t('guide.progress', { n: Math.min(at + 1, 4) })}>
          {GUIDE_STEPS.slice(0, 4).map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'on' : ''}>{i + 1}</li>)}
        </ol>
        <div className="guide-text" role="status">
          <b>{t(`guide.${step}`)}</b>
          <p>{text}</p>
        </div>
        <div className="guide-acts">
          {step === 'players' && n === 0 && screen === 'participants' && <button className="btn" onClick={addSamples}>{t('guide.addSamples')}</button>}
          {step === 'done' ? <>
            <button className="btn primary" onClick={() => leaveTo(bracket ? 'bracket' : 'standings')}>{t(bracket ? 'guide.seeBracket' : 'guide.seeTable')}</button>
            <button className="btn" onClick={() => leaveTo('publish')}>{t('guide.share')}</button>
          </> : <button className="btn primary" onClick={show}>{t('guide.show')}</button>}
          <button className="btn plain" onClick={onEnd}>{t('guide.end')}</button>
        </div>
      </div>
    </section>
  );
}

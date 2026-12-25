// The home screen's bracket, painted on the floor and playable: tap who wins and
// the yellow line runs on, as it does in a real event. It saves nothing.
import { useState } from 'react';
import { useT } from '../i18n';

// x in percent, y in px: the rows keep a thumb-sized height at every width.
const TEAM_Y = [34, 104, 216, 286];
const SEMI_Y = [69, 251];
const FINAL_Y = 160;
const toSemi = (i: number) => `M32 ${TEAM_Y[i]}H38V${SEMI_Y[i >> 1]}H42`;
const toFinal = (i: number) => `M70 ${SEMI_Y[i]}H84V${FINAL_Y}`;

function Lines({ d, className }: { d: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 320" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function HeroBracket() {
  const t = useT();
  const teams = t('guide.sampleTeams').split(', ');
  const [semi, setSemi] = useState<(number | null)[]>([null, null]);
  const [champ, setChamp] = useState<number | null>(null);
  const ready = semi[0] !== null && semi[1] !== null;

  const winSemi = (team: number) => {
    const slot = team >> 1;
    // A corrected semi-final takes its finalist out of the final, as in the app.
    if (champ === semi[slot]) setChamp(null);
    setSemi(s => s.map((v, i) => (i === slot ? team : v)));
  };
  const look = (won: boolean, decided: boolean) => 'hb-team' + (won ? ' won' : decided ? ' out' : '');

  return (
    <div className="hb" role="group" aria-label={t('home.demoLabel')}>
      <div className="hb-board">
        <Lines className="hb-lines" d={[0, 1, 2, 3].map(toSemi).concat([0, 1].map(toFinal)).join('')} />
        {semi.map((team, i) => team !== null && <Lines key={`s${i}-${team}`} className="hb-won from-team" d={toSemi(team)} />)}
        {champ !== null && <Lines key={`f${champ}`} className="hb-won from-semi" d={toFinal(champ >> 1)} />}
        {teams.map((name, i) => (
          <button key={i} className={look(semi[i >> 1] === i, semi[i >> 1] !== null)} style={{ left: 0, width: '32%', top: TEAM_Y[i] - 23 }}
            aria-pressed={semi[i >> 1] === i} onClick={() => winSemi(i)}>{name}</button>
        ))}
        {semi.map((team, i) => (
          <button key={'semi' + i} className={look(champ !== null && champ === team, champ !== null)}
            style={{ left: '42%', width: '28%', top: SEMI_Y[i] - 23 }} disabled={!ready}
            aria-pressed={champ !== null && champ === team} onClick={() => setChamp(team)}>{team === null ? '?' : teams[team]}</button>
        ))}
        <span className={'hb-cup' + (champ !== null ? ' on' : '')} style={{ top: FINAL_Y }} />
        {champ !== null && <b key={champ} className="hb-champ" style={{ top: FINAL_Y }}>{teams[champ]}</b>}
      </div>
      <p className="hb-hint" role="status">
        {champ !== null ? t('home.demoWon', { name: teams[champ] }) : ready ? t('home.demoFinal') : t('home.demoStart')}
      </p>
    </div>
  );
}

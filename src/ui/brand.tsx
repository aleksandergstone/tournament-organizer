// The brand on screen: the mark, the floor with its painted lines, and the line
// that shows how far an event has come. Decoration carries no text and is hidden
// from screen readers.

/** Two lines of a bracket meet; the winner's line runs on to the disc. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M9 46H29V32" fill="none" stroke="#fff" strokeWidth="7" />
      <path d="M9 18H29V32H44" fill="none" stroke="#ffc93c" strokeWidth="7" />
      <circle cx="47" cy="32" r="9" fill="#ffc93c" />
    </svg>
  );
}

/** A hall floor from above: handball, basketball and volleyball lines over each other. */
export function FloorLines() {
  return (
    <svg viewBox="0 0 1200 300" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" fill="none" strokeWidth="5">
      <g stroke="#fff" opacity=".3">
        <path d="M560 -40H1180V340M560 -40V340M870 -40V340" /><circle cx="870" cy="150" r="78" />
      </g>
      <path d="M1180 20C1070 24 1010 80 1010 150S1070 276 1180 280" stroke="#8fd3e8" opacity=".55" />
      <path d="M700 -40V340M1040 -40V340" stroke="#f2553d" opacity=".75" />
      <path d="M640 60H790V150H940" stroke="#ffc93c" /><path d="M640 240H790V150" stroke="#fff" opacity=".85" />
      <circle cx="952" cy="150" r="15" fill="#ffc93c" />
    </svg>
  );
}

/** How much is played: a line running to its disc, which fills at the end. */
export function Way({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const end = 334, x = 6 + (end - 12) * Math.min(1, done / total);
  return (
    <svg className={'way' + (done >= total ? ' full' : '')} viewBox="0 0 346 12" preserveAspectRatio="xMinYMid meet" aria-hidden="true">
      <line x1="0" y1="6" x2={end - 6} y2="6" />
      <line className="gone" x1="0" y1="6" x2={done ? x : 0} y2="6" />
      <circle cx={end} cy="6" r="4.5" />
    </svg>
  );
}

/** The two kinds of event, each drawn with its own lines. */
export function BracketPicture() {
  return (
    <svg viewBox="0 0 420 170" aria-hidden="true" fill="none" strokeWidth="5">
      <path d="M40 60H120V42M40 110H120V128H200M250 128V85" stroke="#fff" opacity=".75" />
      <path className="win-line" pathLength="1" d="M40 24H120V42H250V85H340" stroke="#ffc93c" />
      <path d="M40 146H120V128H250" stroke="#fff" opacity=".75" />
      <circle cx="350" cy="85" r="13" fill="#ffc93c" />
    </svg>
  );
}
export function CoursePicture() {
  return (
    <svg viewBox="0 0 420 170" aria-hidden="true" fill="none" strokeWidth="5">
      <path d="M36 142V60" stroke="#fff" opacity=".75" strokeDasharray="9 9" />
      <path className="win-line" pathLength="1" d="M52 122 130 48 190 108 268 34 372 62 250 138 60 88" stroke="#ffc93c" />
      <circle cx="376" cy="42" r="10" fill="#f2553d" /><circle cx="36" cy="150" r="7" fill="#fff" /><circle cx="36" cy="52" r="7" fill="#fff" />
      <path d="M84 122 104 82 112 128Z" fill="#fff" />
    </svg>
  );
}

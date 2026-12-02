import { RECOGNITION } from '@/content/projects';

/**
 * What he is recognised for, as the `<li>`s of a list: a ledger, one row to an honour, the same on the home page and
 * on /work. A row is three short parts: who gave it (the display face), what it was (mono) and the year. The commas
 * are for anything that reads the row as text; they are not drawn.
 */
export function RecognitionLines({ linkClass }: { linkClass?: string }) {
  return (
    <>
      {RECOGNITION.map((r) => (
        <li key={r.name}>
          <span className="rl-name">
            {r.href ? (
              <a className={linkClass} href={r.href} target="_blank" rel="noopener noreferrer">
                {r.name}
              </a>
            ) : (
              r.name
            )}
          </span>
          <span className="sr-only">, </span>
          <span className="rl-what">{r.what}</span>
          <span className="sr-only">, </span>
          <span className="rl-year">{r.year}</span>
        </li>
      ))}
    </>
  );
}

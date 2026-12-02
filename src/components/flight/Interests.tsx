import Link from 'next/link';
import { Arrow } from '@/components/bits';
import { RecognitionLines } from '@/components/RecognitionLines';

type Attributes = { 'data-at': number; 'data-in'?: boolean };
type Timing = { eyebrow: Attributes; title: Attributes; line: Attributes; meta?: Attributes; act: Attributes };

/**
 * The delta's block: what he is recognised for (lines, never cards) and what
 * comes next. (The sentence of interests was cut at the owner's word, 22
 * November 2026: it comes back only as a designed piece, never as a list.) The
 * lines are `RecognitionLines`, the same ledger as /work's: honours only, no
 * counts (the stations count).
 */
export function Interests({ timing: delta, recogUntil }: { timing: Timing; /** Where, in screens, the label and the recognition lines leave, when that is before the block does. */ recogUntil?: number }) {
  const until = recogUntil == null ? {} : { 'data-fl-until': recogUntil };
  return (
    <>
      <p className="fl-eyebrow" id="into" {...delta.eyebrow} {...until}>
        Recognition
      </p>
      <ul className="fl-recog" {...delta.title} {...until}>
        <RecognitionLines linkClass="fl-recog-link" />
      </ul>
      <p className="fl-line fl-into-next" {...(delta.meta ?? delta.line)}>
        Next: a company, a research paper, and code in tools you open daily.
      </p>
      <Link className="btn fl-into-btn" href="/work" {...delta.act}>
        All work <Arrow />
      </Link>
    </>
  );
}

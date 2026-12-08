import type { QuranScript, WordData } from '../types/quran';

interface ArabicWordProps {
  word: WordData;
  script: QuranScript;
  showTajweedColors: boolean;
}

export function ArabicWord({ word, script, showTajweedColors }: ArabicWordProps) {
  const plainText = script === 'indopak' ? word.ti || word.t : word.t;
  const segments = script === 'indopak' ? word.si || word.s : word.s;

  if (!showTajweedColors) {
    return <span>{plainText}</span>;
  }

  return (
    <>
      {segments.map((seg, idx) =>
        seg.length === 2 ? (
          <span key={idx} className={`tj-${seg[1]}`}>
            {seg[0]}
          </span>
        ) : (
          <span key={idx}>{seg[0]}</span>
        )
      )}
    </>
  );
}

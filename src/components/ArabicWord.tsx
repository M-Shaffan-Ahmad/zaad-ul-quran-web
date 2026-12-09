import type { QuranScript, WordData } from '../types/quran';
import {
  getTajweedMotionKind,
  type WordSegmentZone,
} from '../utils/tajweedTiming';

interface ArabicWordProps {
  word: WordData;
  script: QuranScript;
  showTajweedColors: boolean;
  zones?: WordSegmentZone[];
  activeZoneIndex?: number | null;
  bounceZoneIndex?: number | null;
  activeSegmentIndices?: number[];
  activeHighlightColor?: string;
  highlightPronunciation?: boolean;
  dimUpcomingZones?: boolean;
  showActiveBg?: boolean;
  suppressMotion?: boolean;
}

function getLetterMotionClass(
  rule: string | null | undefined,
  isEmphasized: boolean,
  suppressMotion: boolean
): string {
  if (suppressMotion || !isEmphasized) return '';
  return getTajweedMotionKind(rule) === 'takhfeem'
    ? 'zuq-letter-takhfeem-active'
    : '';
}

export function ArabicWord({
  word,
  script,
  showTajweedColors,
  zones,
  activeZoneIndex,
  bounceZoneIndex: _bounceZoneIndex,
  activeSegmentIndices,
  activeHighlightColor,
  highlightPronunciation = false,
  dimUpcomingZones = false,
  showActiveBg = true,
  suppressMotion = false,
}: ArabicWordProps) {
  if (zones && zones.length > 0) {
    const hasActiveZone = activeZoneIndex !== null && activeZoneIndex !== undefined;

    return (
      <>
        {zones.map((z) => {
          const isZoneActive = hasActiveZone && z.zoneIndex === activeZoneIndex;
          const isUpcoming =
            dimUpcomingZones && hasActiveZone && z.zoneIndex > activeZoneIndex;
          const emphasizePronunciation = hasActiveZone
            ? isZoneActive
            : highlightPronunciation;
          const tjClass = showTajweedColors && z.rule ? `tj-${z.rule}` : '';
          const silentClass =
            z.isSilent && !isUpcoming
              ? isZoneActive
                ? 'opacity-25 transition-opacity duration-150'
                : showTajweedColors || hasActiveZone
                  ? 'opacity-50 transition-opacity duration-150'
                  : ''
              : '';
          const upcomingClass = isUpcoming ? 'zuq-unrecited' : '';
          const activeClass =
            isZoneActive && showActiveBg && !z.isSilent ? 'rounded-sm' : '';
          const pronunciationClass = getLetterMotionClass(
            z.rule,
            emphasizePronunciation,
            suppressMotion
          );
          const className =
            [tjClass, silentClass, upcomingClass, activeClass, pronunciationClass]
              .filter(Boolean)
              .join(' ') || undefined;

          return (
            <span
              key={z.zoneKey}
              className={className}
              style={
                isZoneActive && showActiveBg && !z.isSilent
                  ? {
                      backgroundColor: activeHighlightColor
                        ? `color-mix(in srgb, ${activeHighlightColor} 22%, transparent)`
                        : z.isTajweedZone || z.rule === 'takhfeem'
                          ? `color-mix(in srgb, ${z.colorVar} 22%, transparent)`
                          : 'var(--accent-gold-soft)',
                    }
                  : undefined
              }
            >
              {z.text}
            </span>
          );
        })}
      </>
    );
  }

  const sanitizeInlineDisplay = (text: string) =>
    text
      .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/\s*٦\s*\u08e2/g, ' \u08e2');

  const rawPlainText = sanitizeInlineDisplay(
    script === 'indopak' ? word.ti || word.t : word.t
  );
  const plainText = rawPlainText.replace(/^[ \t]+|[ \t]+$/g, '');
  const segments = script === 'indopak' ? word.si || word.s : word.s;
  const hasActiveSegments = Boolean(
    activeSegmentIndices && activeSegmentIndices.length > 0
  );

  if (!showTajweedColors && !hasActiveSegments && !highlightPronunciation) {
    return <span>{plainText}</span>;
  }

  return (
    <>
      {segments.map((seg, idx) => {
        let segText = sanitizeInlineDisplay(seg[0]);
        if (idx === 0) segText = segText.replace(/^[ \t]+/, '');
        if (idx === segments.length - 1) segText = segText.replace(/[ \t]+$/, '');
        const isSegActive = hasActiveSegments && activeSegmentIndices!.includes(idx);
        const segRule = seg.length === 2 ? seg[1] : undefined;
        const tjClass = showTajweedColors && segRule ? `tj-${segRule}` : '';
        const activeClass = isSegActive && showActiveBg ? 'rounded-sm' : '';
        const emphasizePronunciation = highlightPronunciation || isSegActive;
        const pronunciationClass = getLetterMotionClass(
          segRule,
          emphasizePronunciation,
          suppressMotion
        );
        const className =
          [tjClass, activeClass, pronunciationClass].filter(Boolean).join(' ') ||
          undefined;

        return (
          <span
            key={idx}
            className={className}
            style={
              isSegActive && showActiveBg
                ? {
                    backgroundColor: activeHighlightColor
                      ? `color-mix(in srgb, ${activeHighlightColor} 22%, transparent)`
                      : 'var(--accent-gold-soft)',
                  }
                : undefined
            }
          >
            {segText}
          </span>
        );
      })}
    </>
  );
}

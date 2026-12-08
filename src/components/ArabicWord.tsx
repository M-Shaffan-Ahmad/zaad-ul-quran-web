import type { QuranScript, WordData } from '../types/quran';
import type { WordSegmentZone } from '../utils/tajweedTiming';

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
}

export function ArabicWord({
  word,
  script,
  showTajweedColors,
  zones,
  activeZoneIndex,
  bounceZoneIndex,
  activeSegmentIndices,
  activeHighlightColor,
  highlightPronunciation = false,
  dimUpcomingZones = false,
  showActiveBg = true,
}: ArabicWordProps) {
  if (
    zones &&
    zones.length > 0 &&
    activeZoneIndex !== null &&
    activeZoneIndex !== undefined
  ) {
    return (
      <>
        {zones.map((z) => {
          const isZoneActive = z.zoneIndex === activeZoneIndex;
          const isBounced = z.zoneIndex === bounceZoneIndex;
          const isUpcoming = dimUpcomingZones && z.zoneIndex > activeZoneIndex;
          const isTakhfeem = isZoneActive && z.rule === 'takhfeem';
          const isQalqalah = (isZoneActive && z.rule === 'qalaqah') || isBounced;
          const tjClass = showTajweedColors && z.rule ? `tj-${z.rule}` : '';
          const silentClass = z.isSilent && !isUpcoming ? 'opacity-50' : '';
          const upcomingClass = isUpcoming ? 'zuq-unrecited' : '';
          const activeClass = isZoneActive && showActiveBg ? 'rounded-sm' : '';
          const pronunciationClass = isTakhfeem
            ? 'zuq-letter-takhfeem-active'
            : isQalqalah
              ? 'zuq-letter-qalqalah-active'
              : '';
          const className =
            [tjClass, silentClass, upcomingClass, activeClass, pronunciationClass]
              .filter(Boolean)
              .join(' ') || undefined;

          return (
            <span
              key={z.zoneKey}
              className={className}
              style={
                isZoneActive && showActiveBg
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

  const plainText = script === 'indopak' ? word.ti || word.t : word.t;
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
        const isSegActive = hasActiveSegments && activeSegmentIndices!.includes(idx);
        const segRule = seg.length === 2 ? seg[1] : undefined;
        const tjClass = showTajweedColors && segRule ? `tj-${segRule}` : '';
        const activeClass = isSegActive && showActiveBg ? 'rounded-sm' : '';
        const emphasizePronunciation = highlightPronunciation || isSegActive;
        const pronunciationClass =
          emphasizePronunciation && segRule === 'takhfeem'
            ? 'zuq-letter-takhfeem-active'
            : emphasizePronunciation && segRule === 'qalaqah'
              ? 'zuq-letter-qalqalah-active'
              : '';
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
            {seg[0]}
          </span>
        );
      })}
    </>
  );
}

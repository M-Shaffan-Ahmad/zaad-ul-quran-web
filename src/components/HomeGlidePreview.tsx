import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ArabicWord } from './ArabicWord';
import { DEFAULT_RECITER_ID, getReciterById } from '../data/reciters';
import type { AyahData, QuranScript, SurahData } from '../types/quran';
import { buildAyahTimings, type WordTimingEntry } from '../utils/tajweedTiming';

interface HomeGlidePreviewProps {
  script: QuranScript;
  onOpenFullPractice: () => void;
}

interface PreviewDotInterval {
  entry: WordTimingEntry;
  zoneIndex: number;
  start: number;
  end: number;
  fromX: number;
  toX: number;
  y: number;
}

const PREVIEW_RECITER = getReciterById(DEFAULT_RECITER_ID);
const DEFAULT_PREVIEW_WORD_INDEX = 1;
const AYAH_WORDS = [
  {
    id: 1,
    rule: 'Ghunnah',
    counts: 2,
    meaning: 'Pas be shak · So indeed',
    moveMs: 320,
    dwellMs: 1250,
  },
  {
    id: 2,
    rule: 'Smooth flow',
    counts: 0,
    meaning: 'Ke saath · With',
    moveMs: 280,
    dwellMs: 420,
  },
  {
    id: 3,
    rule: 'Smooth flow',
    counts: 0,
    meaning: 'Har mushkil · Every hardship',
    moveMs: 340,
    dwellMs: 600,
  },
  {
    id: 4,
    rule: "Madd 'Iwad",
    counts: 2,
    meaning: 'Ek aasaani hai · comes ease',
    moveMs: 380,
    dwellMs: 1150,
  },
];
const TRANSLATION_SEGMENTS = {
  roman: [
    { text: 'Pas be shak ', wordIndex: 1 },
    { text: 'har mushkil ', wordIndex: 3 },
    { text: 'ke saath ', wordIndex: 2 },
    { text: 'ek aasaani hai.', wordIndex: 4 },
  ],
  english: [
    { text: 'For indeed, ', wordIndex: 1 },
    { text: 'with ', wordIndex: 2 },
    { text: 'hardship ', wordIndex: 3 },
    { text: '[will be] ease.', wordIndex: 4 },
  ],
};

function getPreferredZoneIndex(entry: WordTimingEntry): number {
  const ghunnahIndex = entry.zones.findIndex((zone) => zone.rule === 'ghunnah');
  if (ghunnahIndex >= 0) return ghunnahIndex;
  const semanticIndex = entry.zones.findIndex(
    (zone) => zone.isTajweedZone || zone.rule === 'takhfeem'
  );
  return semanticIndex >= 0 ? semanticIndex : 0;
}

export function HomeGlidePreview({ script, onOpenFullPractice }: HomeGlidePreviewProps) {
  const [ayah, setAyah] = useState<AyahData | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [translationLanguage, setTranslationLanguage] = useState<keyof typeof TRANSLATION_SEGMENTS>('roman');
  const [activeWordIndex, setActiveWordIndex] = useState(DEFAULT_PREVIEW_WORD_INDEX);
  const [activeZoneIndex, setActiveZoneIndex] = useState<number | null>(null);
  const [pillRunKey, setPillRunKey] = useState(0);
  const [thumbStyle, setThumbStyle] = useState({ x: 0, width: 0, ready: false });
  const [ghostState, setGhostState] = useState({
    x: 0,
    y: 0,
    moveMs: AYAH_WORDS[DEFAULT_PREVIEW_WORD_INDEX - 1].moveMs,
    pressing: false,
    holding: false,
    positioned: false,
  });
  const stageRef = useRef<HTMLElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const demoCancelledRef = useRef(false);
  const demoStartedRef = useRef(false);
  const demoFrameRef = useRef<number | null>(null);
  const pointerSessionRef = useRef<{
    pointerId: number;
    highestWordIndex: number;
    highestZoneIndex: number;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/data/surahs/94.json?v13', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<SurahData>;
      })
      .then((surah) => {
        const previewAyah = surah.ayahs.find((item) => item.n === 5);
        if (!previewAyah) throw new Error('Preview ayah missing');
        setAyah(previewAyah);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setPreviewError(true);
      });
    return () => controller.abort();
  }, []);

  const timings = useMemo(
    () => (ayah ? buildAyahTimings(94, ayah, PREVIEW_RECITER, 1, script) : []),
    [ayah, script]
  );
  const activeEntry =
    timings.find((entry) => entry.word.i === activeWordIndex) ?? timings[0] ?? null;
  const resolvedZoneIndex = activeEntry
    ? activeZoneIndex !== null && activeEntry.zones[activeZoneIndex]
      ? activeZoneIndex
      : getPreferredZoneIndex(activeEntry)
    : 0;
  const activeWord = AYAH_WORDS[activeWordIndex - 1] ?? AYAH_WORDS[0];
  const isHoldRule = activeWord.counts > 0;

  const syncRailThumb = useCallback((index: number) => {
    const wordElement = wordRefs.current[index];
    const railElement = railRef.current;
    if (!wordElement || !railElement) return;
    const wordRect = wordElement.getBoundingClientRect();
    const railRect = railElement.getBoundingClientRect();
    const width = Math.max(28, wordRect.width - 16);
    const x = wordRect.left + wordRect.width / 2 - railRect.left - width / 2;
    setThumbStyle({ x, width, ready: true });
  }, []);

  const getZoneDotPath = useCallback((entry: WordTimingEntry, zoneIndex: number) => {
    const wordElement = wordRefs.current[entry.word.i];
    const stageElement = stageRef.current;
    const railElement = railRef.current;
    const zone = entry.zones[zoneIndex];
    if (!wordElement || !stageElement || !railElement || !zone) return null;
    const wordRect = wordElement.getBoundingClientRect();
    const stageRect = stageElement.getBoundingClientRect();
    const railRect = railElement.getBoundingClientRect();
    const width = Math.max(28, wordRect.width - 16);
    const wordCenterX = wordRect.left + wordRect.width / 2 - stageRect.left;
    return {
      startX: wordCenterX + width * (0.5 - zone.startFraction),
      endX: wordCenterX + width * (0.5 - zone.endFraction),
      y: railRect.top + railRect.height / 2 - stageRect.top,
    };
  }, []);

  const cancelDemo = useCallback(() => {
    if (demoCancelledRef.current) return;
    demoCancelledRef.current = true;
    if (demoFrameRef.current !== null) {
      window.cancelAnimationFrame(demoFrameRef.current);
      demoFrameRef.current = null;
    }
    setGhostState((current) => ({ ...current, pressing: false, holding: false }));
  }, []);

  const activateWord = useCallback(
    (entry: WordTimingEntry, fromUser = true) => {
      if (fromUser) cancelDemo();
      setActiveWordIndex(entry.word.i);
      setActiveZoneIndex(getPreferredZoneIndex(entry));
      setPillRunKey((current) => current + 1);
    },
    [cancelDemo]
  );

  useLayoutEffect(() => {
    let mounted = true;
    const update = () => {
      if (mounted) syncRailThumb(activeWordIndex);
    };
    update();
    const observer = new ResizeObserver(update);
    if (railRef.current) observer.observe(railRef.current);
    const activeWord = wordRefs.current[activeWordIndex];
    if (activeWord) observer.observe(activeWord);
    window.addEventListener('resize', update);
    void document.fonts.ready.then(update);
    return () => {
      mounted = false;
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [activeWordIndex, syncRailThumb, timings]);

  useEffect(() => {
    if (
      timings.length === 0 ||
      demoStartedRef.current ||
      demoCancelledRef.current ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    let cancelled = false;
    const startDemo = () => {
      if (cancelled || demoCancelledRef.current || demoStartedRef.current) return;
      const initialEntry =
        timings.find((entry) => entry.word.i === DEFAULT_PREVIEW_WORD_INDEX) ?? timings[0];
      const initialPath = initialEntry ? getZoneDotPath(initialEntry, 0) : null;
      if (!initialEntry || !initialPath) return;
      demoStartedRef.current = true;
      setGhostState({
        x: initialPath.startX,
        y: initialPath.y,
        moveMs: AYAH_WORDS[DEFAULT_PREVIEW_WORD_INDEX - 1].moveMs,
        pressing: false,
        holding: false,
        positioned: true,
      });

      const intervals: PreviewDotInterval[] = [];
      let cursor = 700;
      let previousX = initialPath.startX;
      for (const entry of timings) {
        const word = AYAH_WORDS[entry.word.i - 1] ?? AYAH_WORDS[0];
        const paths = entry.zones.map((_, zoneIndex) => getZoneDotPath(entry, zoneIndex));
        const zonePaths = paths.filter(
          (path): path is NonNullable<typeof path> => path !== null
        );
        const firstPath = zonePaths[0];
        const lastPath = zonePaths[zonePaths.length - 1];
        if (!firstPath || !lastPath || zonePaths.length !== entry.zones.length) continue;

        const wordStart = cursor;
        intervals.push({
          entry,
          zoneIndex: 0,
          start: cursor,
          end: cursor + word.moveMs,
          fromX: previousX,
          toX: firstPath.startX,
          y: firstPath.y,
        });
        cursor += word.moveMs;

        const zoneMotionMs = Math.max(1, word.dwellMs - word.moveMs);
        const rawDurations = entry.zones.map((zone) =>
          zone.expectedMs > 0 ? zone.expectedMs : 60
        );
        const rawTotal = rawDurations.reduce((sum, duration) => sum + duration, 0) || 1;
        let zoneElapsed = 0;
        zonePaths.forEach((path, zoneIndex) => {
          const duration =
            zoneIndex === zonePaths.length - 1
              ? Math.max(1, zoneMotionMs - zoneElapsed)
              : Math.max(1, Math.floor((zoneMotionMs * rawDurations[zoneIndex]) / rawTotal));
          intervals.push({
            entry,
            zoneIndex,
            start: cursor + zoneElapsed,
            end: cursor + zoneElapsed + duration,
            fromX: path.startX,
            toX: path.endX,
            y: path.y,
          });
          zoneElapsed += duration;
        });
        cursor = wordStart + word.dwellMs;
        previousX = lastPath.endX;
      }
      if (intervals.length === 0) return;

      const demoEnd = cursor + 160;
      const startTime = performance.now();
      let lastWordKey = '';
      let lastIntervalKey = '';
      const stepDemo = () => {
        if (cancelled || demoCancelledRef.current) {
          demoFrameRef.current = null;
          return;
        }
        const elapsed = performance.now() - startTime;
        if (elapsed >= demoEnd) {
          demoFrameRef.current = null;
          setGhostState((current) => ({ ...current, pressing: false, holding: false }));
          activateWord(timings[0], false);
          return;
        }

        const current = intervals.find(
          (interval) => elapsed >= interval.start && elapsed < interval.end
        );
        if (current) {
          const progress = Math.min(
            1,
            Math.max(0, (elapsed - current.start) / Math.max(1, current.end - current.start))
          );
          const x = current.fromX + (current.toX - current.fromX) * progress;
          const ghostElement = ghostRef.current;
          if (ghostElement) {
            ghostElement.style.setProperty('--x', `${x}px`);
            ghostElement.style.setProperty('--y', `${current.y}px`);
          }

          if (current.entry.wordKey !== lastWordKey) {
            lastWordKey = current.entry.wordKey;
            activateWord(current.entry, false);
          }
          const intervalKey = `${current.entry.wordKey}:${current.zoneIndex}:${current.start}`;
          if (intervalKey !== lastIntervalKey) {
            lastIntervalKey = intervalKey;
            const word = AYAH_WORDS[current.entry.word.i - 1] ?? AYAH_WORDS[0];
            setActiveZoneIndex(current.zoneIndex);
            setGhostState({
              x,
              y: current.y,
              moveMs: word.moveMs,
              pressing: true,
              holding:
                word.counts > 0 &&
                current.zoneIndex === getPreferredZoneIndex(current.entry),
              positioned: true,
            });
          }
        }
        demoFrameRef.current = window.requestAnimationFrame(stepDemo);
      };
      demoFrameRef.current = window.requestAnimationFrame(stepDemo);
    };

    void document.fonts.ready.then(() => {
      if (cancelled || demoCancelledRef.current || demoStartedRef.current) return;
      demoFrameRef.current = window.requestAnimationFrame(startDemo);
    });

    return () => {
      cancelled = true;
      if (demoFrameRef.current !== null) {
        window.cancelAnimationFrame(demoFrameRef.current);
        demoFrameRef.current = null;
      }
    };
  }, [activateWord, getZoneDotPath, timings]);

  const activateAtPoint = useCallback(
    (clientX: number, clientY: number, enforceForward: boolean) => {
      cancelDemo();
      const surface = surfaceRef.current;
      const hit = document
        .elementFromPoint(clientX, clientY)
        ?.closest<HTMLElement>('[data-home-glide-word]');
      if (!surface || !hit || !surface.contains(hit)) return;
      const wordIndex = Number(hit.dataset.homeGlideWord);
      const entry = timings.find((item) => item.word.i === wordIndex);
      if (!entry) return;
      const rect = hit.getBoundingClientRect();
      const rtlFraction = Math.max(
        0,
        Math.min(1, (rect.right - clientX) / Math.max(1, rect.width))
      );
      const zoneIndex = Math.max(
        0,
        entry.zones.findIndex(
          (zone) => rtlFraction >= zone.startFraction && rtlFraction <= zone.endFraction
        )
      );
      const session = pointerSessionRef.current;
      if (enforceForward && session) {
        if (wordIndex < session.highestWordIndex) return;
        if (
          wordIndex === session.highestWordIndex &&
          zoneIndex < session.highestZoneIndex
        ) {
          return;
        }
        session.highestWordIndex = Math.max(session.highestWordIndex, wordIndex);
        session.highestZoneIndex =
          wordIndex === activeWordIndex ? Math.max(session.highestZoneIndex, zoneIndex) : zoneIndex;
      }
      if (wordIndex !== activeWordIndex) {
        setPillRunKey((current) => current + 1);
      }
      setActiveWordIndex(wordIndex);
      setActiveZoneIndex(zoneIndex);
    },
    [activeWordIndex, cancelDemo, timings]
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerSessionRef.current = {
      pointerId: event.pointerId,
      highestWordIndex: 0,
      highestZoneIndex: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    activateAtPoint(event.clientX, event.clientY, true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = pointerSessionRef.current;
    if (session) {
      if (session.pointerId === event.pointerId) {
        activateAtPoint(event.clientX, event.clientY, true);
      }
    } else if (event.pointerType === 'mouse') {
      activateAtPoint(event.clientX, event.clientY, false);
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerSessionRef.current?.pointerId !== event.pointerId) return;
    pointerSessionRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      ref={stageRef}
      id="silent-glide-preview"
      aria-label="Interactive Silent Glide preview"
      className={`glide-stage ${isHoldRule ? 'theme-hold' : 'theme-flow'} relative flex w-full min-w-0 scroll-mt-24 flex-col`}
      onPointerEnter={cancelDemo}
      onPointerDown={cancelDemo}
      onTouchStart={cancelDemo}
      onFocusCapture={cancelDemo}
    >
      {ghostState.positioned ? (
        <div
          ref={ghostRef}
          aria-hidden="true"
          className={`ghost-touch ${ghostState.pressing ? 'is-pressing' : ''} ${
            ghostState.holding ? 'is-holding' : ''
          }`}
          style={
            {
              '--x': `${ghostState.x}px`,
              '--y': `${ghostState.y}px`,
              '--move-ms': `${ghostState.moveMs}ms`,
            } as CSSProperties
          }
        />
      ) : null}

      <div className="glide-header">
        <span className="glide-badge">
          Silent Glide<span className="glide-badge-suffix"> | Tajweed</span>
        </span>
        <div className="glide-header-tools">
          <span className="glide-ref">
            <span className="glide-ref-name">Ash-Sharh | </span>94:5
          </span>
          <div className="glide-language-toggle" role="group" aria-label="Preview translation language">
            <button
              type="button"
              className={translationLanguage === 'roman' ? 'is-active' : ''}
              aria-label="Show Roman Urdu translation"
              aria-pressed={translationLanguage === 'roman'}
              onClick={() => setTranslationLanguage('roman')}
            >
              RU
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className={translationLanguage === 'english' ? 'is-active' : ''}
              aria-label="Show Saheeh International English translation"
              aria-pressed={translationLanguage === 'english'}
              onClick={() => setTranslationLanguage('english')}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      {previewError ? (
        <div className="flex flex-1 flex-col items-start justify-center py-6">
          <p className="text-xs leading-relaxed text-[#b8c7bf]">
            The preview could not load. The full ayah is still available in practice mode.
          </p>
          <button
            type="button"
            onClick={onOpenFullPractice}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#d9c58e]"
          >
            Open Silent Glide
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div
            ref={surfaceRef}
            dir="rtl"
            role="group"
            aria-label="Glide right to left across the Arabic words"
            className={`home-glide-words tajweed-active ${
              script === 'uthmani' ? 'font-quran-uthmani' : 'font-quran-indopak'
            }`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={() => {
              pointerSessionRef.current = null;
            }}
          >
            {!ayah
              ? [0, 1, 2, 3].map((item) => (
                  <span
                    key={item}
                    className="my-3 h-9 w-14 animate-pulse rounded-lg bg-white/10 motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ))
              : timings.map((entry) => {
                  const isActive = activeEntry?.wordKey === entry.wordKey;
                  return (
                    <button
                      key={entry.wordKey}
                      ref={(element) => {
                        wordRefs.current[entry.word.i] = element;
                      }}
                      type="button"
                      data-home-glide-word={entry.word.i}
                      aria-label={`Word ${entry.word.i}: ${entry.word.ro}`}
                      onFocus={() => activateWord(entry)}
                      onClick={() => activateWord(entry)}
                      className={`home-glide-word ${isActive ? 'is-active' : ''}`}
                    >
                      <ArabicWord
                        word={entry.word}
                        script={script}
                        showTajweedColors
                        zones={entry.zones}
                        activeZoneIndex={isActive ? resolvedZoneIndex : null}
                        showActiveBg={false}
                        suppressMotion
                      />
                    </button>
                  );
                })}
          </div>

          <div ref={railRef} className="glide-rail" aria-hidden="true">
            {thumbStyle.ready ? (
              <div
                className="glide-rail-thumb"
                style={{
                  width: thumbStyle.width,
                  transform: `translate3d(${thumbStyle.x}px, 0, 0)`,
                }}
              />
            ) : null}
          </div>

          <p className="roman-line" lang={translationLanguage === 'roman' ? 'ur-Latn' : 'en'}>
            {TRANSLATION_SEGMENTS[translationLanguage].map((segment) => (
              <span
                key={segment.wordIndex}
                className={`roman-segment ${
                  segment.wordIndex === activeWordIndex ? 'is-active' : ''
                }`}
              >
                {segment.text}
              </span>
            ))}
          </p>

          <div className="glide-footer" role="status" aria-live="polite">
            <div className="glide-info">
              <div
                key={`${activeEntry?.wordKey ?? 'loading'}:${pillRunKey}`}
                className={`rule-pill ${isHoldRule ? 'is-hold' : ''}`}
                style={{ '--hold-ms': `${activeWord.dwellMs}ms` } as CSSProperties}
              >
                <span>
                  {activeWord.rule}
                  {activeWord.counts > 0 ? ` · hold ${activeWord.counts} counts` : ''}
                </span>
                {activeWord.counts > 0 ? (
                  <span
                    className="beat-dots"
                    aria-label={`Hold ${activeWord.counts} counts`}
                  >
                    {Array.from({ length: activeWord.counts }).map((_, index) => (
                      <span
                        key={index}
                        className="beat-dot"
                        style={{ animationDelay: `${index * 500}ms` }}
                      />
                    ))}
                  </span>
                ) : null}
              </div>
              <span className="word-meaning">
                {activeEntry ? activeWord.meaning : 'Loading word meanings…'}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenFullPractice}
              className="full-practice-btn"
            >
              Full practice
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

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
    { text: 'ek aasaanii hai.', wordIndex: 4 },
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
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const demoCancelledRef = useRef(false);
  const demoStartedRef = useRef(false);
  const demoFrameRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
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

  const getDotCoords = useCallback((index: number) => {
    const wordElement = wordRefs.current[index];
    const stageElement = stageRef.current;
    const railElement = railRef.current;
    if (!wordElement || !stageElement || !railElement) return null;
    const wordRect = wordElement.getBoundingClientRect();
    const stageRect = stageElement.getBoundingClientRect();
    const railRect = railElement.getBoundingClientRect();
    return {
      x: wordRect.left + wordRect.width / 2 - stageRect.left,
      y: railRect.top + railRect.height / 2 - stageRect.top,
    };
  }, []);

  const cancelDemo = useCallback(() => {
    if (demoCancelledRef.current) return;
    demoCancelledRef.current = true;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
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
      const initial = getDotCoords(DEFAULT_PREVIEW_WORD_INDEX);
      if (!initial) return;
      demoStartedRef.current = true;
      setGhostState({
        x: initial.x,
        y: initial.y,
        moveMs: AYAH_WORDS[DEFAULT_PREVIEW_WORD_INDEX - 1].moveMs,
        pressing: false,
        holding: false,
        positioned: true,
      });

      let elapsed = 700;
      timings.forEach((entry, index) => {
        const word = AYAH_WORDS[index] ?? AYAH_WORDS[0];
        const timerId = window.setTimeout(() => {
          if (cancelled || demoCancelledRef.current) return;
          const coords = getDotCoords(entry.word.i);
          if (!coords) return;
          activateWord(entry, false);
          setGhostState({
            x: coords.x,
            y: coords.y,
            moveMs: word.moveMs,
            pressing: true,
            holding: word.counts > 0,
            positioned: true,
          });
        }, elapsed);
        timersRef.current.push(timerId);
        elapsed += word.dwellMs;
      });

      const endTimerId = window.setTimeout(() => {
        if (cancelled || demoCancelledRef.current) return;
        setGhostState((current) => ({ ...current, pressing: false, holding: false }));
        activateWord(timings[0], false);
      }, elapsed + 160);
      timersRef.current.push(endTimerId);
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
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [activateWord, getDotCoords, timings]);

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
      if (wordIndex !== activeWordIndex || zoneIndex !== resolvedZoneIndex) {
        setPillRunKey((current) => current + 1);
      }
      setActiveWordIndex(wordIndex);
      setActiveZoneIndex(zoneIndex);
    },
    [activeWordIndex, cancelDemo, resolvedZoneIndex, timings]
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
        <span className="glide-badge">Silent Glide · Tajweed</span>
        <div className="glide-header-tools">
          <span className="glide-ref">Ash-Sharh · 94:5</span>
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
                key={`${activeEntry?.wordKey ?? 'loading'}:${resolvedZoneIndex}:${pillRunKey}`}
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

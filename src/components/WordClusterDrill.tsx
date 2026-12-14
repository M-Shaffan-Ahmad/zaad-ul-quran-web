import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import type { ReciterInfo } from '../data/reciters';
import { getRuleInfo } from '../data/tajweedRules';
import type { QuranScript, WordData, ZoneIssueKind } from '../types/quran';
import { getTimingCoachingCue } from '../utils/tajweedFeedback';
import {
  buildWordZones,
  getExpectedWordTiming,
  getTajweedMotionKind,
  type WordSegmentZone,
} from '../utils/tajweedTiming';

interface WordClusterDrillProps {
  word: WordData;
  prevWord?: WordData;
  nextWord?: WordData;
  script: QuranScript;
  reciter: ReciterInfo;
  paceMultiplier: number;
  showTajweedColors: boolean;
  tajweedMotionEffects?: boolean;
}

interface ZoneDrillResult {
  zoneIndex: number;
  status: 'passed' | 'rushed' | 'overheld' | 'qalqalah_bounce';
  actualMs: number;
  expectedMs: number;
  maxPassMs: number;
}

interface DrillIssueItem {
  zone: WordSegmentZone;
  issue: ZoneIssueKind;
  actualMs: number;
}

interface LiveDrillState {
  mode: 'glide' | 'pacer';
  zoneIndex: number;
  progressRatio: number;
  currentBeat: number;
  targetCounts: number;
  zoneReached: boolean;
  wordCompleted: boolean;
  isOverheld: boolean;
  qalqalahBounced: boolean;
  reachedTarget: boolean;
}

const QALQALAH_BOUNCE_PX = 11;

export function WordClusterDrill({
  word,
  prevWord,
  nextWord,
  script,
  reciter,
  paceMultiplier,
  showTajweedColors,
  tajweedMotionEffects = true,
}: WordClusterDrillProps) {
  const { expectedMs, maxPassMs } = useMemo(
    () => getExpectedWordTiming(word, prevWord, reciter, paceMultiplier),
    [paceMultiplier, prevWord, reciter, word]
  );

  const zones = useMemo(
    () =>
      buildWordZones(`drill:${word.i}`, word, script, expectedMs, 'drill', nextWord),
    [expectedMs, nextWord, script, word]
  );

  const [results, setResults] = useState<Record<number, ZoneDrillResult>>({});
  const [live, setLive] = useState<LiveDrillState | null>(null);
  const [completedSummary, setCompletedSummary] = useState<{
    passedAll: boolean;
    issues: DrillIssueItem[];
    wholeWordOverheldMs?: number;
  } | null>(null);

  const pointerIdRef = useRef<number | null>(null);
  const sessionRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    advancedForward: boolean;
    activeZoneIndex: number;
    zoneEnterTime: number;
    zoneDwellMs: Record<number, number>;
    zoneMinY: Record<number, number>;
    zoneMaxY: Record<number, number>;
    zoneBounced: Set<number>;
    hapticFired: Set<number>;
    overheldHaptic: Set<number>;
  } | null>(null);

  const glideRafRef = useRef<number | null>(null);
  const pacerRafRef = useRef<number | null>(null);
  const [pacing, setPacing] = useState(false);

  const stopGlideRaf = useCallback(() => {
    if (glideRafRef.current !== null) {
      cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = null;
    }
  }, []);

  const stopPacer = useCallback(() => {
    if (pacerRafRef.current !== null) {
      cancelAnimationFrame(pacerRafRef.current);
      pacerRafRef.current = null;
    }
    setPacing(false);
    setLive((prev) => (prev?.mode === 'pacer' ? null : prev));
  }, []);

  const resetDrill = useCallback(() => {
    stopGlideRaf();
    stopPacer();
    pointerIdRef.current = null;
    sessionRef.current = null;
    setResults({});
    setLive(null);
    setCompletedSummary(null);
  }, [stopGlideRaf, stopPacer]);

  useEffect(() => {
    resetDrill();
    return () => {
      stopGlideRaf();
      if (pacerRafRef.current !== null) {
        cancelAnimationFrame(pacerRafRef.current);
        pacerRafRef.current = null;
      }
    };
  }, [word.i, script, reciter.id, paceMultiplier, resetDrill, stopGlideRaf]);

  const resolveZoneIndexAtX = useCallback(
    (railEl: HTMLElement, clientX: number): number => {
      const items = railEl.querySelectorAll<HTMLElement>('[data-drill-zone]');
      let bestIdx = 0;
      let bestDist = Infinity;

      for (const item of items) {
        const idx = Number(item.dataset.drillZone);
        if (!Number.isFinite(idx)) continue;
        const rect = item.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) {
          return idx;
        }
        const dist =
          clientX < rect.left ? rect.left - clientX : clientX - rect.right;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
      return bestIdx;
    },
    []
  );

  const lastNonSilentIdx = useMemo(() => {
    for (let i = zones.length - 1; i >= 0; i -= 1) {
      if (!zones[i].isSilent) return i;
    }
    return Math.max(0, zones.length - 1);
  }, [zones]);

  const startGlideLoop = useCallback(() => {
    stopGlideRaf();
    const tick = () => {
      const s = sessionRef.current;
      if (!s) {
        glideRafRef.current = null;
        return;
      }

      const now = performance.now();
      const zone = zones[s.activeZoneIndex] ?? zones[0];
      const dwell = (s.zoneDwellMs[zone.zoneIndex] ?? 0) + (now - s.zoneEnterTime);

      const localDenom = zone.isTajweedZone
        ? Math.max(zone.expectedMs, 100)
        : Math.max(zone.expectedMs, 80);
      const localRatio = Math.min(1, dwell / localDenom);
      const progressRatio =
        zone.startFraction + localRatio * (zone.endFraction - zone.startFraction);

      const targetCounts =
        zone.isTajweedZone && !zone.requiresBounce && !zone.isNoHoldRule
          ? zone.targetCounts
          : 0;
      const currentBeat =
        targetCounts > 0
          ? Math.min(targetCounts, Math.floor(localRatio * targetCounts) + 1)
          : 0;

      const isOverheld =
        !zone.isSilent && zone.maxPassMs > 0 && dwell > zone.maxPassMs;
      const qalqalahBounced = zone.requiresBounce
        ? s.zoneBounced.has(zone.zoneIndex)
        : false;

      let zoneReached: boolean;
      if (zone.requiresBounce) {
        zoneReached = qalqalahBounced && !isOverheld;
      } else if (zone.isNoHoldRule) {
        zoneReached = !isOverheld;
      } else if (zone.isTajweedZone) {
        zoneReached = dwell >= zone.minPassMs && !isOverheld;
      } else {
        zoneReached =
          (zone.isSilent || dwell >= Math.min(80, zone.expectedMs)) && !isOverheld;
      }

      const allPriorOk = zones.every((z) => {
        if (z.zoneIndex >= zone.zoneIndex || z.isSilent) return true;
        const prevDwell = s.zoneDwellMs[z.zoneIndex] ?? 0;
        if (z.maxPassMs > 0 && prevDwell > z.maxPassMs) return false;
        if (z.requiresBounce) return s.zoneBounced.has(z.zoneIndex);
        if (z.isNoHoldRule) return true;
        if (z.isTajweedZone) return prevDwell >= z.minPassMs;
        return true;
      });
      const wordCompleted =
        zone.zoneIndex >= lastNonSilentIdx && zoneReached && allPriorOk && !isOverheld;

      if (
        zone.isTajweedZone &&
        !zone.requiresBounce &&
        !zone.isNoHoldRule &&
        zoneReached &&
        !s.hapticFired.has(zone.zoneIndex)
      ) {
        s.hapticFired.add(zone.zoneIndex);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(10);
          } catch {
            // ignore
          }
        }
      }

      if (isOverheld && !s.overheldHaptic.has(zone.zoneIndex)) {
        s.overheldHaptic.add(zone.zoneIndex);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([18, 25, 18]);
          } catch {
            // ignore
          }
        }
      }

      setLive({
        mode: 'glide',
        zoneIndex: zone.zoneIndex,
        progressRatio,
        currentBeat,
        targetCounts,
        zoneReached,
        wordCompleted,
        isOverheld,
        qalqalahBounced,
        reachedTarget: wordCompleted,
      });

      glideRafRef.current = requestAnimationFrame(tick);
    };
    glideRafRef.current = requestAnimationFrame(tick);
  }, [lastNonSilentIdx, stopGlideRaf, zones]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      stopPacer();
      pointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const startIdx = resolveZoneIndexAtX(e.currentTarget, e.clientX);
      const now = performance.now();

      setCompletedSummary(null);
      setResults({});

      sessionRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startTime: now,
        advancedForward: false,
        activeZoneIndex: startIdx,
        zoneEnterTime: now,
        zoneDwellMs: {},
        zoneMinY: { [startIdx]: e.clientY },
        zoneMaxY: { [startIdx]: e.clientY },
        zoneBounced: new Set(),
        hapticFired: new Set(),
        overheldHaptic: new Set(),
      };
      startGlideLoop();
    },
    [resolveZoneIndexAtX, startGlideLoop, stopPacer]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      const s = sessionRef.current;
      if (!s) return;

      const curZone = zones[s.activeZoneIndex];
      if (curZone) {
        const zIdx = curZone.zoneIndex;
        const prevMin = s.zoneMinY[zIdx];
        const prevMax = s.zoneMaxY[zIdx];
        s.zoneMinY[zIdx] = prevMin === undefined ? e.clientY : Math.min(prevMin, e.clientY);
        s.zoneMaxY[zIdx] = prevMax === undefined ? e.clientY : Math.max(prevMax, e.clientY);
        if (
          curZone.requiresBounce &&
          s.zoneMaxY[zIdx] - s.zoneMinY[zIdx] >= QALQALAH_BOUNCE_PX &&
          !s.zoneBounced.has(zIdx)
        ) {
          s.zoneBounced.add(zIdx);
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate([10, 30, 10]);
            } catch {
              // ignore
            }
          }
        }
      }

      const idx = resolveZoneIndexAtX(e.currentTarget, e.clientX);
      if (idx <= s.activeZoneIndex) {
        // Forward-only RTL progression inside word drill
        return;
      }

      const now = performance.now();
      const prevZone = zones[s.activeZoneIndex];
      if (prevZone) {
        s.zoneDwellMs[prevZone.zoneIndex] =
          (s.zoneDwellMs[prevZone.zoneIndex] ?? 0) + (now - s.zoneEnterTime);
      }
      s.activeZoneIndex = idx;
      s.zoneEnterTime = now;
      s.zoneMinY[idx] = e.clientY;
      s.zoneMaxY[idx] = e.clientY;
      s.advancedForward = true;
    },
    [resolveZoneIndexAtX, zones]
  );

  const handlePointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
      stopGlideRaf();

      const s = sessionRef.current;
      sessionRef.current = null;
      setLive(null);
      if (!s) return;

      const now = performance.now();
      const dx = e.clientX - s.startX;
      const dist = Math.hypot(dx, e.clientY - s.startY);
      const elapsed = now - s.startTime;
      const activeZone = zones[s.activeZoneIndex];
      const activeDwell =
        (s.zoneDwellMs[s.activeZoneIndex] ?? 0) + (now - s.zoneEnterTime);
      const activeOverheld =
        Boolean(activeZone && !activeZone.isSilent && activeZone.maxPassMs > 0 && activeDwell > activeZone.maxPassMs) ||
        elapsed > maxPassMs;

      let activeReached = true;
      if (activeZone?.requiresBounce) {
        activeReached = s.zoneBounced.has(activeZone.zoneIndex) && !activeOverheld;
      } else if (activeZone?.isNoHoldRule) {
        activeReached = !activeOverheld;
      } else if (activeZone?.isTajweedZone) {
        activeReached = activeDwell >= activeZone.minPassMs && !activeOverheld;
      }

      // Silent cancel on pointercancel, accidental tap, or backward L->R swipe (unless overheld)
      if (
        e.type === 'pointercancel' ||
        (!activeOverheld && !s.advancedForward && dist < 10 && elapsed < 220) ||
        (!activeOverheld && !s.advancedForward && dx > 14 && !activeReached)
      ) {
        return;
      }

      if (activeZone) {
        s.zoneDwellMs[activeZone.zoneIndex] = activeDwell;
      }

      const nextResults: Record<number, ZoneDrillResult> = {};
      const issues: DrillIssueItem[] = [];

      for (const z of zones) {
        if (z.isSilent) continue;
        const actualMs = Math.round(s.zoneDwellMs[z.zoneIndex] ?? 0);

        if (z.requiresBounce) {
          if (!s.zoneBounced.has(z.zoneIndex)) {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'qalqalah_bounce',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
            issues.push({ zone: z, issue: 'qalqalah_bounce', actualMs });
          } else if (z.maxPassMs > 0 && actualMs > z.maxPassMs) {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'overheld',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
            issues.push({ zone: z, issue: 'overheld', actualMs });
          } else {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'passed',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
          }
        } else if (z.isNoHoldRule) {
          if (z.maxPassMs > 0 && actualMs > z.maxPassMs) {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'overheld',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
            issues.push({ zone: z, issue: 'izhar_overheld', actualMs });
          } else {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'passed',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
          }
        } else if (z.isTajweedZone) {
          if (actualMs < z.minPassMs) {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'rushed',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
            issues.push({ zone: z, issue: 'rushed', actualMs });
          } else if (z.maxPassMs > 0 && actualMs > z.maxPassMs) {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'overheld',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
            issues.push({ zone: z, issue: 'overheld', actualMs });
          } else {
            nextResults[z.zoneIndex] = {
              zoneIndex: z.zoneIndex,
              status: 'passed',
              actualMs,
              expectedMs: z.expectedMs,
              maxPassMs: z.maxPassMs,
            };
          }
        } else if (z.maxPassMs > 0 && actualMs > z.maxPassMs) {
          nextResults[z.zoneIndex] = {
            zoneIndex: z.zoneIndex,
            status: 'overheld',
            actualMs,
            expectedMs: z.expectedMs,
            maxPassMs: z.maxPassMs,
          };
          issues.push({ zone: z, issue: 'overheld', actualMs });
        }
      }

      const wholeWordOverheldMs =
        issues.length === 0 && elapsed > maxPassMs ? Math.round(elapsed) : undefined;

      setResults(nextResults);
      setCompletedSummary({
        passedAll: issues.length === 0 && !wholeWordOverheldMs,
        issues,
        wholeWordOverheldMs,
      });
    },
    [maxPassMs, stopGlideRaf, zones]
  );

  const toggleDrillPacer = useCallback(() => {
    if (pacing) {
      stopPacer();
      return;
    }

    stopGlideRaf();
    setCompletedSummary(null);
    setResults({});
    setPacing(true);

    const intervals: { zone: WordSegmentZone; start: number; end: number; dur: number }[] = [];
    let cursor = 0;
    for (const z of zones) {
      const dur = z.expectedMs > 0 ? z.expectedMs : 70;
      intervals.push({ zone: z, start: cursor, end: cursor + dur, dur });
      cursor += dur;
    }
    const total = cursor || 1;
    const startTime = performance.now();
    let lastZoneIdx = -1;

    const step = () => {
      const elapsed = performance.now() - startTime;
      if (elapsed >= total) {
        stopPacer();
        return;
      }
      const iv =
        intervals.find((item) => elapsed >= item.start && elapsed < item.end) ??
        intervals[intervals.length - 1];
      if (iv.zone.zoneIndex !== lastZoneIdx) {
        lastZoneIdx = iv.zone.zoneIndex;
        if (iv.zone.requiresBounce && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([12, 26, 12]);
          } catch {
            // ignore vibration restrictions
          }
        }
      }
      const localMs = elapsed - iv.start;
      const localRatio = Math.min(1, localMs / Math.max(80, iv.dur));
      const progressRatio =
        iv.zone.startFraction +
        localRatio * (iv.zone.endFraction - iv.zone.startFraction);
      const targetCounts =
        iv.zone.isTajweedZone && !iv.zone.requiresBounce && !iv.zone.isNoHoldRule
          ? iv.zone.targetCounts
          : 0;
      const currentBeat =
        targetCounts > 0
          ? Math.min(targetCounts, Math.floor(localRatio * targetCounts) + 1)
          : 0;
      const zoneReached =
        !iv.zone.isTajweedZone ||
        iv.zone.requiresBounce ||
        iv.zone.isNoHoldRule ||
        localMs >= iv.zone.minPassMs;
      const wordCompleted = iv.zone.zoneIndex >= lastNonSilentIdx && zoneReached;

      setLive({
        mode: 'pacer',
        zoneIndex: iv.zone.zoneIndex,
        progressRatio,
        currentBeat,
        targetCounts,
        zoneReached,
        wordCompleted,
        isOverheld: false,
        qalqalahBounced: Boolean(iv.zone.requiresBounce),
        reachedTarget: wordCompleted,
      });

      pacerRafRef.current = requestAnimationFrame(step);
    };

    pacerRafRef.current = requestAnimationFrame(step);
  }, [lastNonSilentIdx, pacing, stopGlideRaf, stopPacer, zones]);

  const isIndopak = script === 'indopak';
  const quranFontClass = isIndopak ? 'font-quran-indopak' : 'font-quran-uthmani';
  const activeZone = live ? zones[live.zoneIndex] : null;
  const activeRuleInfo =
    (activeZone?.isTajweedZone || activeZone?.rule === 'takhfeem') &&
    activeZone.rule
      ? getRuleInfo(activeZone.rule)
      : null;

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-[var(--text-primary)]">
            Letter-by-Letter Timing Drill
          </h3>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Glide R → L across clusters · synced to {reciter.shortName}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleDrillPacer}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              pacing
                ? 'bg-[var(--accent-gold)] text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {pacing ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span>{pacing ? 'Stop' : 'Pacer'}</span>
          </button>

          {completedSummary ? (
            <button
              type="button"
              onClick={resetDrill}
              aria-label="Reset letter drill"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Enlarged Cursive-Safe Arabic Word */}
      <div
        dir="rtl"
        className={`${quranFontClass} ${
          showTajweedColors ? 'tajweed-active' : ''
        } ${
          live?.mode === 'pacer' ? 'zuq-spotlight-ayah' : ''
        } mt-3 flex justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-4xl leading-relaxed sm:text-5xl`}
      >
        {(() => {
          const allowMotion = tajweedMotionEffects && !live?.isOverheld;
          const wordMotionKind = allowMotion
            ? getTajweedMotionKind(activeZone?.rule)
            : null;
          const wordMotionClass =
            wordMotionKind === 'qalqalah'
              ? 'inline-block zuq-qalqalah-vibrate'
              : wordMotionKind === 'takhfeem'
                ? 'inline-block zuq-takhfeem-swell'
                : wordMotionKind === 'madd'
                  ? 'inline-block zuq-madd-spread'
                  : wordMotionKind === 'ghunnah'
                    ? 'inline-block zuq-ghunnah-spread'
                    : wordMotionKind === 'izhar'
                      ? 'inline-block zuq-izhar-crisp'
                      : undefined;
          const wordHoldMs = Math.max(450, Math.min(2800, activeZone?.expectedMs ?? expectedMs));
          const wordHoldStyle =
            wordMotionKind === 'madd' || wordMotionKind === 'ghunnah'
              ? ({ '--zuq-hold-ms': `${wordHoldMs}ms` } as CSSProperties)
              : undefined;

          return (
            <span
              className={`whitespace-pre${wordMotionClass ? ` ${wordMotionClass}` : ''}`}
              style={wordHoldStyle}
            >
              {zones.map((z) => {
                const isActive = live?.zoneIndex === z.zoneIndex;
                const isUnrecited =
                  live?.mode === 'pacer' && z.zoneIndex > live.zoneIndex;
                const res = results[z.zoneIndex];
                const tjClass = showTajweedColors && z.rule ? `tj-${z.rule}` : '';
                const silentClass =
                  z.isSilent && !isUnrecited
                    ? isActive
                      ? 'opacity-25 transition-opacity duration-150'
                      : 'opacity-45 transition-opacity duration-150'
                    : '';
                const unrecitedClass = isUnrecited ? 'zuq-unrecited' : '';

                let bgStyle: string | undefined;
                if (isActive && live.mode !== 'pacer' && !z.isSilent) {
                  bgStyle = live.isOverheld
                    ? 'var(--accent-rose-soft)'
                    : z.isTajweedZone || z.rule === 'takhfeem'
                      ? `color-mix(in srgb, ${z.colorVar} 22%, transparent)`
                      : 'var(--accent-gold-soft)';
                } else if (res?.status === 'passed') {
                  bgStyle = 'var(--accent-emerald-soft)';
                } else if (res?.status === 'overheld') {
                  bgStyle = 'var(--accent-rose-soft)';
                } else if (res?.status === 'qalqalah_bounce') {
                  bgStyle = 'color-mix(in srgb, var(--tajweed-qalqalah) 18%, transparent)';
                } else if (res?.status === 'rushed') {
                  bgStyle = 'var(--accent-amber-soft)';
                }
                const highlightClass = bgStyle ? 'rounded-sm' : '';

                const zMotion =
                  allowMotion && isActive ? getTajweedMotionKind(z.rule) : null;
                const pronunciationClass =
                  zMotion === 'takhfeem' ? 'zuq-letter-takhfeem-active' : '';

                return (
                  <span
                    key={z.zoneKey}
                    className={
                      [
                        tjClass,
                        silentClass,
                        unrecitedClass,
                        highlightClass,
                        pronunciationClass,
                      ]
                        .filter(Boolean)
                        .join(' ') || undefined
                    }
                    style={bgStyle ? { backgroundColor: bgStyle } : undefined}
                  >
                    {z.text}
                  </span>
                );
              })}
            </span>
          );
        })()}
      </div>

      {/* Full-Width Proportional Cluster Glide Rail */}
      <div
        dir="rtl"
        aria-label="Cluster timing drill glide rail"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="glide-surface mt-2.5 flex h-15 w-full cursor-ew-resize items-stretch gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5"
      >
        {zones.map((z) => {
          const isActive = live?.zoneIndex === z.zoneIndex;
          const res = results[z.zoneIndex];
          const isQalqalahTile = Boolean(isActive && !live.isOverheld && z.requiresBounce);
          const isTakhfeemTile = Boolean(isActive && !live.isOverheld && z.rule === 'takhfeem');

          let tileClass = 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70';
          if (isActive) {
            const tileEmerald =
              !live.isOverheld &&
              (live.wordCompleted || (z.isTajweedZone && live.zoneReached));
            tileClass = live.isOverheld
              ? 'border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] ring-1 ring-[var(--accent-rose)]'
              : z.requiresBounce
                ? 'border-[var(--tajweed-qalqalah)] bg-[color-mix(in_srgb,var(--tajweed-qalqalah)_16%,transparent)] ring-2 ring-[var(--tajweed-qalqalah)]'
                : z.rule === 'takhfeem'
                  ? 'border-[var(--tajweed-takhfeem)] bg-[color-mix(in_srgb,var(--tajweed-takhfeem)_18%,transparent)] ring-2 ring-[var(--tajweed-takhfeem)]'
                  : tileEmerald
                    ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] ring-1 ring-[var(--accent-emerald)]'
                    : 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] ring-1 ring-[var(--accent-amber)]';
          } else if (res?.status === 'passed') {
            tileClass =
              'border-[var(--accent-emerald)]/60 bg-[var(--accent-emerald-soft)]/80';
          } else if (res?.status === 'overheld') {
            tileClass = 'border-[var(--accent-rose)] bg-[var(--accent-rose-soft)]';
          } else if (res?.status === 'qalqalah_bounce') {
            tileClass =
              'border-[var(--tajweed-qalqalah)] bg-[color-mix(in_srgb,var(--tajweed-qalqalah)_14%,transparent)]';
          } else if (res?.status === 'rushed') {
            tileClass = 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]';
          } else if (z.isSilent) {
            tileClass = 'border-dashed border-[var(--border-subtle)] opacity-60';
          }

          return (
            <div
              key={z.zoneKey}
              data-drill-zone={z.zoneIndex}
              style={{ flexGrow: Math.max(0.35, z.weight), flexBasis: 0 }}
              className={`flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-lg border px-1 transition-colors ${
                isQalqalahTile
                  ? 'zuq-qalqalah-vibrate '
                  : isTakhfeemTile
                    ? 'zuq-takhfeem-swell '
                    : ''
              }${tileClass}`}
            >
              <span
                dir="rtl"
                className={`${quranFontClass} truncate text-base leading-none text-[var(--text-primary)]`}
              >
                {z.displayText || '·'}
              </span>
              {z.isSilent ? (
                <span className="mt-1 font-sans text-[9px] font-semibold text-[var(--text-muted)]">
                  skip
                </span>
              ) : z.isTajweedZone || z.rule === 'takhfeem' ? (
                <span
                  className="seg-count mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-sans text-[9px] leading-none font-extrabold"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${z.colorVar} 16%, transparent)`,
                    color: z.colorVar,
                  }}
                >
                  {z.rule === 'takhfeem' ? 'Heavy' : z.badge}
                </span>
              ) : (
                <span className="mt-1.5 h-1 w-3 rounded-full bg-[var(--border-strong)]" />
              )}
            </div>
          );
        })}
      </div>

      {/* Live / Result Feedback Bar */}
      <div className="mt-2.5 min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        {live && activeZone ? (
          <div>
            {(() => {
              const isQalqalahActive =
                !live.isOverheld && activeZone.rule === 'qalaqah';
              const isTakhfeemActive =
                !live.isOverheld && activeZone.rule === 'takhfeem';
              const drillEmerald =
                !live.isOverheld &&
                (live.wordCompleted ||
                  (activeZone.isTajweedZone && live.zoneReached));
              let drillText: string;
              if (live.mode === 'pacer') {
                drillText = activeZone.hint;
              } else if (live.isOverheld) {
                drillText = activeZone.isNoHoldRule
                  ? 'Izhar Halqi — NO Ghunnah! Move on ←'
                  : 'Over-stretched! Move on ←';
              } else if (activeZone.requiresBounce) {
                drillText = live.qalqalahBounced
                  ? live.wordCompleted
                    ? 'Crisp Qalqalah bounce!'
                    : 'Crisp Qalqalah bounce! ←'
                  : 'Flick ↑ to bounce!';
              } else if (activeZone.rule === 'takhfeem') {
                drillText = 'Heavy, full-mouth sound ←';
              } else if (activeZone.isNoHoldRule) {
                drillText = 'Crisp, NO Ghunnah hold! ←';
              } else if (activeZone.isTajweedZone) {
                if (!live.zoneReached) {
                  drillText = activeZone.hint;
                } else if (!live.wordCompleted) {
                  drillText = `${activeRuleInfo?.label ?? 'Hold'} complete — glide ←`;
                } else {
                  drillText = 'Word complete!';
                }
              } else {
                drillText = live.wordCompleted
                  ? 'Word complete!'
                  : 'Glide ← to next cluster';
              }
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate font-semibold ${
                        live.isOverheld
                          ? 'text-[var(--accent-rose)]'
                          : isQalqalahActive
                            ? 'text-[var(--tajweed-qalqalah)]'
                            : isTakhfeemActive
                              ? 'text-[var(--tajweed-takhfeem)]'
                              : drillEmerald
                                ? 'text-[var(--accent-emerald)]'
                                : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {activeRuleInfo && !live.isOverheld
                        ? `${activeRuleInfo.label}: `
                        : ''}
                      {drillText}
                    </span>

                    {live.targetCounts > 0 ? (
                      <div className="flex shrink-0 items-center gap-1">
                        {Array.from({ length: live.targetCounts }, (_, i) => (
                          <span
                            key={i}
                            className={`h-2 w-2 rounded-full ${
                              i < live.currentBeat
                                ? live.isOverheld
                                  ? 'bg-[var(--accent-rose)]'
                                  : drillEmerald
                                    ? 'bg-[var(--accent-emerald)]'
                                    : 'bg-[var(--accent-amber)]'
                                : 'bg-[var(--border-strong)]'
                            }`}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                    <div
                      className={`h-full rounded-full transition-colors ${
                        live.isOverheld
                          ? 'bg-[var(--accent-rose)]'
                          : isQalqalahActive
                            ? 'bg-[var(--tajweed-qalqalah)]'
                            : isTakhfeemActive
                              ? 'bg-[var(--tajweed-takhfeem)]'
                              : drillEmerald
                                ? 'bg-[var(--accent-emerald)]'
                                : 'bg-[var(--accent-amber)]'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round(live.progressRatio * 100))}%`,
                      }}
                    />
                  </div>
                </>
              );
            })()}
          </div>
        ) : completedSummary ? (
          completedSummary.passedAll ? (
            <div className="flex items-center gap-2 font-semibold text-[var(--accent-emerald)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Exact Tajweed placement &amp; timing!</span>
            </div>
          ) : (
            <div className="space-y-1 text-[var(--accent-amber)]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Polish these exact clusters:</span>
              </div>
              {completedSummary.issues.map(({ zone, issue, actualMs }) => {
                const info = zone.rule ? getRuleInfo(zone.rule) : null;
                return (
                  <div
                    key={zone.zoneKey}
                    className="text-[11px] text-[var(--text-secondary)]"
                  >
                    {issue === 'qalqalah_bounce' ? (
                      <>
                        Flick ↑ to bounce{' '}
                        <span
                          dir="rtl"
                          className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}
                        >
                          {zone.displayText}
                        </span>{' '}
                        (Qalqalah)
                      </>
                    ) : issue === 'izhar_overheld' ? (
                      <>
                        Keep{' '}
                        <span
                          dir="rtl"
                          className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}
                        >
                          {zone.displayText}
                        </span>{' '}
                        crisp — move on without a nasal hold
                      </>
                    ) : issue === 'overheld' ? (
                      <>
                        {getTimingCoachingCue(
                          actualMs,
                          zone.expectedMs,
                          zone.targetCounts,
                          'overheld'
                        )}{' '}
                        on{' '}
                        <span
                          dir="rtl"
                          className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}
                        >
                          {zone.displayText}
                        </span>
                      </>
                    ) : (
                      <>
                        {getTimingCoachingCue(
                          actualMs,
                          zone.expectedMs,
                          zone.targetCounts,
                          'rushed'
                        )}{' '}
                        on{' '}
                        <span
                          dir="rtl"
                          className={`arabic-chip-token ${quranFontClass} text-sm text-[var(--text-primary)]`}
                        >
                          {zone.displayText}
                        </span>{' '}
                        · hold {info?.label ?? 'Tajweed'} longer
                      </>
                    )}
                  </div>
                );
              })}
              {completedSummary.wholeWordOverheldMs ? (
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Whole word held a bit too long — keep a steady pace
                </div>
              ) : null}
            </div>
          )
        ) : (
          <p className="text-[11px] text-[var(--text-muted)]">
            Slide right → left on the cluster rail above, or tap <strong>Pacer</strong> to watch the beat timing.
          </p>
        )}
      </div>
    </div>
  );
}

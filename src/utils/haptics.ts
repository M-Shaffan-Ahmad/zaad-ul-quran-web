export function isWebHapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

function pulse(enabled: boolean, pattern: number | number[]): void {
  if (!enabled || !isWebHapticsSupported()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore browser vibration restrictions
  }
}

/** Subtle tick when crossing a word boundary on the glide rail */
export function hapticWordTick(enabled: boolean): void {
  pulse(enabled, 6);
}

/** Light tick when entering a Tajweed hold zone */
export function hapticZoneEnter(enabled: boolean): void {
  pulse(enabled, 10);
}

/** Confirmation pulse when a Tajweed hold target is reached */
export function hapticHoldReached(enabled: boolean): void {
  pulse(enabled, 20);
}

/** Rhythmic pulse on Madd / Ghunnah beat counts (2 / 4 / 6) */
export function hapticMaddBeat(enabled: boolean, isFinalBeat: boolean): void {
  pulse(enabled, isFinalBeat ? 14 : 8);
}

/** Cue pulse when entering a Qalqalah zone or word */
export function hapticQalqalahEnter(enabled: boolean): void {
  pulse(enabled, [10, 22, 10]);
}

/** Crisp double-tap confirmation when Qalqalah upward flick bounces */
export function hapticQalqalahBounce(enabled: boolean): void {
  pulse(enabled, [14, 24, 18]);
}

/** Warning pulse when a Tajweed hold or Izhar is over-held */
export function hapticOverheld(enabled: boolean): void {
  pulse(enabled, [18, 28, 18]);
}

/** Gentle nudge when a word finishes flagged for Tajweed polish */
export function hapticFlagged(enabled: boolean): void {
  pulse(enabled, 18);
}

/** Micro-tick on each Bismillah calibration word */
export function hapticCalStep(enabled: boolean): void {
  pulse(enabled, 6);
}

/** Confirmation pulse when 10-second calibration succeeds */
export function hapticCalSuccess(enabled: boolean): void {
  pulse(enabled, [12, 30, 18]);
}

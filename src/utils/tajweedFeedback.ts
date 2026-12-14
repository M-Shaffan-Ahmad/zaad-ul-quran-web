export function getTimingCoachingCue(
  actualMs: number,
  expectedMs: number,
  targetCounts: number,
  issue: 'rushed' | 'overheld'
): string {
  if (expectedMs > 0 && targetCounts > 0) {
    const countDurationMs = expectedMs / targetCounts;
    const differenceMs =
      issue === 'overheld' ? actualMs - expectedMs : expectedMs - actualMs;
    if (differenceMs >= countDurationMs * 0.5) {
      const counts = Math.max(1, Math.round(differenceMs / countDurationMs));
      return `~${counts} ${counts === 1 ? 'count' : 'counts'} too ${
        issue === 'overheld' ? 'slow' : 'quick'
      }`;
    }
  }

  return issue === 'overheld' ? 'Held a bit too long' : 'A little too quick';
}

export interface RuntimeHealth {
  startedAt: string;
  uptimeSeconds: number;
  lastClockGapAt: string | null;
  lastClockGapMs: number | null;
}

interface ClockGap {
  atMs: number;
  gapMs: number;
}

export function createRuntimeHealthMonitor(
  startedAtMs = Date.now(),
  clockGapThresholdMs = 90_000,
) {
  let lastTickMs = startedAtMs;
  let lastClockGap: ClockGap | null = null;

  return {
    observe(nowMs = Date.now()): void {
      const gapMs = nowMs - lastTickMs;
      if (gapMs > clockGapThresholdMs) {
        lastClockGap = { atMs: nowMs, gapMs };
      }
      lastTickMs = nowMs;
    },
    health(nowMs = Date.now()): RuntimeHealth {
      return {
        startedAt: new Date(startedAtMs).toISOString(),
        uptimeSeconds: Math.max(0, Math.floor((nowMs - startedAtMs) / 1000)),
        lastClockGapAt: lastClockGap
          ? new Date(lastClockGap.atMs).toISOString()
          : null,
        lastClockGapMs: lastClockGap?.gapMs ?? null,
      };
    },
  };
}

export const runtimeHealth = createRuntimeHealthMonitor();

setInterval(() => runtimeHealth.observe(), 60_000).unref();

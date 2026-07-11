import { describe, expect, it } from "vitest";
import { createRuntimeHealthMonitor } from "../src/system/runtimeHealth.js";

describe("runtime health", () => {
  it("records clock gaps that indicate sleep or resume", () => {
    const monitor = createRuntimeHealthMonitor(1_000, 5_000);

    monitor.observe(2_000);
    expect(monitor.health(2_000).lastClockGapMs).toBeNull();

    monitor.observe(10_000);
    expect(monitor.health(10_000)).toMatchObject({
      uptimeSeconds: 9,
      lastClockGapAt: new Date(10_000).toISOString(),
      lastClockGapMs: 8_000,
    });
  });
});

import { describe, expect, it } from "vitest";
import { remoteAccessLabel } from "./systemUtils";

describe("systemUtils", () => {
  it("describes the current remote access setup step", () => {
    expect(remoteAccessLabel(null)).toBe("Checking");
    expect(
      remoteAccessLabel({
        cloudflaredInstalled: false,
        tunnelRunning: false,
        publicHttpsUrl: null,
      }),
    ).toBe("Install cloudflared");
    expect(
      remoteAccessLabel({
        cloudflaredInstalled: true,
        tunnelRunning: false,
        publicHttpsUrl: null,
      }),
    ).toBe("Run enable script");
    expect(
      remoteAccessLabel({
        cloudflaredInstalled: true,
        tunnelRunning: true,
        publicHttpsUrl: "https://xyz.trycloudflare.com",
      }),
    ).toBe("https://xyz.trycloudflare.com");
  });
});

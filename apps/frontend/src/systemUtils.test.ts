import { describe, expect, it } from "vitest";
import { remoteAccessLabel } from "./systemUtils";

describe("systemUtils", () => {
  it("describes the current remote access setup step", () => {
    expect(remoteAccessLabel(null)).toBe("Checking");
    expect(
      remoteAccessLabel({
        tailscaleInstalled: false,
        tailnetConnected: null,
        serveEnabled: null,
        privateHttpsUrl: null,
      }),
    ).toBe("Install Tailscale");
    expect(
      remoteAccessLabel({
        tailscaleInstalled: true,
        tailnetConnected: false,
        serveEnabled: null,
        privateHttpsUrl: null,
      }),
    ).toBe("Sign in to Tailscale");
    expect(
      remoteAccessLabel({
        tailscaleInstalled: true,
        tailnetConnected: true,
        serveEnabled: false,
        privateHttpsUrl: null,
      }),
    ).toBe("Run enable script");
    expect(
      remoteAccessLabel({
        tailscaleInstalled: true,
        tailnetConnected: true,
        serveEnabled: true,
        privateHttpsUrl: "https://homevault.example.ts.net",
      }),
    ).toBe("https://homevault.example.ts.net");
  });
});

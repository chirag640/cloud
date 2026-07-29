import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config/env.js";

describe("loadConfig", () => {
  it("defaults development data to a repo-local directory", () => {
    const config = loadConfig(
      {
        NODE_ENV: "development",
      },
      "C:\\Projects\\HomeVault",
    );

    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(5050);
    expect(config.dataRoot).toBe(
      path.resolve("C:\\Projects\\HomeVault", ".homevault-dev-data"),
    );
    expect(
      config.databasePath.endsWith(
        path.join(".homevault-dev-data", "database", "homevault.db"),
      ),
    ).toBe(true);
  });

  it("rejects non-localhost production binding", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        HOST: "0.0.0.0",
        SESSION_SECRET: "this-secret-is-long-enough-for-production",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects non-5050 production ports", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "5051",
        SESSION_SECRET: "this-secret-is-long-enough-for-production",
      }),
    ).toThrow(ConfigError);
  });

  it("requires a strong production session secret", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        SESSION_SECRET: "short",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects targeting PersonalServer production path during tests", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "test",
        DATA_ROOT: "D:\\PersonalServer",
      }),
    ).toThrow(ConfigError);
  });
});

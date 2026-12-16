import { describe, expect, it } from "vitest";
import { getRedisConnectionOptions } from "./connectionOptions.js";

describe("getRedisConnectionOptions", () => {
  it("defaults to a local plaintext Redis without credentials", () => {
    expect(getRedisConnectionOptions({})).toEqual({ host: "localhost", port: 6379 });
  });

  it("keeps the existing host, port and password settings", () => {
    expect(getRedisConnectionOptions({ REDIS_HOST: "redis", REDIS_PORT: "6380", REDIS_PASSWORD: "secret" })).toEqual({
      host: "redis",
      port: 6380,
      password: "secret",
    });
  });

  it("adds an ACL username when REDIS_USERNAME is set", () => {
    expect(getRedisConnectionOptions({ REDIS_USERNAME: "rybbit", REDIS_PASSWORD: "secret" })).toMatchObject({
      username: "rybbit",
      password: "secret",
    });
  });

  it("turns on TLS with certificate verification when REDIS_TLS=true", () => {
    expect(getRedisConnectionOptions({ REDIS_TLS: "true" }).tls).toEqual({ rejectUnauthorized: true });
  });

  it("only treats the exact value true as on", () => {
    for (const value of ["false", "", "1", "TRUE"]) {
      expect(getRedisConnectionOptions({ REDIS_TLS: value }).tls).toBeUndefined();
    }
  });
});

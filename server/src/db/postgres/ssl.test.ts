import { describe, expect, it } from "vitest";
import { getPostgresSsl } from "./ssl.js";

describe("getPostgresSsl", () => {
  it("leaves TLS off by default, for the bundled Postgres container", () => {
    expect(getPostgresSsl({})).toBe(false);
  });

  it("turns on TLS with certificate verification when POSTGRES_SSL=true", () => {
    expect(getPostgresSsl({ POSTGRES_SSL: "true" })).toEqual({ rejectUnauthorized: true });
  });

  it("only treats the exact value true as on", () => {
    for (const value of ["false", "", "1", "TRUE", "require"]) {
      expect(getPostgresSsl({ POSTGRES_SSL: value })).toBe(false);
    }
  });
});

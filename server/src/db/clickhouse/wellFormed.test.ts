import { describe, expect, it } from "vitest";
import { toWellFormedRows } from "./wellFormed.js";

describe("toWellFormedRows", () => {
  it("replaces lone high and low surrogates with U+FFFD", () => {
    const [row] = toWellFormedRows([{ start: "\uDE00 title", end: "title \uD83D", middle: "a\uD83Db" }]);

    expect(row).toEqual({ start: "� title", end: "title �", middle: "a�b" });
  });

  it("keeps valid surrogate pairs and other values unchanged", () => {
    const input = { title: "Launch 🚀 day", n: 3, flag: true, missing: null, empty: undefined };

    expect(toWellFormedRows([input])).toEqual([input]);
  });

  it("cleans nested objects, arrays and keys", () => {
    const [row] = toWellFormedRows([
      { props: { "key\uD83D": "value\uDE00", list: ["ok", "x\uD83D"] }, url_parameters: { q: "\uD83D" } },
    ]);

    expect(row).toEqual({
      props: { "key�": "value�", list: ["ok", "x�"] },
      url_parameters: { q: "�" },
    });
  });

  it("produces JSON without lone surrogate escapes", () => {
    const json = JSON.stringify(toWellFormedRows([{ page_title: "Sale \uD83D" }]));

    expect(json).not.toMatch(/\\ud[89a-f]/i);
    expect(JSON.parse(json)).toEqual([{ page_title: "Sale �" }]);
  });
});

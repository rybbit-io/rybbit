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

  it("keeps a property named __proto__ as an own key", () => {
    const props = JSON.parse('{"__proto__":{"label":1},"ok":2}');

    const [row] = toWellFormedRows([{ props }]) as [{ props: object }];

    expect(Object.keys(row.props)).toEqual(["__proto__", "ok"]);
    expect(JSON.parse(JSON.stringify(row.props))).toEqual(props);
    expect(Object.getPrototypeOf(row.props)).toBe(Object.prototype);
  });

  it("produces JSON without lone surrogate escapes", () => {
    const json = JSON.stringify(toWellFormedRows([{ page_title: "Sale \uD83D" }]));

    expect(json).not.toMatch(/\\ud[89a-f]/i);
    expect(JSON.parse(json)).toEqual([{ page_title: "Sale �" }]);
  });
});

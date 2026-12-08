// A UTF-16 surrogate without its partner, e.g. a page title cut in the middle
// of an emoji. JSON.stringify writes it as a bare "\ud83d" escape, and
// ClickHouse rejects that ("missing second part of surrogate pair"), failing
// the row or, without input_format_allow_errors_num, the whole insert.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function toWellFormedString(value: string): string {
  return value.replace(LONE_SURROGATE, "�");
}

function toWellFormedValue(value: unknown): unknown {
  if (typeof value === "string") return toWellFormedString(value);
  if (Array.isArray(value)) return value.map(toWellFormedValue);
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    // fromEntries defines own properties, so a "__proto__" key is kept rather
    // than hitting the inherited setter.
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [toWellFormedString(key), toWellFormedValue(entry)])
    );
  }
  return value;
}

/**
 * Replaces lone surrogates with U+FFFD in every string and object key of the
 * rows, like String.prototype.toWellFormed, so one malformed value can't make
 * ClickHouse reject a JSONEachRow insert.
 */
export function toWellFormedRows<T>(rows: T[]): T[] {
  return rows.map(row => toWellFormedValue(row) as T);
}

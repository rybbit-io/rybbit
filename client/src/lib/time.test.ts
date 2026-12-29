import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { Time } from "../components/DateSelector/types";
import { getDashboardTimeForRange } from "./defaultTimeRange";
import {
  availableComparisonModes,
  canGoForward,
  comparisonToUrlParams,
  deriveTimeState,
  getAbsoluteBounds,
  getBucketForDateTimeRange,
  recalculateTimeForTimezone,
  resolveComparison,
  shiftTimeBackward,
  shiftTimeForward,
  timeToUrlParams,
  urlParamsToComparison,
  urlParamsToTime,
} from "./time";

const ZONE = "America/New_York";

const dt = (iso: string, zone = ZONE) => DateTime.fromISO(iso, { zone });

describe("deriveTimeState", () => {
  it("day: previous day, hour bucket", () => {
    expect(deriveTimeState({ mode: "day", day: "2024-03-15" }, ZONE)).toEqual({
      previousTime: { mode: "day", day: "2024-03-14" },
      bucket: "hour",
    });
  });

  it("day: steps across month boundaries", () => {
    expect(deriveTimeState({ mode: "day", day: "2024-03-01" }, ZONE).previousTime).toEqual({
      mode: "day",
      day: "2024-02-29",
    });
  });

  it("past-minutes: doubles the window backwards, minute bucket for short windows", () => {
    expect(deriveTimeState({ mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 }, ZONE)).toEqual({
      previousTime: { mode: "past-minutes", pastMinutesStart: 60, pastMinutesEnd: 30 },
      bucket: "minute",
    });
  });

  it("past-minutes: windows over 2h keep the hour bucket", () => {
    const { bucket } = deriveTimeState({ mode: "past-minutes", pastMinutesStart: 1440, pastMinutesEnd: 0 }, ZONE);
    expect(bucket).toBe("hour");
  });

  it("range: previous range is the same length, ending the day before the start", () => {
    const { previousTime, bucket } = deriveTimeState(
      { mode: "range", startDate: "2024-03-08", endDate: "2024-03-14" },
      ZONE
    );
    expect(previousTime).toEqual({ mode: "range", startDate: "2024-03-01", endDate: "2024-03-07" });
    expect(bucket).toBe("day");
  });

  it("range: bucket scales with the range length", () => {
    expect(deriveTimeState({ mode: "range", startDate: "2024-01-01", endDate: "2024-02-15" }, ZONE).bucket).toBe(
      "week"
    );
    expect(deriveTimeState({ mode: "range", startDate: "2023-01-01", endDate: "2024-01-01" }, ZONE).bucket).toBe(
      "month"
    );
  });

  it("range with times: shifts by the exact duration in the given zone", () => {
    const { previousTime, bucket } = deriveTimeState(
      {
        mode: "range",
        startDate: "2024-03-15",
        startTime: "09:00:00",
        endDate: "2024-03-15",
        endTime: "17:00:00",
      },
      ZONE
    );
    expect(previousTime).toEqual({
      mode: "range",
      startDate: "2024-03-15",
      startTime: "01:00:00",
      endDate: "2024-03-15",
      endTime: "09:00:00",
    });
    expect(bucket).toBe("five_minutes");
  });

  it("week/month/year: step one unit back with day/day/month buckets", () => {
    expect(deriveTimeState({ mode: "week", week: "2024-03-11" }, ZONE)).toEqual({
      previousTime: { mode: "week", week: "2024-03-04" },
      bucket: "day",
    });
    expect(deriveTimeState({ mode: "month", month: "2024-03-01" }, ZONE)).toEqual({
      previousTime: { mode: "month", month: "2024-02-01" },
      bucket: "day",
    });
    expect(deriveTimeState({ mode: "year", year: "2024-01-01" }, ZONE)).toEqual({
      previousTime: { mode: "year", year: "2023-01-01" },
      bucket: "month",
    });
  });

  it("all-time: previous is all-time, day bucket", () => {
    expect(deriveTimeState({ mode: "all-time" }, ZONE)).toEqual({
      previousTime: { mode: "all-time" },
      bucket: "day",
    });
  });
});

describe("getBucketForDateTimeRange", () => {
  it("maps duration to bucket at each threshold", () => {
    const start = dt("2024-03-15T00:00:00");
    expect(getBucketForDateTimeRange(start, start.plus({ hours: 2 }))).toBe("minute");
    expect(getBucketForDateTimeRange(start, start.plus({ hours: 24 }))).toBe("five_minutes");
    expect(getBucketForDateTimeRange(start, start.plus({ days: 14 }))).toBe("hour");
    expect(getBucketForDateTimeRange(start, start.plus({ days: 60 }))).toBe("day");
    expect(getBucketForDateTimeRange(start, start.plus({ days: 180 }))).toBe("week");
    expect(getBucketForDateTimeRange(start, start.plus({ days: 181 }))).toBe("month");
  });
});

describe("shiftTimeBackward / shiftTimeForward", () => {
  it("day: moves one day either direction (forward has no future clamp)", () => {
    expect(shiftTimeBackward({ mode: "day", day: "2024-03-15" }, ZONE)).toEqual({ mode: "day", day: "2024-03-14" });
    expect(shiftTimeForward({ mode: "day", day: "2024-03-15" }, ZONE, dt("2024-03-15T12:00:00"))).toEqual({
      mode: "day",
      day: "2024-03-16",
    });
  });

  it("range: shifts by the range length, both ends included", () => {
    expect(shiftTimeBackward({ mode: "range", startDate: "2024-03-08", endDate: "2024-03-14" }, ZONE)).toEqual({
      mode: "range",
      startDate: "2024-03-01",
      endDate: "2024-03-07",
    });
    expect(
      shiftTimeForward(
        { mode: "range", startDate: "2024-03-01", endDate: "2024-03-07" },
        ZONE,
        dt("2024-03-20T00:00:00")
      )
    ).toEqual({ mode: "range", startDate: "2024-03-08", endDate: "2024-03-14" });
  });

  it("range: two days step to the two days next to them", () => {
    const range: Time = { mode: "range", startDate: "2024-03-13", endDate: "2024-03-14" };
    const back = shiftTimeBackward(range, ZONE);
    expect(back).toEqual({ mode: "range", startDate: "2024-03-11", endDate: "2024-03-12" });
    expect(shiftTimeForward(back!, ZONE, dt("2024-03-20T00:00:00"))).toEqual(range);
  });

  it("range: forward is blocked when the whole range would be in the future", () => {
    expect(
      shiftTimeForward(
        { mode: "range", startDate: "2024-03-10", endDate: "2024-03-16" },
        ZONE,
        dt("2024-03-14T00:00:00")
      )
    ).toBeNull();
  });

  it("single-day range: steps one day, blocked at the future edge", () => {
    const now = dt("2024-03-15T12:00:00");
    expect(shiftTimeForward({ mode: "range", startDate: "2024-03-14", endDate: "2024-03-14" }, ZONE, now)).toEqual({
      mode: "range",
      startDate: "2024-03-15",
      endDate: "2024-03-15",
    });
    expect(shiftTimeForward({ mode: "range", startDate: "2024-03-15", endDate: "2024-03-15" }, ZONE, now)).toBeNull();
  });

  it("range with times: forward clamps the end at now", () => {
    const now = dt("2024-03-15T20:00:00");
    const shifted = shiftTimeForward(
      {
        mode: "range",
        startDate: "2024-03-15",
        startTime: "08:00:00",
        endDate: "2024-03-15",
        endTime: "16:00:00",
      },
      ZONE,
      now
    );
    expect(shifted).toEqual({
      mode: "range",
      startDate: "2024-03-15",
      startTime: "16:00:00",
      endDate: "2024-03-15",
      endTime: "20:00:00",
    });
  });

  it("range with times: forward is blocked when the next window starts in the future", () => {
    expect(
      shiftTimeForward(
        {
          mode: "range",
          startDate: "2024-03-15",
          startTime: "08:00:00",
          endDate: "2024-03-15",
          endTime: "16:00:00",
        },
        ZONE,
        dt("2024-03-15T12:00:00")
      )
    ).toBeNull();
  });

  it("all-time does not navigate", () => {
    expect(shiftTimeBackward({ mode: "all-time" }, ZONE)).toBeNull();
    expect(shiftTimeForward({ mode: "all-time" }, ZONE)).toBeNull();
  });

  it("past-minutes: steps by the window length, staying relative to now", () => {
    const live: Time = { mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 };
    const oneBack = shiftTimeBackward(live, ZONE);
    expect(oneBack).toEqual({ mode: "past-minutes", pastMinutesStart: 60, pastMinutesEnd: 30 });
    expect(shiftTimeBackward(oneBack!, ZONE)).toEqual({
      mode: "past-minutes",
      pastMinutesStart: 90,
      pastMinutesEnd: 60,
    });
    expect(shiftTimeForward(oneBack!, ZONE)).toEqual(live);
  });

  it("past-minutes: forward stops at the live window instead of the future", () => {
    expect(shiftTimeForward({ mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 }, ZONE)).toBeNull();
  });

  it("past-minutes: forward clamps a partial step onto the live window", () => {
    // A 6h window whose newer edge sits 2h out: the step lands on 0, not -4h.
    expect(shiftTimeForward({ mode: "past-minutes", pastMinutesStart: 480, pastMinutesEnd: 120 }, ZONE)).toEqual({
      mode: "past-minutes",
      pastMinutesStart: 360,
      pastMinutesEnd: 0,
    });
  });
});

describe("canGoForward", () => {
  const now = dt("2024-03-15T12:00:00");

  it("day: false for today and the future, true for the past", () => {
    expect(canGoForward({ mode: "day", day: "2024-03-15" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "day", day: "2024-03-14" }, ZONE, now)).toBe(true);
  });

  it("range: gated by the end date", () => {
    expect(canGoForward({ mode: "range", startDate: "2024-03-01", endDate: "2024-03-15" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "range", startDate: "2024-03-01", endDate: "2024-03-14" }, ZONE, now)).toBe(true);
  });

  it("range with times: gated by the end datetime against now in the zone", () => {
    const range = {
      mode: "range",
      startDate: "2024-03-15",
      startTime: "00:00:00",
      endDate: "2024-03-15",
      endTime: "11:00:00",
    } satisfies Time;
    expect(canGoForward(range, ZONE, now)).toBe(true);
    expect(canGoForward({ ...range, endTime: "13:00:00" }, ZONE, now)).toBe(false);
  });

  it("week/month/year: true for a past period, false for a future one", () => {
    expect(canGoForward({ mode: "week", week: "2024-03-04" }, ZONE, now)).toBe(true);
    expect(canGoForward({ mode: "week", week: "2024-03-18" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "month", month: "2024-02-01" }, ZONE, now)).toBe(true);
    expect(canGoForward({ mode: "month", month: "2024-04-01" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "year", year: "2023-01-01" }, ZONE, now)).toBe(true);
    expect(canGoForward({ mode: "year", year: "2025-01-01" }, ZONE, now)).toBe(false);
  });

  it("week/month/year: false for the period that contains today", () => {
    expect(canGoForward({ mode: "week", week: "2024-03-11" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "month", month: "2024-03-01" }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "year", year: "2024-01-01" }, ZONE, now)).toBe(false);
  });

  it("week/month/year: true once the next period has started in the zone", () => {
    // Monday 1 April 00:30 in Tokyo is still Sunday 31 March in UTC.
    const monday = dt("2024-04-01T00:30:00", "Asia/Tokyo");
    expect(canGoForward({ mode: "week", week: "2024-03-25" }, "Asia/Tokyo", monday)).toBe(true);
    expect(canGoForward({ mode: "month", month: "2024-03-01" }, "Asia/Tokyo", monday)).toBe(true);
    expect(canGoForward({ mode: "week", week: "2024-03-25" }, "UTC", monday)).toBe(false);
    expect(canGoForward({ mode: "month", month: "2024-03-01" }, "UTC", monday)).toBe(false);
  });

  it("all-time: never", () => {
    expect(canGoForward({ mode: "all-time" }, ZONE, now)).toBe(false);
  });

  it("past-minutes: gated by the newer edge of the window", () => {
    expect(canGoForward({ mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 }, ZONE, now)).toBe(false);
    expect(canGoForward({ mode: "past-minutes", pastMinutesStart: 60, pastMinutesEnd: 30 }, ZONE, now)).toBe(true);
  });
});

describe("recalculateTimeForTimezone", () => {
  it("re-anchors date presets via the canonical preset table", () => {
    const time: Time = { mode: "day", day: "2024-03-15", wellKnown: "today" };
    expect(recalculateTimeForTimezone(time, "Asia/Tokyo")).toEqual(getDashboardTimeForRange("today", "Asia/Tokyo"));
  });

  it("returns null for past-minutes presets and non-preset times", () => {
    expect(
      recalculateTimeForTimezone(
        { mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0, wellKnown: "last-30-minutes" },
        "Asia/Tokyo"
      )
    ).toBeNull();
    expect(recalculateTimeForTimezone({ mode: "day", day: "2024-03-15" }, "Asia/Tokyo")).toBeNull();
  });
});

describe("URL serialization", () => {
  it("a preset serializes as wellKnown alone", () => {
    const params = timeToUrlParams({ mode: "day", day: "2024-03-15", wellKnown: "today" });
    expect(params.wellKnown).toBe("today");
    expect(params.day).toBeNull();
    expect(params.timeMode).toBe("day");
  });

  it("explicit times round-trip through the URL for every mode", () => {
    const times: Time[] = [
      { mode: "day", day: "2024-03-15" },
      { mode: "range", startDate: "2024-03-01", endDate: "2024-03-14" },
      {
        mode: "range",
        startDate: "2024-03-01",
        endDate: "2024-03-14",
        startTime: "08:00:00",
        endTime: "17:00:00",
      },
      { mode: "week", week: "2024-03-11" },
      { mode: "month", month: "2024-03-01" },
      { mode: "year", year: "2024-01-01" },
      { mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 },
      { mode: "all-time" },
    ];

    for (const time of times) {
      expect(urlParamsToTime(timeToUrlParams(time), ZONE)).toEqual(time);
    }
  });

  it("a wellKnown param deserializes through the preset table", () => {
    expect(urlParamsToTime({ wellKnown: "last-7-days" }, ZONE)).toEqual(getDashboardTimeForRange("last-7-days", ZONE));
  });

  it("incomplete params fall through to null", () => {
    expect(urlParamsToTime({}, ZONE)).toBeNull();
    expect(urlParamsToTime({ timeMode: "range", startDate: "2024-03-01" }, ZONE)).toBeNull();
    expect(urlParamsToTime({ timeMode: "day" }, ZONE)).toBeNull();
  });

  it("mode switches clear the other modes' fields", () => {
    const params = timeToUrlParams({ mode: "week", week: "2024-03-11" });
    expect(params.week).toBe("2024-03-11");
    expect(params.day).toBeNull();
    expect(params.startDate).toBeNull();
    expect(params.past_minutes_start).toBeNull();
  });
});

describe("getAbsoluteBounds", () => {
  const iso = (bounds: { start: DateTime; end: DateTime } | null) =>
    bounds && [bounds.start.toISO({ suppressMilliseconds: true }), bounds.end.toISO({ suppressMilliseconds: true })];

  it("day spans midnight to midnight in the given zone", () => {
    expect(iso(getAbsoluteBounds({ mode: "day", day: "2024-03-15" }, ZONE))).toEqual([
      "2024-03-15T00:00:00-04:00",
      "2024-03-16T00:00:00-04:00",
    ]);
  });

  it("a date-only range ends at the midnight after its last day", () => {
    expect(iso(getAbsoluteBounds({ mode: "range", startDate: "2024-03-08", endDate: "2024-03-14" }, ZONE))).toEqual([
      "2024-03-08T00:00:00-05:00",
      "2024-03-15T00:00:00-04:00",
    ]);
  });

  it("a range with times keeps the exact instants it was given", () => {
    const bounds = getAbsoluteBounds(
      { mode: "range", startDate: "2024-03-08", startTime: "09:30:00", endDate: "2024-03-08", endTime: "17:00:00" },
      ZONE
    );
    expect(iso(bounds)).toEqual(["2024-03-08T09:30:00-05:00", "2024-03-08T17:00:00-05:00"]);
  });

  it("week, month and year span exactly one of their unit", () => {
    expect(iso(getAbsoluteBounds({ mode: "week", week: "2024-03-11" }, ZONE))![1]).toBe("2024-03-18T00:00:00-04:00");
    expect(iso(getAbsoluteBounds({ mode: "month", month: "2024-02-01" }, ZONE))![1]).toBe("2024-03-01T00:00:00-05:00");
    expect(iso(getAbsoluteBounds({ mode: "year", year: "2024-01-01" }, ZONE))![1]).toBe("2025-01-01T00:00:00-05:00");
  });

  it("month arithmetic handles a leap February", () => {
    const bounds = getAbsoluteBounds({ mode: "month", month: "2024-02-01" }, ZONE)!;
    expect(bounds.end.diff(bounds.start, "days").days).toBe(29);
  });

  it("past-minutes resolves against now", () => {
    const bounds = getAbsoluteBounds({ mode: "past-minutes", pastMinutesStart: 60, pastMinutesEnd: 0 }, ZONE)!;
    expect(Math.round(bounds.end.diff(bounds.start, "minutes").minutes)).toBe(60);
  });

  it("all-time has no bounds to resolve", () => {
    expect(getAbsoluteBounds({ mode: "all-time" }, ZONE)).toBeNull();
  });

  it("the same day in two zones is two different instants", () => {
    const ny = getAbsoluteBounds({ mode: "day", day: "2024-03-15" }, "America/New_York")!;
    const tokyo = getAbsoluteBounds({ mode: "day", day: "2024-03-15" }, "Asia/Tokyo")!;
    expect(ny.start.toMillis()).not.toBe(tokyo.start.toMillis());
  });
});

describe("resolveComparison", () => {
  const LAST_30: Time = { mode: "range", startDate: "2026-07-31", endDate: "2026-08-29" };

  it("previous: the period immediately before, matching deriveTimeState", () => {
    expect(resolveComparison(LAST_30, { mode: "previous" }, ZONE)).toEqual(deriveTimeState(LAST_30, ZONE).previousTime);
  });

  it("none: no window at all", () => {
    expect(resolveComparison(LAST_30, { mode: "none" }, ZONE)).toBeNull();
  });

  it("custom: the named window, untouched by the selected period", () => {
    const customTime: Time = { mode: "range", startDate: "2026-03-02", endDate: "2026-03-31" };

    expect(resolveComparison(LAST_30, { mode: "custom", customTime }, ZONE)).toEqual(customTime);
    expect(resolveComparison({ mode: "day", day: "2026-08-29" }, { mode: "custom", customTime }, ZONE)).toEqual(
      customTime
    );
  });

  it("custom: falls back to the previous period when no window has been named yet", () => {
    expect(resolveComparison(LAST_30, { mode: "custom" }, ZONE)).toEqual(deriveTimeState(LAST_30, ZONE).previousTime);
  });

  it("weekday: steps back whole weeks so the days of the week line up", () => {
    // 30 days rounds to 4 weeks back — Jul 31 (a Friday) is read against Jul 3,
    // also a Friday.
    const previous = resolveComparison(LAST_30, { mode: "weekday" }, ZONE);

    expect(previous).toEqual({
      mode: "range",
      startDate: "2026-07-03",
      startTime: "00:00:00",
      endDate: "2026-08-02",
      endTime: "00:00:00",
    });
    expect(dt("2026-07-03").weekday).toBe(dt("2026-07-31").weekday);
  });

  it("weekday: a single day is read against the same weekday a week earlier", () => {
    expect(resolveComparison({ mode: "day", day: "2026-08-29" }, { mode: "weekday" }, ZONE)).toEqual({
      mode: "day",
      day: "2026-08-22",
    });
  });

  it("year: the same dates a year earlier, keeping calendar modes calendar-shaped", () => {
    expect(resolveComparison({ mode: "month", month: "2026-08-01" }, { mode: "year" }, ZONE)).toEqual({
      mode: "month",
      month: "2025-08-01",
    });
    expect(resolveComparison(LAST_30, { mode: "year" }, ZONE)).toEqual({
      mode: "range",
      startDate: "2025-07-31",
      startTime: "00:00:00",
      endDate: "2025-08-30",
      endTime: "00:00:00",
    });
  });

  it("falls back to the previous period where a mode cannot be expressed", () => {
    const realtime: Time = { mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 };
    const previous = deriveTimeState(realtime, ZONE).previousTime;

    expect(resolveComparison(realtime, { mode: "year" }, ZONE)).toEqual(previous);
    expect(resolveComparison(realtime, { mode: "weekday" }, ZONE)).toEqual(previous);
    // Weekday alignment across whole months is meaningless.
    expect(resolveComparison({ mode: "month", month: "2026-08-01" }, { mode: "weekday" }, ZONE)).toEqual({
      mode: "month",
      month: "2026-07-01",
    });
  });

  it("all-time keeps its historical self-comparison for the default mode", () => {
    expect(resolveComparison({ mode: "all-time" }, { mode: "previous" }, ZONE)).toEqual({ mode: "all-time" });
    expect(resolveComparison({ mode: "all-time" }, { mode: "none" }, ZONE)).toBeNull();
  });
});

describe("availableComparisonModes", () => {
  it("offers only what a realtime window can answer", () => {
    expect(availableComparisonModes({ mode: "past-minutes", pastMinutesStart: 30, pastMinutesEnd: 0 })).toEqual([
      "previous",
      "none",
    ]);
  });

  it("drops weekday alignment for whole months and years", () => {
    expect(availableComparisonModes({ mode: "month", month: "2026-08-01" })).not.toContain("weekday");
    expect(availableComparisonModes({ mode: "range", startDate: "2026-07-31", endDate: "2026-08-29" })).toContain(
      "weekday"
    );
  });
});

describe("comparison URL serialization", () => {
  it("writes nothing for the default, so existing links are untouched", () => {
    expect(comparisonToUrlParams({ mode: "previous" })).toEqual({
      compare: null,
      compareStart: null,
      compareEnd: null,
    });
  });

  it("round-trips a named mode", () => {
    expect(urlParamsToComparison(comparisonToUrlParams({ mode: "year" }))).toEqual({ mode: "year" });
  });

  it("round-trips a custom window", () => {
    const comparison = {
      mode: "custom" as const,
      customTime: { mode: "range" as const, startDate: "2026-03-02", endDate: "2026-03-31" },
    };

    expect(urlParamsToComparison(comparisonToUrlParams(comparison))).toEqual(comparison);
  });

  it("ignores a custom mode with no window and an unknown mode", () => {
    expect(urlParamsToComparison({ compare: "custom" })).toBeNull();
    expect(urlParamsToComparison({ compare: "sideways" })).toBeNull();
    expect(urlParamsToComparison({})).toBeNull();
  });
});

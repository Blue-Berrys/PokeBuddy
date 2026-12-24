import assert from "node:assert/strict";
import { test } from "node:test";
import { nextTime, parseLocal, type Repeat } from "../src/schedule-time.ts";

const at = (text: string) => parseLocal(text).getTime();
const next = (first: string, repeat: Repeat, after: string) => nextTime(first, repeat, at(after));

test("a time that has passed comes back only when it repeats", () => {
  assert.equal(next("2026-12-25T09:00", "once", "2026-12-24T09:00"), at("2026-12-25T09:00"));
  assert.equal(next("2026-12-25T09:00", "once", "2026-12-25T09:00"), undefined);
  assert.equal(next("2026-12-25T09:00", "daily", "2026-12-25T09:00"), at("2026-12-26T09:00"));
});

test("nothing comes before the first time", () => {
  for (const repeat of ["daily", "weekly", "monthly", "weekdays"] as const) {
    assert.equal(next("2027-02-05T08:00", repeat, "2026-12-24T12:00"), at("2027-02-05T08:00"), repeat);
  }
});

test("weekdays skip the weekend, also when the first day is on one", () => {
  assert.equal(next("2026-12-25T08:00", "weekdays", "2026-12-25T08:00"), at("2026-12-28T08:00"));
  assert.equal(next("2026-12-26T08:00", "weekdays", "2026-12-24T08:00"), at("2026-12-28T08:00"));
});

test("weekly keeps its day after a long pause", () => {
  assert.equal(next("2026-12-25T18:30", "weekly", "2027-01-20T00:00"), at("2027-01-22T18:30"));
});

test("monthly on the 31st uses the last day of a short month and then the 31st again", () => {
  assert.equal(next("2027-01-31T10:00", "monthly", "2027-01-31T10:00"), at("2027-02-28T10:00"));
  assert.equal(next("2027-01-31T10:00", "monthly", "2027-02-28T10:00"), at("2027-03-31T10:00"));
  assert.equal(next("2026-12-31T10:00", "monthly", "2026-12-31T10:00"), at("2027-01-31T10:00"));
});

test("days and times that do not exist are refused", () => {
  for (const text of ["2027-02-30T10:00", "2027-13-01T10:00", "2027-01-01T24:00", "tomorrow"]) assert.throws(() => parseLocal(text), text);
});

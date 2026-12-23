import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import type { ToolCall } from "@pokebuddy/tools";
import type { ScheduleShape, ScheduleView } from "../src/page.ts";
import { parseLocal } from "../src/schedule-time.ts";
import { type Notice, Schedules } from "../src/schedules.ts";
import { Store } from "../src/store.ts";

const at = (text: string) => parseLocal(text).getTime();
const reminder: ScheduleShape = { kind: "reminder", title: "交房租", first: "2026-12-25T18:00", repeat: "once" };
const report: ScheduleShape = { kind: "report", title: "早报", task: "Tell the news", first: "2026-12-25T08:00", repeat: "daily" };

function setup(t: TestContext) {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  const state = { now: at("2026-12-24T12:00"), wake: null as number | null, notices: [] as Notice[], reports: [] as string[], asked: "", items: [] as ScheduleView[], working: 0, fails: false };
  const schedules = new Schedules(
    {
      store,
      declarations: [],
      ask: async (_call, question) => {
        state.asked = question;
        return { ok: true };
      },
      post: (event) => {
        if (event.type === "schedules") state.items = event.items;
      },
      wake: (time) => {
        state.wake = time;
      },
      notify: (notice) => state.notices.push(notice),
      report: async (title) => {
        assert.equal(state.working, 1);
        state.reports.push(title);
        if (state.fails) throw new Error("no network");
        return "All is well";
      },
      setWorking: (on) => {
        state.working += on ? 1 : -1;
      },
    },
    () => state.now,
  );
  const call = (tool: string, input: unknown): ToolCall => ({ id: "x", tool, input });
  const create = async (shape: ScheduleShape) => {
    assert.deepEqual(await schedules.prepare(call("schedule.create", shape)), { ok: true });
    const { shows } = await schedules.run(call("schedule.create", shape));
    return shows?.id as string;
  };
  const goTo = (time: string) => {
    state.now = at(time);
    return schedules.due();
  };
  return { schedules, state, create, goTo, call };
}

test("a reminder comes once, can come later again, and is then over", async (t) => {
  const { schedules, state, create, goTo } = setup(t);
  const id = await create(reminder);
  assert.match(state.asked, /交房租\n一次，/);
  assert.equal(state.wake, at("2026-12-25T18:00"));
  await goTo("2026-12-25T17:59");
  assert.equal(state.notices.length, 0);
  await goTo("2026-12-25T18:00");
  await goTo("2026-12-25T18:00");
  assert.deepEqual(state.notices, [{ id, title: "交房租", text: "", reminder: true }]);
  assert.deepEqual([state.wake, state.items], [null, []]);
  schedules.snooze(id);
  assert.equal(state.wake, at("2026-12-25T18:10"));
  await goTo("2026-12-25T18:10");
  assert.deepEqual([state.notices.length, state.wake], [2, null]);
});

test("after the phone was off, a reminder says when it was due, and comes once", async (t) => {
  const { state, create, goTo } = setup(t);
  await create({ ...reminder, repeat: "daily" });
  await goTo("2026-12-28T09:00");
  assert.equal(state.notices.length, 1);
  assert.match(state.notices[0]?.text ?? "", /^原定 /);
  assert.equal(state.wake, at("2026-12-28T18:00"));
});

test("a report tells the answer or the failure; an old one that comes back is skipped", async (t) => {
  const { state, create, goTo } = setup(t);
  const id = await create(report);
  assert.match(state.asked, /Tell the news/);
  await goTo("2026-12-25T08:01");
  state.fails = true;
  await goTo("2026-12-26T08:00");
  assert.deepEqual(state.notices.map(({ text }) => text), ["All is well", "没有完成：no network"]);
  assert.equal(state.notices.every((notice) => notice.id === id && !notice.reminder), true);
  await goTo("2026-12-27T20:00");
  assert.deepEqual([state.reports.length, state.wake, state.working], [2, at("2026-12-28T08:00"), 0]);
});

test("a pause skips what falls into it, and a removed one never comes", async (t) => {
  const { schedules, state, create, goTo, call } = setup(t);
  const id = await create(report);
  schedules.command({ name: "schedule.on", id, on: false });
  assert.deepEqual([state.wake, state.items[0]?.next], [null, null]);
  await goTo("2026-12-26T09:00");
  schedules.command({ name: "schedule.on", id, on: true });
  await goTo("2026-12-26T09:00");
  assert.deepEqual([state.reports, state.wake], [[], at("2026-12-27T08:00")]);
  assert.equal((await schedules.run(call("schedule.remove", { id }))).ok, true);
  assert.deepEqual([state.wake, state.items], [null, []]);
  // Its notification may still be there.
  schedules.snooze(id);
});

test("what cannot work is refused before the owner is asked", async (t) => {
  const { schedules, state, call } = setup(t);
  for (const [shape, reason] of [
    [{ ...reminder, first: "2026-12-24T11:59" }, /has passed/],
    [{ ...reminder, first: "2027-02-30T10:00" }, /no time/],
    [{ ...report, task: " " }, /needs a task/],
    [{ ...reminder, title: " " }, /title is empty/],
  ] as const) {
    const prepared = await schedules.prepare(call("schedule.create", shape));
    assert(!prepared.ok);
    assert.match(prepared.reason, reason);
  }
  assert.equal((await schedules.prepare(call("schedule.remove", { id: "none" }))).ok, false);
  assert.equal(state.asked, "");
});

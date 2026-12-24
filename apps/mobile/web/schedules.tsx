import type { ScheduleView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { BackgroundLink } from "./background.tsx";
import { send } from "./runtime.ts";
import { DeleteSheet, Header } from "./ui.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
const REPEATS: Record<ScheduleView["repeat"], string> = { once: "一次", daily: "每天", weekdays: "周一到周五", weekly: "每周", monthly: "每月" };

function Schedule({ schedule }: { schedule: ScheduleView }) {
  const [deleting, setDeleting] = useState(false);
  const { id, kind, title, task, repeat, on, next } = schedule;
  return (
    <div className="watch">
      <b>{title}</b>
      <p>
        {kind === "report" ? "汇报" : "提醒"} · {REPEATS[repeat]} · {next === null ? "已暂停" : `下次 ${time.format(next)}`}
      </p>
      {task !== undefined && <p>{task}</p>}
      <div className="actions">
        <button type="button" onClick={() => send({ name: "schedule.on", id, on: !on })}>
          {on ? "暂停" : "继续"}
        </button>
        <button type="button" onClick={() => setDeleting(true)}>
          删除
        </button>
      </div>
      {deleting && (
        <DeleteSheet
          title={`删除“${title}”？`}
          text="到时不再提醒或汇报。"
          action="删除"
          onClose={() => setDeleting(false)}
          onDelete={() => send({ name: "schedule.delete", id })}
        />
      )}
    </div>
  );
}

export function SchedulesPage({ items }: { items: ScheduleView[] }) {
  useEffect(() => send({ name: "schedules" }), []);
  return (
    <>
      <Header title="定时" />
      <main>
        <p className="lead">到时间提醒你，或者让主管查好了告诉你。汇报会使用你的模型服务，只查看，不会改动手机。</p>
        {items.length === 0 ? (
          <p className="note">还没有定时。在聊天里说，例如“周五下午 6 点提醒我交房租”，或“每天早上 8 点告诉我今天的安排和新闻”。</p>
        ) : (
          <div className="group">
            {items.map((schedule) => (
              <Schedule key={schedule.id} schedule={schedule} />
            ))}
          </div>
        )}
        <h2>没有准时收到时</h2>
        <div className="group">
          <BackgroundLink />
        </div>
        <p className="note">还要在系统设置里允许 PokeBuddy 发送通知。强行停止 App 后，要再打开一次才会恢复。</p>
      </main>
    </>
  );
}

import type { EntryValues, EntryView, TrackerField, TrackerView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { type State, send } from "./runtime.ts";
import { DeleteSheet, Header } from "./ui.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const day = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" });

/** For <input type="datetime-local">, which has no time zone. */
function inputTime(at: number): string {
  return new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function summary(fields: TrackerField[], values: EntryValues, named = true): string {
  return fields
    .filter(({ name }) => Object.hasOwn(values, name))
    .map(({ name, type, unit }) => {
      const value = values[name];
      const label = named ? `${name} ` : "";
      if (type === "check") return `${label}${value ? "✓" : "✗"}`;
      return `${label}${value}${unit === undefined ? "" : ` ${unit}`}`;
    })
    .join(" · ");
}

export function Trackers({ items, hasModel }: { items: TrackerView[]; hasModel: boolean }) {
  const [wish, setWish] = useState("");
  useEffect(() => send({ name: "trackers" }), []);
  return (
    <>
      <Header title="组件" />
      <main>
        {items.length > 0 && (
          <div className="group">
            {items.map(({ id, name, fields, latest }) => (
              <a key={id} className="line tracker" href={`#tracker/${id}`}>
                <span>
                  {name}
                  <small>{latest === null ? "还没有记录" : time.format(latest.at)}</small>
                </span>
                {latest !== null && <strong>{summary(fields.filter((field) => Object.hasOwn(latest.values, field.name)).slice(0, 1), latest.values, false)}</strong>}
              </a>
            ))}
          </div>
        )}
        <h2>新组件</h2>
        <section className="group form">
          <p>说说你想记录什么，主管会做好，让你确认后再添加。</p>
          <textarea aria-label="想记录什么" placeholder="例如：每天的体重" rows={2} maxLength={500} value={wish} onChange={(event) => setWish(event.target.value)} />
          <button
            type="button"
            className="primary"
            disabled={wish.trim() === "" || !hasModel}
            onClick={() => {
              send({ name: "send", conversationId: null, text: `帮我新建一个组件，用来记录：${wish.trim()}` });
              location.hash = "";
            }}
          >
            让主管来做
          </button>
          {!hasModel && (
            <p>
              先<a href="#settings">设置模型服务</a>。
            </p>
          )}
        </section>
      </main>
    </>
  );
}

function EntryForm({ tracker, entry, done }: { tracker: TrackerView; entry?: EntryView; done?: () => void }) {
  const start = () => Object.fromEntries(Object.entries(entry?.values ?? {}).map(([name, value]) => [name, String(value)]));
  const [draft, setDraft] = useState<Record<string, string>>(start);
  // Empty means now, so that a page left open does not record an old time.
  const [at, setAt] = useState(entry === undefined ? "" : inputTime(entry.at));
  const set = (name: string, value: string) => setDraft({ ...draft, [name]: value });

  const values: EntryValues = {};
  for (const { name, type } of tracker.fields) {
    const text = (draft[name] ?? "").trim();
    if (text === "") continue;
    values[name] = type === "number" ? Number(text) : type === "check" ? text === "true" : text;
  }
  const save = () => {
    // Seconds are not shown, so an unchanged time keeps them.
    const millis = at === "" ? Date.now() : entry !== undefined && at === inputTime(entry.at) ? entry.at : new Date(at).getTime();
    send({ name: "entry.save", trackerId: tracker.id, id: entry?.id ?? null, at: millis, values });
    if (entry === undefined) {
      setDraft({});
      setAt("");
    }
    done?.();
  };
  return (
    <section className={entry === undefined ? "group form" : "form"}>
      {tracker.fields.map(({ name, type, unit }) => (
        <label key={name}>
          {name}
          {unit !== undefined && `（${unit}）`}
          {type === "check" ? (
            <select value={draft[name] ?? ""} onChange={(event) => set(name, event.target.value)}>
              <option value="">不填</option>
              <option value="true">是</option>
              <option value="false">否</option>
            </select>
          ) : (
            <input
              type={type}
              step="any"
              inputMode={type === "number" ? "decimal" : undefined}
              maxLength={500}
              value={draft[name] ?? ""}
              onChange={(event) => set(name, event.target.value)}
            />
          )}
        </label>
      ))}
      <label>
        时间{entry === undefined && "（不填就是现在）"}
        <input type="datetime-local" value={at} onChange={(event) => setAt(event.target.value)} />
      </label>
      <button type="button" className="primary" disabled={Object.keys(values).length === 0 || (entry !== undefined && at === "")} onClick={save}>
        {entry === undefined ? "记一笔" : "保存"}
      </button>
      {done !== undefined && (
        <button type="button" className="quiet" onClick={done}>
          取消
        </button>
      )}
    </section>
  );
}

const WIDTH = 320;
const HEIGHT = 120;
const EDGE = 6;

/** The numbers of one field over time. */
function Chart({ field, entries }: { field: TrackerField; entries: EntryView[] }) {
  const points = entries.flatMap(({ at, values }) => {
    const value = values[field.name];
    return typeof value === "number" ? [{ at, value }] : [];
  });
  const [newest, oldest] = [points[0], points.at(-1)];
  if (newest === undefined || oldest === undefined || newest.at === oldest.at) return null;
  const numbers = points.map(({ value }) => value);
  const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
  const x = (at: number) => EDGE + ((at - oldest.at) / (newest.at - oldest.at)) * (WIDTH - 2 * EDGE);
  const y = (value: number) => (high === low ? HEIGHT / 2 : HEIGHT - EDGE - ((value - low) / (high - low)) * (HEIGHT - 2 * EDGE));
  const label = `${field.name}：最低 ${low}，最高 ${high}${field.unit === undefined ? "" : ` ${field.unit}`}`;
  return (
    <figure className="group">
      <figcaption>{label}</figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
        <polygon points={`${EDGE},${HEIGHT} ${points.map(({ at, value }) => `${x(at)},${y(value)}`).reverse().join(" ")} ${WIDTH - EDGE},${HEIGHT}`} />
        <polyline points={points.map(({ at, value }) => `${x(at)},${y(value)}`).join(" ")} />
        {points.length <= 60 && points.map(({ at, value }, index) => <circle key={index} cx={x(at)} cy={y(value)} r="3" />)}
      </svg>
      <small>
        <span>{day.format(oldest.at)}</span>
        <span>{day.format(newest.at)}</span>
      </small>
    </figure>
  );
}

function Entry({ tracker, entry }: { tracker: TrackerView; entry: EntryView }) {
  const [mode, setMode] = useState<"show" | "edit" | "delete">("show");
  if (mode === "edit") return <EntryForm tracker={tracker} entry={entry} done={() => setMode("show")} />;
  return (
    <div className="entry">
      <p>{summary(tracker.fields, entry.values)}</p>
      <small>{time.format(entry.at)}</small>
      <div className="actions">
        <button type="button" onClick={() => setMode("edit")}>
          修改
        </button>
        <button type="button" onClick={() => setMode("delete")}>
          删除
        </button>
      </div>
      {mode === "delete" && (
        <DeleteSheet
          title="删除这条记录？"
          text={summary(tracker.fields, entry.values)}
          action="删除记录"
          onClose={() => setMode("show")}
          onDelete={() => send({ name: "entry.delete", id: entry.id })}
        />
      )}
    </div>
  );
}

export function Tracker({ id, items, loaded }: { id: string; items: TrackerView[]; loaded: State["entries"] }) {
  const [deleting, setDeleting] = useState(false);
  useEffect(() => send({ name: "tracker.open", id }), [id]);
  const tracker = items.find((item) => item.id === id);
  const entries = loaded?.trackerId === id ? loaded.entries : [];
  return (
    <>
      <Header title={tracker?.name ?? "组件"} />
      {tracker === undefined ? (
        <p className="empty">这个组件不存在了。</p>
      ) : (
        <main>
          <EntryForm tracker={tracker} />
          {tracker.view === "line" &&
            tracker.fields.filter(({ type }) => type === "number").map((field) => <Chart key={field.name} field={field} entries={entries} />)}
          {entries.length > 0 && (
            <>
              <h2>记录</h2>
              <div className="group">
                {entries.map((entry) => (
                  <Entry key={entry.id} tracker={tracker} entry={entry} />
                ))}
              </div>
            </>
          )}
          {loaded?.trackerId === id && loaded.more && <p className="empty">只显示最近 {entries.length} 条。</p>}
          <h2>组件设置</h2>
          <section className="group form">
            <button type="button" className="quiet" onClick={() => send({ name: "tracker.pin", id })}>
              放到桌面
            </button>
            <p>桌面上的任何人都能看到最新记录。没有弹出确认时，请长按桌面，在小组件列表里添加。</p>
            <label className="switch">
              允许主管读取记录
              <input
                type="checkbox"
                checked={tracker.readable}
                onChange={(event) => send({ name: "tracker.readable", id, on: event.target.checked })}
              />
            </label>
            <p>主管读取时，记录会发给你设置的模型服务。</p>
            <button type="button" className="quiet danger" onClick={() => setDeleting(true)}>
              删除组件
            </button>
            {deleting && (
              <DeleteSheet
                title={`删除“${tracker.name}”？`}
                text="组件和它的全部记录都无法恢复。"
                action="删除组件和全部记录"
                onClose={() => setDeleting(false)}
                onDelete={() => {
                  send({ name: "tracker.delete", id });
                  history.back();
                }}
              />
            )}
          </section>
        </main>
      )}
    </>
  );
}

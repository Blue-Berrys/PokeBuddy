import type { EntryView, TrackerField, TrackerView, WatchView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { Bars, colorOf, Plot, pointsOf, summary, TrackerCard } from "./cards.tsx";
import { EntryForm } from "./entry-form.tsx";
import { isIos, type State, send } from "./runtime.ts";
import { DeleteSheet, Header } from "./ui.tsx";
import { originText, WatchList } from "./watches.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

/** Half a row, like the small widgets of a phone. */
const isHalf = ({ view }: TrackerView): boolean => view === "streak" || view === "list";

export function Trackers({ items, hasModel }: { items: TrackerView[]; hasModel: boolean }) {
  const [wish, setWish] = useState("");
  useEffect(() => send({ name: "trackers" }), []);
  const halves = items.filter(isHalf);
  // Without a partner it would leave a hole.
  const alone = halves.length % 2 === 1 ? halves.at(-1)?.id : undefined;
  return (
    <>
      <Header title="组件" />
      <main>
        {items.length > 0 && (
          <div className="cards">
            {items.map((tracker) => (
              <TrackerCard key={tracker.id} tracker={tracker} small={isHalf(tracker) && tracker.id !== alone} />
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
              send({ name: "send", text: `帮我新建一个组件，用来记录：${wish.trim()}` });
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

/** The numbers of one field on the page of its tracker. */
function Chart({ field, entries }: { field: TrackerField; entries: EntryView[] }) {
  const points = pointsOf(field, entries);
  const [newest, oldest] = [points[0], points.at(-1)];
  if (newest === undefined || oldest === undefined || newest.at === oldest.at) return null;
  const numbers = points.map(({ value }) => value);
  const label = `${field.name}：最低 ${Math.min(...numbers)}，最高 ${Math.max(...numbers)}${field.unit === undefined ? "" : ` ${field.unit}`}`;
  return (
    <figure className="group">
      <figcaption>{label}</figcaption>
      <Plot points={points} height={140} byTime label={label} />
    </figure>
  );
}

function Entry({ tracker, entry }: { tracker: TrackerView; entry: EntryView }) {
  const [mode, setMode] = useState<"show" | "edit" | "delete">("show");
  if (mode === "edit") return <EntryForm tracker={tracker} entry={entry} done={() => setMode("show")} />;
  return (
    <div className="entry">
      <p>{summary(tracker.fields, entry.values)}</p>
      <small>
        {time.format(entry.at)}
        {entry.origin !== undefined && ` · 自动记录，${originText(entry.origin)}`}
      </small>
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

export function Tracker({ id, items, loaded, watches }: { id: string; items: TrackerView[]; loaded: State["entries"]; watches: WatchView[] }) {
  const [deleting, setDeleting] = useState(false);
  useEffect(() => send({ name: "tracker.open", id }), [id]);
  const tracker = items.find((item) => item.id === id);
  const entries = loaded?.trackerId === id ? loaded.entries : [];
  const own = watches.filter(({ trackerId }) => trackerId === id);
  return (
    <>
      <Header title={tracker?.name ?? "组件"} />
      {tracker === undefined ? (
        <p className="empty">这个组件不存在了。</p>
      ) : (
        <main data-color={colorOf(tracker)}>
          <EntryForm tracker={tracker} />
          {tracker.view === "line" &&
            tracker.fields.filter(({ type }) => type === "number").map((field) => <Chart key={field.name} field={field} entries={entries} />)}
          {(tracker.view === "goal" || tracker.view === "total") && (
            <figure className="group">
              <figcaption>最近 14 天</figcaption>
              <Bars tracker={tracker} height={140} />
            </figure>
          )}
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
          {own.length > 0 && (
            <>
              <h2>自动记录</h2>
              <WatchList items={own} />
            </>
          )}
          <h2>组件设置</h2>
          <section className="group form">
            {!isIos && (
              <>
                <button type="button" className="quiet" onClick={() => send({ name: "tracker.pin", id })}>
                  放到桌面
                </button>
                <p>桌面上的任何人都能看到最新记录。没有弹出确认时，请长按桌面，在小组件列表里添加。</p>
              </>
            )}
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

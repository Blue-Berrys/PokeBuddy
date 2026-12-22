import type { HistoryItem } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";
import { DeleteSheet, Icon, Sheep } from "./ui.tsx";

const LINKS = [
  ["trackers", "tracker", "组件"],
  ["tools", "tool", "工具"],
  ["memories", "memory", "记忆"],
  ["settings", "settings", "设置"],
] as const;

function group(at: number): string {
  const today = new Date().setHours(0, 0, 0, 0);
  if (at >= today) return "今天";
  return at >= new Date(today).setDate(new Date(today).getDate() - 1) ? "昨天" : "更早";
}

/** The drawer over the chat: earlier conversations and the way to every page. */
export function History({ items, shown }: { items: HistoryItem[]; shown: string | undefined }) {
  const [text, setText] = useState("");
  const [deleting, setDeleting] = useState<HistoryItem>();
  useEffect(() => send({ name: "search", text: text.trim() }), [text]);
  return (
    <div className="drawer">
      <button type="button" className="shade" aria-label="关闭菜单" onClick={() => history.back()} />
      <aside>
        <div className="brand">
          <Sheep />
          <strong>PokeBuddy</strong>
        </div>
        <label className="search">
          <Icon name="search" />
          <input type="search" aria-label="搜索对话" placeholder="搜索对话" value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <div className="past">
          {items.length === 0 && <p className="empty">{text.trim() === "" ? "聊过的内容会留在这里。" : "没有找到对话。"}</p>}
          {items.map((item, index) => {
            const label = group(item.updatedAt);
            const before = items[index - 1];
            return (
              <div key={item.id}>
                {(before === undefined || group(before.updatedAt) !== label) && <h2>{label}</h2>}
                <div className={item.id === shown ? "past-row shown" : "past-row"}>
                  <button
                    type="button"
                    onClick={() => {
                      send({ name: "open", id: item.id });
                      history.back();
                    }}
                  >
                    {item.title}
                  </button>
                  <button type="button" className="round" aria-label={`删除 ${item.title}`} disabled={item.turn === "running"} onClick={() => setDeleting(item)}>
                    <Icon name="more" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <nav>
          {LINKS.map(([page, icon, title]) => (
            <a key={page} href={`#${page}`}>
              <Icon name={icon} />
              {title}
            </a>
          ))}
        </nav>
      </aside>
      {deleting !== undefined && (
        <DeleteSheet
          title={deleting.title}
          text="删除后，这个对话的全部消息都无法恢复。"
          action="删除对话"
          onClose={() => setDeleting(undefined)}
          onDelete={() => {
            send({ name: "delete", id: deleting.id });
            send({ name: "search", text: text.trim() });
          }}
        />
      )}
    </div>
  );
}

import type { HistoryItem } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";

const time = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

export function History({ items, shown }: { items: HistoryItem[]; shown: string | undefined }) {
  const [text, setText] = useState("");
  const [deleting, setDeleting] = useState("");
  useEffect(() => send({ name: "search", text: text.trim() }), [text]);
  return (
    <>
      <header>
        <button type="button" onClick={() => history.back()}>
          返回
        </button>
        <h1>历史</h1>
      </header>
      <main>
        <input type="search" aria-label="搜索" placeholder="搜索对话" value={text} onChange={(event) => setText(event.target.value)} />
        {items.length === 0 && <p className="empty">没有找到对话。</p>}
        {items.map((item) => (
          <div key={item.id} className={item.id === shown ? "row shown" : "row"}>
            <button
              type="button"
              className="open"
              onClick={() => {
                send({ name: "open", id: item.id });
                history.back();
              }}
            >
              <strong>{item.title}</strong>
              <small>{time.format(item.updatedAt)}</small>
            </button>
            {deleting === item.id ? (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  send({ name: "delete", id: item.id });
                  send({ name: "search", text: text.trim() });
                  setDeleting("");
                }}
              >
                确认删除
              </button>
            ) : (
              <button type="button" disabled={item.turn === "running"} onClick={() => setDeleting(item.id)}>
                删除
              </button>
            )}
          </div>
        ))}
      </main>
    </>
  );
}

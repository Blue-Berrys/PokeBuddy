import type { MemoryKind, MemoryView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";
import { DeleteSheet, Header } from "./ui.tsx";

const KINDS: Record<MemoryKind, string> = { profile: "关于你", owner: "偏好", decision: "决定", person: "认识的人" };

function Memory({ item }: { item: MemoryView }) {
  const [draft, setDraft] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  if (draft !== undefined) {
    return (
      <div className="entry">
        <textarea aria-label="记忆内容" rows={3} maxLength={500} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <div className="actions">
          <button
            type="button"
            disabled={draft.trim() === ""}
            onClick={() => {
              send({ name: "memory.save", id: item.id, text: draft });
              setDraft(undefined);
            }}
          >
            保存
          </button>
          <button type="button" onClick={() => setDraft(undefined)}>
            取消
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="entry">
      <small>{KINDS[item.kind]}</small>
      <p>{item.text}</p>
      {item.evidence !== "" && <small>你说过：“{item.evidence}”</small>}
      <div className="actions">
        <button type="button" onClick={() => setDraft(item.text)}>
          修改
        </button>
        <button type="button" onClick={() => setDeleting(true)}>
          删除
        </button>
      </div>
      {deleting && (
        <DeleteSheet
          title="删除这条记忆？"
          text={`${item.text}\n删除后无法撤销。`}
          action="删除记忆"
          onClose={() => setDeleting(false)}
          onDelete={() => send({ name: "memory.delete", id: item.id })}
        />
      )}
    </div>
  );
}

export function Memories({ items, canUndo, reviews }: { items: MemoryView[]; canUndo: boolean; reviews: boolean }) {
  useEffect(() => send({ name: "memories" }), []);
  return (
    <>
      <Header title="记忆" />
      <main>
        <p className="lead">主管记住的事，会用在以后的对话里。</p>
        {items.length === 0 ? (
          <p className="empty">还没有记忆。在对话里说“记住……”，就会出现在这里。</p>
        ) : (
          <div className="group">
            {items.map((item) => (
              <Memory key={item.id} item={item} />
            ))}
          </div>
        )}
        <h2>记忆设置</h2>
        <section className="group form">
          <label className="switch">
            自动补记
            <input type="checkbox" checked={reviews} onChange={(event) => send({ name: "memory.review", on: event.target.checked })} />
          </label>
          <p>聊了一段后，再读一遍这段对话，补上漏记的事。会多用一些模型额度。</p>
          <button type="button" className="quiet" disabled={!canUndo} onClick={() => send({ name: "memory.undo" })}>
            撤销最近一次改动
          </button>
        </section>
      </main>
    </>
  );
}

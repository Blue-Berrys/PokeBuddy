import type { MemoryView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";

function Memory({ item }: { item: MemoryView }) {
  const [draft, setDraft] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  if (draft !== undefined) {
    return (
      <div className="memory">
        <textarea aria-label="记忆内容" rows={3} maxLength={500} value={draft} onChange={(event) => setDraft(event.target.value)} />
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
    );
  }
  return (
    <div className="memory">
      <p>{item.text}</p>
      <button type="button" onClick={() => setDraft(item.text)}>
        修改
      </button>
      {deleting ? (
        <button type="button" className="danger" onClick={() => send({ name: "memory.delete", id: item.id })}>
          确认删除
        </button>
      ) : (
        <button type="button" onClick={() => setDeleting(true)}>
          删除
        </button>
      )}
    </div>
  );
}

export function Memories({ items }: { items: MemoryView[] }) {
  useEffect(() => send({ name: "memories" }), []);
  return (
    <>
      <header>
        <button type="button" onClick={() => history.back()}>
          返回
        </button>
        <h1>记忆</h1>
      </header>
      <main>
        {items.length === 0 && <p className="empty">还没有记忆。告诉主管“记住……”就会出现在这里。</p>}
        {items.map((item) => (
          <Memory key={item.id} item={item} />
        ))}
      </main>
    </>
  );
}

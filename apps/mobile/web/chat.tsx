import type { ConversationView, MessageView, SettingsView, ToolView } from "@pokebuddy/runtime/page";
import { memo, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { send } from "./runtime.ts";

// A picture address can carry the owner's words to a stranger, so pictures are not loaded.
const Answer = memo(({ text }: { text: string }) => (
  <div className="message herder">
    <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>
      {text}
    </Markdown>
  </div>
));

const STATES: Record<string, string> = {
  running: "进行中",
  done: "完成",
  failed: "失败",
  refused: "没有执行",
  unsure: "结果不明",
};

function Message({ message, tools }: { message: MessageView; tools: ToolView[] }) {
  if (message.kind !== "tool") {
    if (message.kind === "herder") return <Answer text={message.text} />;
    return <div className="message owner">{message.text}</div>;
  }
  return (
    <details className={`tool ${message.state}`}>
      <summary>
        {tools.find((tool) => tool.name === message.tool)?.title ?? message.tool} · {STATES[message.state] ?? message.state}
      </summary>
      {message.text}
    </details>
  );
}

function Status({ conversation }: { conversation: ConversationView }) {
  const { id, turn, error, retries, partial } = conversation;
  if (turn === "running") {
    if (retries > 0 && partial === "") return <p className="status">暂时失败，正在重试（{retries}/3）：{error}</p>;
    return partial === "" ? <p className="status">正在思考…</p> : null;
  }
  if (turn === "idle") return null;
  return (
    <div className="status">
      <p>{turn === "failed" ? `没有完成：${error}` : "上次回答被中断了。"}</p>
      <button type="button" onClick={() => send({ name: "continue", id })}>
        继续
      </button>
    </div>
  );
}

interface ChatProps {
  settings: SettingsView;
  conversation: ConversationView | null;
  tools: ToolView[];
}

function NewMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="menu">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        新建
      </button>
      {open && (
        <div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              send({ name: "new" });
            }}
          >
            新对话
          </button>
          <a href="#trackers">新组件</a>
        </div>
      )}
    </div>
  );
}

export function Chat({ settings, conversation, tools }: ChatProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLElement>(null);
  const atEnd = useRef(true);
  const running = conversation?.turn === "running";
  const id = conversation?.id ?? null;

  // biome-ignore lint: opening another conversation starts at its end
  useLayoutEffect(() => {
    atEnd.current = true;
  }, [id]);
  useLayoutEffect(() => {
    const element = list.current;
    if (element !== null && atEnd.current) element.scrollTop = element.scrollHeight;
  });

  const submit = () => {
    if (draft.trim() === "" || running) return;
    atEnd.current = true;
    send({ name: "send", conversationId: id, text: draft });
    setDraft("");
  };

  return (
    <>
      <header>
        <a href="#history">历史</a>
        <a href="#trackers">组件</a>
        <h1>{conversation?.title ?? "新对话"}</h1>
        <NewMenu />
        <a href="#settings">设置</a>
      </header>
      <main
        ref={list}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          atEnd.current = scrollHeight - scrollTop - clientHeight < 40;
        }}
      >
        {conversation === null && settings.model !== "" && <p className="empty">想让我做什么？</p>}
        {settings.model === "" && (
          <p className="empty">
            先<a href="#settings">设置模型服务</a>，然后就能聊天。
          </p>
        )}
        {conversation?.messages.map((message) => <Message key={message.id} message={message} tools={tools} />)}
        {conversation !== null && conversation.partial !== "" && <Answer text={conversation.partial} />}
        {conversation !== null && <Status conversation={conversation} />}
      </main>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          aria-label="消息"
          placeholder="说点什么"
          rows={Math.min(5, draft.split("\n").length)}
          value={draft}
          disabled={settings.model === ""}
          onChange={(event) => setDraft(event.target.value)}
        />
        {running ? (
          <button type="button" onClick={() => send({ name: "stop" })}>
            停止
          </button>
        ) : (
          <button type="submit" disabled={draft.trim() === ""}>
            发送
          </button>
        )}
      </form>
    </>
  );
}

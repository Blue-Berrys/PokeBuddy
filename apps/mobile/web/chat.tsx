import type { ConversationView, MessageView, SettingsView, ToolView } from "@pokebuddy/runtime/page";
import { memo, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { send } from "./runtime.ts";
import { Figure, Icon, type IconName, Tile, toolIcon } from "./ui.tsx";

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

const MARKS: Record<string, IconName> = { done: "check", failed: "cross", refused: "cross", unsure: "help" };

/** Things the tools of this app can really do. */
const IDEAS: [IconName, string][] = [
  ["web", "今天有什么财经新闻"],
  ["tracker", "帮我做一个记录体重的组件"],
  ["alarm", "明天早上 7 点叫我起床"],
  ["calendar", "看看我明天有什么安排"],
  ["map", "导航去虹桥火车站"],
];

function Message({ message, tools }: { message: MessageView; tools: ToolView[] }) {
  if (message.kind !== "tool") {
    if (message.kind === "herder") return <Answer text={message.text} />;
    return <div className="message owner">{message.text}</div>;
  }
  return (
    <details className={`tool ${message.state}`}>
      <summary>
        <Tile name={toolIcon(message.tool)} />
        <span>{tools.find((tool) => tool.name === message.tool)?.title ?? message.tool}</span>
        <small>{STATES[message.state] ?? message.state}</small>
        {MARKS[message.state] === undefined ? <i className="spinner" /> : <Icon name={MARKS[message.state] as IconName} />}
      </summary>
      <p>{message.text}</p>
    </details>
  );
}

const Thinking = ({ text }: { text: string }) => (
  <p className="status">
    <Figure thinking />
    {text}
  </p>
);

function Status({ conversation }: { conversation: ConversationView }) {
  const { turn, error, retries, partial } = conversation;
  if (turn === "running") {
    if (retries > 0 && partial === "") return <Thinking text={`暂时失败，正在重试（${retries}/3）：${error}`} />;
    return partial === "" ? <Thinking text="正在思考…" /> : null;
  }
  if (turn === "idle") return null;
  return (
    <div className="stopped">
      <p>{turn === "failed" ? `没有完成：${error}` : "上次回答被中断了。"}</p>
      <button type="button" className="quiet" onClick={() => send({ name: "continue" })}>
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

export function Chat({ settings, conversation, tools }: ChatProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atEnd = useRef(true);
  const [away, setAway] = useState(false);
  const running = conversation?.turn === "running";

  useLayoutEffect(() => {
    const element = list.current;
    if (element !== null && atEnd.current) element.scrollTop = element.scrollHeight;
  });

  const submit = () => {
    if (draft.trim() === "" || running) return;
    atEnd.current = true;
    send({ name: "send", text: draft });
    setDraft("");
  };

  return (
    <>
      <header>
        <a className="capsule" href="#model">
          <Figure />
          <span>
            <b>主管</b>
            <small>{settings.model === "" ? "还没有模型" : settings.model}</small>
          </span>
        </a>
        <a className="round" href="#trackers" aria-label="组件">
          <Icon name="tracker" />
        </a>
        <a className="round" href="#settings" aria-label="设置">
          <Icon name="settings" />
        </a>
      </header>
      <main
        ref={list}
        className="chat"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          atEnd.current = scrollHeight - scrollTop - clientHeight < 40;
          setAway(!atEnd.current);
        }}
      >
        {conversation === null && (
          <div className="welcome">
            <Figure />
            {settings.model === "" ? (
              <>
                <h2>先接上你的模型</h2>
                <p>选一个服务商，填好 API Key 和模型，就能开始聊天。</p>
                <a className="primary" href="#model">
                  设置模型服务
                </a>
              </>
            ) : (
              <>
                <h2>今天要我管点什么？</h2>
                <div className="ideas">
                {IDEAS.map(([icon, text]) => (
                  <button
                    key={text}
                    type="button"
                    className="idea"
                    onClick={() => {
                      setDraft(text);
                      input.current?.focus();
                    }}
                  >
                    <Tile name={icon} />
                    {text}
                  </button>
                ))}
                </div>
              </>
            )}
          </div>
        )}
        {conversation?.messages.map((message) => <Message key={message.id} message={message} tools={tools} />)}
        {conversation !== null && conversation.partial !== "" && <Answer text={conversation.partial} />}
        {conversation !== null && <Status conversation={conversation} />}
      </main>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {away && conversation !== null && (
          <button
            type="button"
            className="round latest"
            aria-label="回到最新"
            onClick={() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" })}
          >
            <Icon name="down" />
          </button>
        )}
        <textarea
          ref={input}
          aria-label="消息"
          placeholder="说点什么"
          rows={Math.min(5, draft.split("\n").length)}
          value={draft}
          disabled={settings.model === ""}
          onChange={(event) => setDraft(event.target.value)}
        />
        {running ? (
          <button type="button" className="go" aria-label="停止" onClick={() => send({ name: "stop" })}>
            <i className="square" />
          </button>
        ) : (
          <button type="submit" className="go" aria-label="发送" disabled={draft.trim() === ""}>
            <Icon name="up" />
          </button>
        )}
      </form>
    </>
  );
}

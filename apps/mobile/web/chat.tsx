import type { ConversationView, MessageView, PictureView, ScheduleView, SettingsView, TasksView, ToolView, TrackerView } from "@pokebuddy/runtime/page";
import { Fragment, memo, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { TrackerCard } from "./cards.tsx";
import { ModelPicker } from "./model.tsx";
import { clearSharedText, isIos, MAX_PICTURES, pastePictures, pickPictures, pictureUrl, send, setPictures } from "./runtime.ts";
import { CommandCard } from "./tasks.tsx";
import { Figure, Icon, type IconName, Sheet, Tile, toolIcon } from "./ui.tsx";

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
  undone: "已撤销",
};

const MARKS: Record<string, IconName> = { done: "check", failed: "cross", refused: "cross", unsure: "help", undone: "cross" };

/** Things the tools of this app can really do. The icon is the first part of the name of the tool. */
const IDEAS: [IconName, string][] = [
  ["web", "今天有什么财经新闻"],
  ["tracker", "帮我做一个记录体重的组件"],
  ["watch", "银行发消费短信时，帮我记到支出里"],
  ["schedule", "每天早上 8 点告诉我今天的安排和新闻"],
  ["calendar", "看看我明天有什么安排"],
  ["map", "导航去虹桥火车站"],
];

/** The pictures of a message. A tap shows one large. */
function Sent({ pictures }: { pictures: PictureView[] }) {
  const [open, setOpen] = useState<PictureView>();
  return (
    <div className="sent">
      {pictures.map((picture) => (
        <button key={picture.id} type="button" aria-label="查看图片" onClick={() => setOpen(picture)}>
          <img src={pictureUrl(picture)} alt="" />
        </button>
      ))}
      {open !== undefined && (
        <Sheet title="你发的图片" onClose={() => setOpen(undefined)}>
          {() => <img className="large" src={pictureUrl(open)} alt="" />}
        </Sheet>
      )}
    </div>
  );
}

const Owner = ({ text, pictures }: { text: string; pictures: PictureView[] | undefined }) => (
  <>
    {pictures !== undefined && <Sent pictures={pictures} />}
    {text !== "" && <div className="message owner">{text}</div>}
  </>
);

function Message({ message, tools }: { message: MessageView; tools: ToolView[] }) {
  if (message.kind !== "tool") {
    if (message.kind === "herder") return <Answer text={message.text} />;
    if (message.report !== undefined) return <p className="asked">定时汇报 · {message.report}</p>;
    return <Owner text={message.text} pictures={message.pictures} />;
  }
  return (
    <details className={`tool ${message.state}`}>
      <summary>
        {/* What went well is a quiet line. */}
        {message.state !== "done" && <Tile name={toolIcon(message.tool)} />}
        <span>{tools.find((tool) => tool.name === message.tool)?.title ?? message.tool}</span>
        <small>{STATES[message.state] ?? message.state}</small>
        {MARKS[message.state] === undefined ? <i className="spinner" /> : <Icon name={MARKS[message.state] as IconName} />}
      </summary>
      <p>{message.text}</p>
    </details>
  );
}

/** What the owner can do next with a result. */
function Results({ message, schedules }: { message: MessageView; schedules: ScheduleView[] }) {
  if (message.kind !== "tool" || message.state !== "done" || message.shows === undefined) return null;
  const { kind, id } = message.shows;
  // A reminder may be over, or the owner deleted it.
  if (kind === "schedule" && !schedules.some((schedule) => schedule.id === id)) return null;
  const labels: Record<string, string> = { event: "在日历里看", alarm: "查看闹钟", schedule: "查看定时" };
  const label = labels[kind];
  if (label === undefined) return null;
  return (
    <div className="results">
      {kind === "schedule" ? (
        <a href="#schedules">{label}</a>
      ) : (
        <button type="button" onClick={() => send({ name: "result.open", kind, id })}>
          {label}
        </button>
      )}
      {kind !== "alarm" && (
        <button type="button" onClick={() => send(kind === "event" ? { name: "event.undo", id } : { name: "schedule.delete", id })}>
          撤销
        </button>
      )}
    </div>
  );
}

/** The messages that show something. Within one turn the same thing is shown once, at its last tool. */
function viewsIn(messages: MessageView[]): Set<string> {
  const shown = new Map<string, string>();
  let turn = 0;
  for (const message of messages) {
    if (message.kind === "owner") turn += 1;
    if (message.kind === "tool" && message.shows !== undefined) shown.set(`${turn}/${message.shows.kind}/${message.shows.id}`, message.id);
  }
  return new Set(shown.values());
}

/** The piece of the app that a tool put into the chat. A new kind is one more case here. */
function viewOf(message: MessageView, trackers: TrackerView[], tasks: TasksView | undefined): ReactNode {
  if (message.kind !== "tool" || message.state !== "done" || message.shows === undefined) return null;
  const { kind, id } = message.shows;
  if (kind === "command") {
    const command = tasks?.commands.find(({ origin }) => origin === id);
    return tasks === undefined || command === undefined ? null : <CommandCard command={command} view={tasks} />;
  }
  if (kind !== "tracker") return null;
  const tracker = trackers.find((candidate) => candidate.id === id);
  // The owner may have deleted it.
  return tracker === undefined ? null : <TrackerCard tracker={tracker} />;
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
  trackers: TrackerView[];
  /** In the message field, not sent yet. */
  pictures: PictureView[];
  sharedText: string;
  schedules: ScheduleView[];
  tasks: TasksView | undefined;
}

export function Chat({ settings, conversation, tools, trackers, pictures, sharedText, schedules, tasks }: ChatProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atEnd = useRef(true);
  const [away, setAway] = useState(false);
  const [picking, setPicking] = useState(false);
  const running = conversation?.turn === "running";
  const views = viewsIn(conversation?.messages ?? []);

  useLayoutEffect(() => {
    const element = list.current;
    // An answer that still arrives must not move a form the owner is filling in.
    if (element !== null && atEnd.current && element.querySelector(".form") === null) element.scrollTop = element.scrollHeight;
  });

  useEffect(() => {
    if (sharedText === "") return;
    setDraft((words) => (words.trim() === "" ? sharedText : `${words}\n${sharedText}`));
    clearSharedText();
  }, [sharedText]);

  const empty = draft.trim() === "" && pictures.length === 0;
  const submit = () => {
    if (empty) return;
    atEnd.current = true;
    send({ name: "send", text: draft, pictures: pictures.map(({ id }) => id) });
    setDraft("");
    setPictures([]);
  };

  return (
    <>
      <header>
        <button type="button" className="who" aria-label={`主管，模型 ${settings.model || "还没有设置"}`} onClick={() => (settings.model === "" ? (location.hash = "model") : setPicking(true))}>
          <b>主管</b>
          <small>
            {settings.model === "" ? "还没有模型" : settings.model}
            <Icon name="more" />
          </small>
        </button>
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
                {IDEAS.filter(([icon]) => tools.some(({ name }) => name.startsWith(`${icon}.`))).map(([icon, text]) => (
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
        {conversation?.messages.map((message) => {
          const view = viewOf(message, trackers, tasks);
          // The view says more than "done".
          if (view === null)
            return (
              <Fragment key={message.id}>
                <Message message={message} tools={tools} />
                <Results message={message} schedules={schedules} />
              </Fragment>
            );
          return views.has(message.id) && <Fragment key={message.id}>{view}</Fragment>;
        })}
        {conversation !== null && conversation.partial !== "" && <Answer text={conversation.partial} />}
        {conversation !== null && <Status conversation={conversation} />}
        {conversation?.queued.map(({ id, text, pictures }) => (
          <div key={id} className="queued">
            <button type="button" className="round" aria-label="取消发送" onClick={() => send({ name: "unsend", id })}>
              <Icon name="cross" />
            </button>
            <div>
              <Owner text={text} pictures={pictures} />
            </div>
          </div>
        ))}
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
        {pictures.length > 0 && (
          <div className="waiting">
            {pictures.map((picture) => (
              <span key={picture.id}>
                <img src={pictureUrl(picture)} alt="要发的图片" />
                <button type="button" aria-label="去掉图片" onClick={() => setPictures(pictures.filter(({ id }) => id !== picture.id))}>
                  <Icon name="cross" />
                </button>
              </span>
            ))}
          </div>
        )}
        <button type="button" className="round attach" aria-label="添加图片" disabled={settings.model === "" || pictures.length >= MAX_PICTURES} onClick={pickPictures}>
          <Icon name="picture" />
        </button>
        <textarea
          ref={input}
          aria-label="消息"
          placeholder={running ? "说完后接着办" : "说点什么"}
          rows={Math.min(5, draft.split("\n").length)}
          value={draft}
          disabled={settings.model === ""}
          onChange={(event) => setDraft(event.target.value)}
          onPaste={(event) => {
            // The web view of Android reports a copied picture as a paste of no words.
            if (isIos || event.clipboardData.getData("text/plain") !== "") return;
            event.preventDefault();
            pastePictures();
          }}
        />
        {running && empty ? (
          <button type="button" className="go" aria-label="停止" onClick={() => send({ name: "stop" })}>
            <i className="square" />
          </button>
        ) : (
          <button type="submit" className="go" aria-label="发送" disabled={empty}>
            <Icon name="up" />
          </button>
        )}
      </form>
      {picking && <ModelPicker settings={settings} onClose={() => setPicking(false)} />}
    </>
  );
}

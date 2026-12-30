import type { CommandView, TaskStage, TasksView, TaskView, TaskWait } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { send } from "./runtime.ts";
import { DeleteSheet, Header, Icon } from "./ui.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const STAGES: Record<TaskStage, string> = { queued: "排队中", working: "进行中", "needs-owner": "等你", stuck: "卡住了", done: "完成", failed: "失败" };

export const waitsForOwner = ({ ended, stage, waits }: TaskView): boolean => ended === undefined && (waits.length > 0 || stage === "needs-owner");

/** A finished turn counts, though the owner can still go on with the task on the computer. */
const isOver = ({ ended, stage }: TaskView): boolean => ended !== undefined || stage === "done" || stage === "failed";

function Stage({ task }: { task: TaskView }) {
  if (waitsForOwner(task)) return <em className="waits">等你</em>;
  const { stage, ended, refused } = task;
  if (stage === "failed" && refused === true) return <em>你拒绝了</em>;
  const bad = stage === "failed" || stage === "stuck";
  // A task that was stopped can end in any stage.
  return <em className={bad ? "bad" : undefined}>{ended !== undefined && stage !== "done" && stage !== "failed" ? "已结束" : STAGES[stage]}</em>;
}

const DONE: Record<CommandView["type"], string> = { start: "已开始", prompt: "已送到", stop: "已停止", end: "已结束", approve: "已回答" };
const NAMES: Record<CommandView["type"], string> = { start: "派任务", prompt: "补充的话", stop: "停止任务", end: "结束任务", approve: "回答审批" };

/** The codes are AgentHerd's (`RefusedWhy`). */
const REASONS: Record<string, string> = {
  "bad-command": "电脑看不懂这条命令，它的 AgentHerd 可能要更新。",
  "not-allowed": "电脑没有允许这台手机。在那台电脑的 AgentHerd 里打开“营地 → 设备”，打开这台手机的开关。",
  clock: "手机的时间比电脑快了 5 分钟以上，请先校准时间。",
  late: "电脑收到时已经超过 24 小时，没有做。",
  "no-folder": "电脑上找不到这个文件夹了。",
  "no-agent": "电脑上没有能用的 Agent 或模型。",
  "no-task": "这个任务已经不在了。",
  "went-on": "任务又继续了，所以没有停。看一下最新情况再决定。",
  "only-here": "这个 Agent 只能在电脑上使用。",
  closed: "这件事已经处理过，或者已经超时。",
  changed: "内容变了，所以没有算数。看一下新的内容再回答。",
  elsewhere: "这件事不能在手机上允许。",
  failed: "电脑没能做成，原因在那台电脑的记录里。",
};
/** A second try can go better, and the computer never does the same work twice. */
const TRY_AGAIN: Record<string, true> = { "not-allowed": true, clock: true, late: true, "no-agent": true, failed: true };

function told({ state, why, type, cancelled }: CommandView, online: boolean): { label: string; text: string; bad?: boolean } {
  switch (state) {
    case "waiting":
      if (cancelled) return { label: "正在取消", text: online ? "" : "电脑上线后才能确认。" };
      return online ? { label: "已发送", text: "等电脑回应。" } : { label: "等电脑上线", text: type === "start" || type === "prompt" ? "24 小时内上线就会做。" : "" };
    case "done":
      return { label: DONE[type], text: cancelled ? "取消晚了一步，电脑已经做了。" : "" };
    case "refused":
      if (why === "cancelled") return { label: "已取消", text: "" };
      if (why === "already") return { label: "之前已经做了", text: "上一次其实送到了，没有重复做。" };
      return { label: "没有执行", text: REASONS[why] ?? "电脑没有接受。", bad: true };
    case "unsure":
      return { label: "不确定", text: "电脑中途停了，不确定做没做。请到电脑上看一下。", bad: true };
    case "expired":
      return { label: "没有回应", text: "24 小时内没有收到电脑的回应。可以重新发送，不会重复做。", bad: true };
  }
}

/** What the owner asked of a computer, and how that goes. */
export function CommandCard({ command, view }: { command: CommandView; view: TasksView }) {
  const { id, type, title, words, state, why, cancelled } = command;
  const computer = view.computers.find((one) => one.id === command.computer);
  const task = type === "start" ? view.tasks.find((one) => one.id === command.task && one.computer === command.computer) : undefined;
  const { label, text, bad } = told(command, computer?.online === true);
  const again = (type === "start" || type === "prompt") && (state === "expired" || (state === "refused" && Object.hasOwn(TRY_AGAIN, why)));
  const row = (
    <>
      <span>
        {title || words || NAMES[type]}
        <small>{[computer?.name, type === "start" ? "" : NAMES[type], text].filter(Boolean).join(" · ")}</small>
      </span>
      {task === undefined ? <em className={bad ? "bad" : undefined}>{label}</em> : <Stage task={task} />}
    </>
  );
  return (
    <div className="group command">
      {task === undefined ? (
        <p className="line">{row}</p>
      ) : (
        <a className="line" href={`#task/${encodeURIComponent(task.id)}`}>
          {row}
          <Icon name="next" />
        </a>
      )}
      {((state === "waiting" && !cancelled) || again) && (
        <div className="actions">
          <button type="button" onClick={() => send({ name: again ? "command.again" : "command.cancel", id })}>
            {again ? "重新发送" : "取消"}
          </button>
        </div>
      )}
    </div>
  );
}

/** More words for a task, stop and end. The computer decides about each. */
function Work({ task }: { task: TaskView }) {
  const [words, setWords] = useState("");
  const [ending, setEnding] = useState(false);
  const { computer, id, turn } = task;
  return (
    <>
      <h2>接着做</h2>
      <div className="group form">
        <textarea aria-label="补充要求" placeholder="补充要求，或让它接着做" rows={3} maxLength={8000} value={words} onChange={(event) => setWords(event.target.value)} />
        <button
          type="button"
          className="primary"
          disabled={words.trim() === ""}
          onClick={() => {
            send({ name: "task.prompt", computer, task: id, words });
            setWords("");
          }}
        >
          发给电脑
        </button>
        <div className="pair">
          {!isOver(task) && (
            <button type="button" className="quiet" onClick={() => send({ name: "task.stop", computer, task: id, turn })}>
              停止
            </button>
          )}
          <button type="button" className="quiet" onClick={() => setEnding(true)}>
            结束任务
          </button>
        </div>
      </div>
      {ending && (
        <DeleteSheet
          title="结束这个任务？"
          text="电脑会停下它，之后不能再接着做。只想让它先停一下，用“停止”。"
          action="结束任务"
          onDelete={() => send({ name: "task.end", computer, task: id, turn })}
          onClose={() => setEnding(false)}
        />
      )}
    </>
  );
}

const ELSEWHERE: Record<NonNullable<TaskWait["where"]>, string> = {
  channel: "这件事只能在原来的聊天里允许，手机上可以拒绝。",
  computer: "内容太长，手机上显示不全。要允许请到电脑上，手机上可以拒绝。",
};

/** The codes are AgentHerd's (`SignedResult`) and the phone's. */
const SIGNED: Record<string, string> = {
  done: "已确认，电脑正在做。",
  closed: "这件事已经处理过，或者已经超时。",
  elsewhere: "这件事不能在手机上允许。",
  late: "超过 5 分钟了，没有执行。请重新核对。",
  changed: "电脑上的登录账号变了，没有执行。请重新核对。",
  denied: "电脑上的规则不允许这件事，没有执行。",
  "bad-signature": "这次确认没有通过核对，没有执行。",
  off: "电脑没有打开这台手机的“确认敏感操作”，没有执行。",
  "no-key": "这台手机的确认密钥失效了。请在电脑的“营地 → 设备”里重新打开“确认敏感操作”。",
  offline: "电脑不在线，没有执行。",
  silent: "电脑没有回应，没有执行。",
  unsure: "电脑没有回应，不确定做没做。请到电脑上看一下。",
};
const SIGNING = { opening: "正在向电脑要完整内容…", card: "请在弹出的卡片上核对。", checking: "已签名，等电脑核对…" };

/** One approval. Only a press here answers it: the Herder has no tool for it. */
function Approval({ task, wait, view }: { task: TaskView; wait: TaskWait; view: TasksView }) {
  const { computer, id } = task;
  const { shown, where } = wait;
  const allowed = view.computers.find((one) => one.id === computer)?.allowed === true;
  // After a refusal the owner can answer again.
  const answered = view.commands.some((one) => one.type === "approve" && one.item === wait.id && one.computer === computer && (one.state === "waiting" || one.state === "done"));
  const signs = wait.sign === true && view.computers.find((one) => one.id === computer)?.signs === true;
  const signing = view.signing?.item === wait.id && view.signing.computer === computer ? view.signing : undefined;
  const busy = signing !== undefined && signing.state !== "ended";
  // Closing the card is no answer and needs no words.
  const told = signing === undefined || signing.why === "not-signed" ? "" : signing.state === "ended" ? (SIGNED[signing.why] ?? "没能签名，没有执行。") : SIGNING[signing.state];
  const answer = (action: "allow" | "deny") => send({ name: "task.approve", computer, task: id, item: wait.id, shown, action });
  return (
    <div className="ask">
      <b>{wait.title}</b>
      {wait.reason !== undefined && <p>{wait.reason}</p>}
      {wait.text !== "" && <pre>{wait.text}</pre>}
      {where !== undefined && <p>{signs ? "这是敏感操作，允许前要核对完整内容，再用指纹或锁屏密码确认。" : ELSEWHERE[where]}</p>}
      {told !== "" && <p role="status">{told}</p>}
      <p>{time.format(wait.until)} 前没有回答，就当作不同意。</p>
      {allowed && !answered && (
        <div className="pair">
          <button type="button" className="quiet" onClick={() => answer("deny")}>
            拒绝
          </button>
          {where === undefined && (
            <button type="button" className="primary" onClick={() => answer("allow")}>
              允许
            </button>
          )}
          {signs && (
            <button type="button" className="primary" disabled={busy || signing?.why === "done"} onClick={() => send({ name: "approval.open", computer, item: wait.id })}>
              核对并允许
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function List({ title, tasks, names }: { title: string; tasks: TaskView[]; names: Map<string, string> }) {
  if (tasks.length === 0) return null;
  return (
    <>
      <h2>{title}</h2>
      <div className="group">
        {tasks.map((task) => (
          <a key={task.computer + task.id} className="line" href={`#task/${encodeURIComponent(task.id)}`}>
            <span>
              {task.title || "没有标题的任务"}
              <small>{[task.project, names.size > 1 ? names.get(task.computer) : "", time.format(task.at)].filter(Boolean).join(" · ")}</small>
            </span>
            <Stage task={task} />
            <Icon name="next" />
          </a>
        ))}
      </div>
    </>
  );
}

function Notice({ computer: { name, online, allowed } }: { computer: TasksView["computers"][number] }) {
  if (allowed === true) return online ? null : <p className="lead">“{name}”不在线，下面是它最后一次告诉手机的情况。</p>;
  if (allowed === false) return <p className="lead">“{name}”没有让这台手机看任务和派任务。在那台电脑的 AgentHerd 里打开“营地 → 设备”，打开这台手机的开关。</p>;
  return <p className="lead">{online ? `“${name}”还没有回应。它的 AgentHerd 可能要先更新。` : `“${name}”不在线，还不知道它的任务。`}</p>;
}

export function TasksPage({ view }: { view: TasksView | undefined }) {
  useEffect(() => send({ name: "tasks" }), []);
  if (view === undefined) return <Header title="电脑上的任务" />;
  const { computers, tasks, commands } = view;
  // One that has started is in the lists below.
  const sent = commands.filter(({ type, state, why }) => type === "start" && state !== "done" && why !== "cancelled" && why !== "already");
  const names = new Map(computers.map(({ id, name }) => [id, name]));
  const waiting = tasks.filter(waitsForOwner);
  const others = tasks.filter((task) => !waitsForOwner(task));
  return (
    <>
      <Header title="电脑上的任务" />
      <main>
        {computers.length === 0 ? (
          <>
            <p className="lead">先把手机和电脑上的 AgentHerd 连起来，就能在这里看任务。</p>
            <a className="primary" href="#devices">
              连接电脑
            </a>
          </>
        ) : (
          computers.map((computer) => <Notice key={computer.id} computer={computer} />)
        )}
        {tasks.length === 0 && computers.some(({ allowed }) => allowed === true) && <p className="empty">电脑上没有任务</p>}
        {sent.length > 0 && (
          <>
            <h2>从手机派的</h2>
            {sent.map((command) => (
              <CommandCard key={command.id} command={command} view={view} />
            ))}
          </>
        )}
        <List title="等你" tasks={waiting} names={names} />
        <List title="进行中" tasks={others.filter((task) => !isOver(task))} names={names} />
        <List title="最近结束的" tasks={others.filter(isOver)} names={names} />
      </main>
    </>
  );
}

export function TaskPage({ id, view }: { id: string; view: TasksView | undefined }) {
  const task = view?.tasks.find((one) => encodeURIComponent(one.id) === id);
  if (view === undefined || task === undefined)
    return (
      <>
        <Header title="任务" />
        <p className="empty">这个任务已经不在了</p>
      </>
    );
  const computer = view.computers.find((one) => one.id === task.computer);
  // Only the newest: an older one says nothing about now.
  const command = view.commands.find((one) => one.type !== "start" && one.task === task.id && one.computer === task.computer);
  return (
    <>
      <Header title={task.title || "没有标题的任务"} />
      <main>
        <div className="group">
          <p className="line">
            <span>
              {task.project || "没有项目"}
              <small>{[computer?.name, task.agent, `${time.format(task.at)} 更新`].filter(Boolean).join(" · ")}</small>
              {computer?.online === false && <small>电脑不在线，情况可能变了</small>}
            </span>
            <Stage task={task} />
          </p>
        </div>
        {/* The computer calls a stopped task failed, so the page says that the owner stopped it. */}
        {command !== undefined && (command.state !== "done" || (command.type === "stop" && task.stage === "failed")) && <CommandCard command={command} view={view} />}
        {task.words !== undefined && (
          <>
            <h2>你的原话</h2>
            <div className="group report said">{task.words}</div>
          </>
        )}
        {task.waits.length > 0 && (
          <>
            <h2>等你同意</h2>
            <div className="group">
              {task.waits.map((wait) => (
                <Approval key={wait.id} task={task} wait={wait} view={view} />
              ))}
            </div>
          </>
        )}
        {task.ended !== undefined && task.ended !== "" && (
          <>
            <h2>怎么结束的</h2>
            <div className="group report">{task.ended}</div>
          </>
        )}
        <h2>最新汇报</h2>
        {task.report === "" ? (
          <p className="note">还没有汇报</p>
        ) : (
          <div className="group report herder">
            <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>
              {task.report}
            </Markdown>
          </div>
        )}
        {task.ended === undefined && computer?.allowed === true && <Work task={task} />}
      </main>
    </>
  );
}

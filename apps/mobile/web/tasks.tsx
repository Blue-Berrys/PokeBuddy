import type { TaskStage, TasksView, TaskView } from "@pokebuddy/runtime/page";
import { useEffect } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { send } from "./runtime.ts";
import { Header, Icon } from "./ui.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const STAGES: Record<TaskStage, string> = { queued: "排队中", working: "进行中", "needs-owner": "等你", stuck: "卡住了", done: "完成", failed: "失败" };

export const waitsForOwner = ({ ended, stage, waits }: TaskView): boolean => ended === undefined && (waits.length > 0 || stage === "needs-owner");

/** A finished turn counts, though the owner can still go on with the task on the computer. */
const isOver = ({ ended, stage }: TaskView): boolean => ended !== undefined || stage === "done" || stage === "failed";

function Stage({ task }: { task: TaskView }) {
  if (waitsForOwner(task)) return <em className="waits">等你</em>;
  const { stage, ended } = task;
  const bad = stage === "failed" || stage === "stuck";
  // A task that was stopped can end in any stage.
  return <em className={bad ? "bad" : undefined}>{ended !== undefined && stage !== "done" && stage !== "failed" ? "已结束" : STAGES[stage]}</em>;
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
  if (allowed === false) return <p className="lead">“{name}”没有让这台手机看任务。在那台电脑的 AgentHerd 里打开“营地 → 设备”，打开这台手机的开关。</p>;
  return <p className="lead">{online ? `“${name}”还没有回应。它的 AgentHerd 可能要先更新。` : `“${name}”不在线，还不知道它的任务。`}</p>;
}

export function TasksPage({ view }: { view: TasksView | undefined }) {
  useEffect(() => send({ name: "tasks" }), []);
  if (view === undefined) return <Header title="电脑上的任务" />;
  const { computers, tasks } = view;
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
        <List title="等你" tasks={waiting} names={names} />
        <List title="进行中" tasks={others.filter((task) => !isOver(task))} names={names} />
        <List title="最近结束的" tasks={others.filter(isOver)} names={names} />
      </main>
    </>
  );
}

export function TaskPage({ id, view }: { id: string; view: TasksView | undefined }) {
  const task = view?.tasks.find((one) => encodeURIComponent(one.id) === id);
  if (task === undefined)
    return (
      <>
        <Header title="任务" />
        <p className="empty">这个任务已经不在了</p>
      </>
    );
  const computer = view?.computers.find((one) => one.id === task.computer);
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
        {task.waits.length > 0 && (
          <>
            <h2>等你同意</h2>
            <div className="group">
              {task.waits.map((wait) => (
                <div key={wait.id} className="ask">
                  <b>{wait.title}</b>
                  {wait.reason !== undefined && <p>{wait.reason}</p>}
                  {wait.text !== "" && <pre>{wait.text}</pre>}
                  <p>{time.format(wait.until)} 前没有回答，就当作不同意。</p>
                </div>
              ))}
            </div>
            <p className="note">现在还不能在手机上回答，请到电脑或原来的聊天里处理。</p>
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
      </main>
    </>
  );
}

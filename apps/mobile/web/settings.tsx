import type { SettingsView, TasksView, UpdateView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { BackgroundLink } from "./background.tsx";
import { titleOf } from "./model.tsx";
import { isIos, send } from "./runtime.ts";
import { waitsForOwner } from "./tasks.tsx";
import { DeleteSheet, Header, Icon, Tile } from "./ui.tsx";

function About({ update }: { update: UpdateView }) {
  const { version, state, next, percent, error } = update;
  const messages: Record<UpdateView["state"], string> = {
    idle: "",
    checking: "正在检查…",
    latest: `${version} 已是最新版本`,
    available: `有新版本 ${next}。安装前系统会再问你一次。`,
    downloading: `正在下载 ${next}：${percent}%`,
    failed: `更新失败：${error}`,
  };
  return (
    <>
      <h2>关于</h2>
      <div className="group">
        {isIos ? (
          <p className="line">
            <span>
              版本 {version}
              <small>更新时，用当初安装的方式再装一次，数据会保留。</small>
            </span>
          </p>
        ) : (
        <button
          type="button"
          className="line"
          disabled={state === "checking" || state === "downloading"}
          onClick={() => send({ name: state === "available" ? "update.install" : "update.check" })}
        >
          <span>
            {state === "available" ? "下载并安装" : "检查更新"}
            <small>{messages[state] || `当前版本 ${version}`}</small>
          </span>
          <Icon name="next" />
        </button>
        )}
      </div>
    </>
  );
}

export function Settings({ settings, update, hasMessages, tasks }: { settings: SettingsView; update: UpdateView | undefined; hasMessages: boolean; tasks: TasksView | undefined }) {
  const [clearing, setClearing] = useState(false);
  useEffect(() => send({ name: "tasks" }), []);
  const waiting = tasks?.tasks.filter(waitsForOwner).length ?? 0;
  return (
    <>
      <Header title="设置" />
      <main>
        <div className="group">
          <a className="line" href="#model">
            <Tile name="model" />
            <span>
              模型服务
              <small>{settings.model === "" ? "还没有设置" : `${titleOf(settings)} · ${settings.model}${settings.hasKey ? "" : " · 没有 API Key"}`}</small>
            </span>
            <Icon name="next" />
          </a>
        </div>
        <h2>主管</h2>
        <div className="group">
          <a className="line" href="#tools">
            <Tile name="tool" />
            <span>工具</span>
            <Icon name="next" />
          </a>
          <a className="line" href="#memories">
            <Tile name="memory" />
            <span>记忆</span>
            <Icon name="next" />
          </a>
          {!isIos && (
            <>
              <a className="line" href="#schedules">
                <Tile name="schedule" />
                <span>
                  定时
                  <small>到时间提醒你，或查好了告诉你</small>
                </span>
                <Icon name="next" />
              </a>
              <a className="line" href="#watches">
                <Tile name="watch" />
                <span>
                  自动记录
                  <small>从短信和通知记到组件里</small>
                </span>
                <Icon name="next" />
              </a>
              <BackgroundLink />
            </>
          )}
          <button type="button" className="line" disabled={!hasMessages} onClick={() => setClearing(true)}>
            <Tile name="trash" />
            <span>清空对话</span>
          </button>
        </div>
        <h2>AgentHerd</h2>
        <div className="group">
          <a className="line" href="#tasks">
            <Tile name="task" />
            <span>
              电脑上的任务
              <small>{waiting > 0 ? `${waiting} 个在等你` : "看电脑上的 Agent 做到哪了"}</small>
            </span>
            <Icon name="next" />
          </a>
          <a className="line" href="#devices">
            <Tile name="device" />
            <span>
              设备
              <small>和电脑上的 AgentHerd 连在一起</small>
            </span>
            <Icon name="next" />
          </a>
        </div>
        {clearing && (
          <DeleteSheet
            title="清空对话？"
            text="和主管的全部消息都会删除，无法恢复。记忆和组件会保留。"
            action="清空对话"
            onClose={() => setClearing(false)}
            onDelete={() => send({ name: "clear" })}
          />
        )}
        {update !== undefined && <About update={update} />}
      </main>
    </>
  );
}
